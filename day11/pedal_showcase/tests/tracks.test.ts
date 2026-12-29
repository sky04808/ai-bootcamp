import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { basicAcc } from '../src/sim/acc.ts'
import { canTakeOver, simulate, TAKEOVERS } from '../src/sim/simulate.ts'
import { buildTracks } from '../src/sim/tracks.ts'
import type { Scenario } from '../src/sim/types.ts'

const scenarios: Scenario[] = JSON.parse(
  readFileSync(new URL('../public/scenarios.json', import.meta.url), 'utf8'),
)

// 모든 상황과 고를 수 있는 모든 시점을 돌려 본다
function eachCase(check: (scenario: Scenario, tracks: ReturnType<typeof buildTracks>) => void) {
  for (const scenario of scenarios) {
    for (const takeover of TAKEOVERS.filter((value) => canTakeOver(scenario, value))) {
      const result = simulate(scenario, { targetGap: 1.5, takeover, controller: basicAcc })
      check(scenario, buildTracks(scenario, result))
    }
  }
}

test('넘겨받기 전까지 두 화면이 똑같이 움직인다', () => {
  eachCase((_, tracks) => {
    for (let time = 0; time < tracks.takeoverTime - 0.1; time += 0.07) {
      const { real, acc } = tracks.at(time)
      assert.equal(acc.x, real.x)
      assert.equal(acc.speed, real.speed)
      assert.equal(acc.active, false)
    }
  })
})

test('앞차는 뒤로 가지 않고, 내 차는 앞차를 넘어가지 않는다', () => {
  eachCase((_, tracks) => {
    let before = -Infinity
    for (let time = 0; time <= tracks.duration; time += 0.07) {
      const now = tracks.at(time)
      assert.ok(now.leadX >= before)
      assert.ok(now.real.x <= now.leadX && now.acc.x <= now.leadX)
      assert.ok([now.leadX, now.real.x, now.acc.x, now.real.speed, now.acc.speed].every(Number.isFinite))
      before = now.leadX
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

test('충돌하면 닿은 채로 끝까지 있다', () => {
  const scenario = scenarios.find((item) => item.id === '8676')!
  const result = simulate(scenario, { targetGap: 1.5, takeover: 0.5, controller: basicAcc })
  const tracks = buildTracks(scenario, result)
  const end = tracks.at(tracks.duration)
  assert.equal(end.acc.collided, true)
  assert.equal(end.acc.gap, 0)
  assert.equal(end.real.ended, true)
})
