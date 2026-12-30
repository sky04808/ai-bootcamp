import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { basicAcc } from '../src/sim/acc.ts'
import { canTakeOver, simulate, STEP, TAKEOVERS, type SimResult } from '../src/sim/simulate.ts'
import { buildTracks, FAST_RATE, type Tracks } from '../src/sim/tracks.ts'
import type { Scenario } from '../src/sim/types.ts'

const scenarios: Scenario[] = JSON.parse(
  readFileSync(new URL('../public/scenarios.json', import.meta.url), 'utf8'),
)
const find = (id: string) => scenarios.find((scenario) => scenario.id === id)!

// 모든 상황을 고를 수 있는 모든 시점과 목표 간격 두 가지로 돌려 본다
function eachCase(check: (scenario: Scenario, tracks: Tracks, result: SimResult) => void) {
  for (const scenario of scenarios) {
    for (const takeover of TAKEOVERS.filter((value) => canTakeOver(scenario, value))) {
      for (const targetGap of [1.0, 2.5]) {
        const result = simulate(scenario, { targetGap, takeover, controller: basicAcc })
        check(scenario, buildTracks(scenario, result), result)
      }
    }
  }
}

test('넘겨받는 순간까지 두 화면이 똑같다', () => {
  eachCase((_, tracks) => {
    for (let time = 0; time <= tracks.takeoverTime; time += 0.05) {
      const { real, acc } = tracks.at(time)
      const { active, collided, ...right } = acc
      const { ended, ...left } = real
      assert.deepEqual(right, left)
      assert.equal(collided, false)
      assert.equal(active, time >= tracks.takeoverTime)
      assert.equal(ended, time >= tracks.recordEnd)
    }
  })
})

test('충돌하거나 기록이 끝나기 전까지 두 화면의 앞차가 같은 위치다', () => {
  eachCase((_, tracks, result) => {
    const until = Math.min(tracks.recordEnd, (result.steps.length - 1) * STEP)
    for (let time = 0; time <= until; time += 0.05) {
      const { real, acc } = tracks.at(time)
      assert.equal(acc.leadX, real.leadX)
    }
  })
})

test('차는 뒤로 가지 않고, 값이 튀지 않는다', () => {
  eachCase((scenario, tracks) => {
    let before = tracks.at(0)
    const front = { real: -Infinity, acc: -Infinity } // 지금까지 가장 앞으로 간 위치
    for (let time = 0.05; time <= tracks.duration + 1; time += 0.05) {
      const now = tracks.at(time)
      for (const side of ['real', 'acc'] as const) {
        const where = `${scenario.id} ${side} ${time.toFixed(2)}초`
        assert.ok(Object.values(now[side]).every((value) => typeof value !== 'number' || Number.isFinite(value)), where)
        // 8676은 거의 멈춘 구간에서 속도계와 레이더가 어긋나 0.22m까지 뒤로 밀린다. 그만큼만 봐준다
        front[side] = Math.max(front[side], now[side].x)
        assert.ok(now[side].x >= front[side] - 0.3, `${where}: 내 차가 뒤로 감`)
        assert.ok(now[side].leadX >= before[side].leadX, `${where}: 앞차가 뒤로 감`)
        assert.ok(now[side].x - before[side].x < 3, `${where}: 위치가 튐`)
        assert.ok(now[side].gap >= 0, where)
      }
      before = now
    }
  })
})

test('기록 구간에서는 왼쪽 화면이 기록과 같다', () => {
  eachCase((scenario, tracks) => {
    scenario.frames.forEach((frame) => {
      const { real } = tracks.at(frame.t)
      assert.ok(Math.abs(real.gap - frame.gap) < 1e-9)
      assert.ok(Math.abs(real.speed - frame.ego) < 1e-9)
    })
  })
})

test('기록이 끝나면 왼쪽 화면은 그대로 멈춘다', () => {
  eachCase((_, tracks) => {
    const end = tracks.at(tracks.recordEnd).real
    const later = tracks.at(tracks.duration).real
    assert.equal(end.ended, true)
    assert.deepEqual(later, end)
  })
})

test('ACC가 충돌하면 오른쪽 화면은 닿은 채로 멈춘다', () => {
  const scenario = find('8676')
  const result = simulate(scenario, { targetGap: 1.5, takeover: 0.5, controller: basicAcc })
  const tracks = buildTracks(scenario, result)
  const hit = (result.steps.length - 1) / 10
  assert.equal(tracks.at(hit - 0.05).acc.collided, false)
  const end = tracks.at(hit).acc
  assert.equal(end.collided, true)
  assert.equal(end.gap, 0)
  assert.equal(end.speed, result.collisionSpeed)
  assert.deepEqual(tracks.at(tracks.duration).acc, end)
  assert.ok(tracks.duration >= hit)
  assert.equal(tracks.accCrashTime, hit)
  assert.equal(tracks.realCrashTime, tracks.recordEnd)
  const safe = buildTracks(find('8900'), simulate(find('8900'), { targetGap: 1.5, takeover: null, controller: basicAcc }))
  assert.deepEqual([safe.realCrashTime, safe.accCrashTime], [null, null])
})

test('재생은 기록의 끝을 지나고, ACC가 자리를 잡을 때까지 보여준다', () => {
  eachCase((scenario, tracks, result) => {
    const where = `${scenario.id} ${tracks.takeoverTime}초`
    // 끝난 뒤 1.5초를 더 보여준다
    assert.ok(tracks.duration >= tracks.recordEnd + 1.5 - 1e-9, where)
    assert.ok(tracks.duration <= (scenario.frames.length - 1) * STEP + 8 + 1.5 + 1e-9, where)
    if (result.collided) {
      assert.ok(tracks.duration >= (result.steps.length - 1) * STEP + 1.5 - 1e-9, where)
      return
    }
    // 끝날 때는 가장 가까운 순간을 이미 보여줬거나, 앞차와 속도가 같아져 더 볼 것이 없다
    let closest = Infinity
    for (let time = tracks.takeoverTime; time <= tracks.duration + 1e-9; time += STEP) {
      closest = Math.min(closest, tracks.at(time).acc.gap)
    }
    const end = tracks.at(tracks.duration).acc
    const closing = tracks.at(tracks.duration - 1).acc.gap - end.gap // 마지막 1초 동안 줄어든 거리(m)
    assert.ok(closest - result.minGap < 0.06 || closing < 0.15, `${where}: 본 최소 ${closest}, 최소 ${result.minGap}, ${closing}`)
    // 빠르게 넘기는 구간은 기록이 끝나고 1초 뒤부터다. 실제 충돌 장면이 빠르게 지나가지 않는다
    assert.ok(tracks.fastFrom >= tracks.recordEnd + 1 - 1e-9, where)
    assert.ok(tracks.fastFrom === Infinity || tracks.fastUntil <= tracks.duration - 1.5 + 1e-9, where)
    // 가장 가까운 순간이 재생 뒤에 온다고 알릴 때는, 실제로 재생 안에서 최소 거리를 보지 못한 경우뿐이다
    if (tracks.closestAfterEnd) assert.ok(closest > result.minGap, where)
    else assert.ok(Math.abs(closest - result.minGap) < 1e-6, where)
  })
})

test('기본 설정에서 실제로 걸리는 재생 시간은 15초를 넘지 않는다', () => {
  for (const scenario of scenarios) {
    const tracks = buildTracks(scenario, simulate(scenario, { targetGap: 1.5, takeover: null, controller: basicAcc }))
    const fast = tracks.fastFrom === Infinity ? 0 : tracks.fastUntil - Math.max(tracks.fastFrom, tracks.start)
    const seconds = tracks.duration - tracks.start - fast + fast / FAST_RATE
    assert.ok(seconds <= 15, `${scenario.id}: ${seconds}`)
  }
})

test('처음 재생은 기준 순간의 8초 전에서 시작한다', () => {
  eachCase((scenario, tracks, result) => {
    if (!result.collided) assert.equal(tracks.start, Math.max(0, Math.round(scenario.refTime * 10) - 80) / 10)
    assert.ok(tracks.start <= Math.max(0, scenario.refTime - 8) + 1e-9)
    assert.ok(tracks.start < tracks.duration)
  })
})

test('ACC가 기준 순간보다 먼저 충돌하면 그 충돌의 8초 전에서 시작한다', () => {
  const scenario = find('8475')
  const result = simulate(scenario, { targetGap: 1.5, takeover: null, controller: () => 2 })
  const tracks = buildTracks(scenario, result)
  assert.ok(result.collided && tracks.accCrashTime! < scenario.refTime)
  assert.equal(tracks.start, Math.max(0, Math.round(tracks.accCrashTime! * 10) - 80) / 10)
})

test('재생 시각은 0.1초 단위로 딱 떨어진다', () => {
  // 20.900000000000002처럼 어긋나면 재생 막대를 끝까지 옮겨도 끝으로 보지 못한다
  eachCase((scenario, tracks) => {
    for (const value of [tracks.duration, tracks.start, tracks.recordEnd, tracks.takeoverTime]) {
      assert.equal(value, Math.round(value * 10) / 10, `${scenario.id}: ${value}`)
    }
  })
})

test('충돌해서 멈춘 화면은 직전의 브레이크등을 그대로 둔다', () => {
  for (const scenario of scenarios) {
    const tracks = buildTracks(scenario, simulate(scenario, { targetGap: 1.5, takeover: null, controller: basicAcc }))
    const before = tracks.at(tracks.recordEnd - 0.1).real
    const end = tracks.at(tracks.recordEnd).real
    assert.equal(end.braking, before.braking, scenario.id)
    assert.equal(end.leadBraking, before.leadBraking, scenario.id)
  }
})

test('계속 브레이크만 밟는 식처럼 거리가 크게 벌어져도 값이 온전하다', () => {
  const scenario = find('8475')
  const result = simulate(scenario, { targetGap: 1.5, takeover: null, controller: () => -3.5 })
  const tracks = buildTracks(scenario, result)
  const end = tracks.at(tracks.duration).acc
  assert.ok(end.gap > 78 && Number.isFinite(end.x) && end.x < end.leadX)
})

test('넘겨받는 순간의 브레이크등은 두 화면이 같다', () => {
  eachCase((_, tracks) => {
    const { real, acc } = tracks.at(tracks.takeoverTime)
    assert.equal(acc.braking, real.braking)
  })
})
