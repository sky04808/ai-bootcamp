import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { basicAcc } from '../src/sim/acc.ts'
import { canTakeOver, simulate, TAKEOVERS } from '../src/sim/simulate.ts'
import type { Scenario } from '../src/sim/types.ts'

const scenarios: Scenario[] = JSON.parse(
  readFileSync(new URL('../public/scenarios.json', import.meta.url), 'utf8'),
)
const find = (id: string) => scenarios.find((scenario) => scenario.id === id)!

// 기획서 17장의 표. 칸은 "최소 거리 / 최대 감속", "충돌 속도(km/h)", "선택 불가"다.
// 열은 처음부터, 5, 3, 2, 1.5, 1, 0.5초 전이다
const TABLE = `
8676 | 1.0 | 2.1 / -1.2 | 2.5 / -0.9 | 2.4 / -0.9 | 2.3 / -1.8 | 2.1 / -2.5 | 0.3 / -3.4 | 충돌 13
8676 | 2.0 | 2.5 / -1.1 | 3.1 / -0.9 | 3.0 / -1.3 | 2.7 / -2.4 | 2.4 / -3.0 | 0.5 / -3.4 | 충돌 13
8475 | 1.0 | 2.0 / -3.5 | 2.3 / -3.5 | 2.7 / -3.5 | 충돌 10 | 충돌 28 | 충돌 34 | 충돌 28
8475 | 2.0 | 4.1 / -3.5 | 4.3 / -3.2 | 4.1 / -3.5 | 충돌 10 | 충돌 28 | 충돌 34 | 충돌 28
8657 | 1.0 | 2.0 / -1.0 | 2.0 / -1.0 | 2.0 / -1.0 | 2.0 / -1.0 | 1.7 / -1.2 | 0.9 / -1.5 | 충돌 0
8657 | 2.0 | 2.5 / -1.8 | 2.2 / -1.0 | 2.1 / -0.9 | 2.1 / -1.2 | 1.9 / -1.5 | 1.1 / -1.8 | 0.2 / -2.2
8678 | 1.0 | 2.2 / -1.6 | 선택 불가 | 2.2 / -1.4 | 2.0 / -1.8 | 1.2 / -1.9 | 0.3 / -2.1 | 충돌 6
8678 | 2.0 | 2.5 / -2.2 | 선택 불가 | 2.5 / -1.8 | 2.1 / -2.1 | 1.5 / -2.3 | 0.6 / -2.5 | 충돌 5
8900 | 1.0 | 3.2 / -2.9 | 3.2 / -2.3 | 3.2 / -2.2 | 2.3 / -2.9 | 선택 불가 | 선택 불가 | 선택 불가
8900 | 2.0 | 5.5 / -3.4 | 5.1 / -2.3 | 4.9 / -3.1 | 3.7 / -3.2 | 선택 불가 | 선택 불가 | 선택 불가
8991 | 1.0 | 11.2 / -3.0 | 10.9 / -2.9 | 9.2 / -2.9 | 5.9 / -3.5 | 3.4 / -3.5 | 선택 불가 | 선택 불가
8991 | 2.0 | 13.1 / -3.4 | 14.7 / -3.0 | 12.1 / -3.5 | 6.0 / -3.5 | 3.4 / -3.5 | 선택 불가 | 선택 불가
8452 | 1.0 | 5.4 / -3.5 | 3.3 / -3.5 | 선택 불가 | 선택 불가 | 선택 불가 | 선택 불가 | 선택 불가
8452 | 2.0 | 10.7 / -3.4 | 4.3 / -3.5 | 선택 불가 | 선택 불가 | 선택 불가 | 선택 불가 | 선택 불가
`

const TOLERANCE = 0.2 + 1e-9 // 거리와 감속의 허용 범위

for (const line of TABLE.trim().split('\n')) {
  const [id, gapText, ...cells] = line.split('|').map((cell) => cell.trim())
  const targetGap = Number(gapText)
  test(`17장 표: ${id}번, 목표 간격 ${gapText}초`, () => {
    assert.equal(cells.length, TAKEOVERS.length)
    cells.forEach((cell, column) => {
      const takeover = TAKEOVERS[column]
      const where = `${id} ${gapText} ${takeover ?? '처음부터'}`
      const scenario = find(id)
      if (cell === '선택 불가') return assert.equal(canTakeOver(scenario, takeover), false, where)
      assert.equal(canTakeOver(scenario, takeover), true, where)

      const result = simulate(scenario, { targetGap, takeover, controller: basicAcc })
      if (cell.startsWith('충돌')) {
        assert.equal(result.collided, true, where)
        const speed = Math.round(result.collisionSpeed! * 3.6)
        assert.ok(Math.abs(speed - Number(cell.split(' ')[1])) <= 1, `${where}: ${speed}km/h`)
        return
      }
      const [minGap, maxDecel] = cell.split(' / ').map(Number)
      assert.equal(result.collided, false, where)
      assert.ok(Math.abs(result.minGap - minGap) <= TOLERANCE, `${where}: 최소 거리 ${result.minGap}`)
      assert.ok(Math.abs(result.maxDecel - maxDecel) <= TOLERANCE, `${where}: 최대 감속 ${result.maxDecel}`)
    })
  })
}

test('넘겨받기 전까지는 기록 그대로다', () => {
  const scenario = find('8676')
  const result = simulate(scenario, { targetGap: 1.5, takeover: 2, controller: basicAcc })
  assert.equal(result.takeoverIndex, 135)
  for (let i = 0; i <= result.takeoverIndex; i++) {
    assert.equal(result.steps[i].gap, scenario.frames[i].gap)
    assert.equal(result.steps[i].speed, scenario.frames[i].ego)
  }
})

test('가속도는 한계를 넘지 못한다', () => {
  const brake = simulate(find('8452'), { targetGap: 1.5, takeover: null, controller: () => -100 })
  assert.ok(brake.maxDecel >= -3.5)
  const go = simulate(find('8676'), { targetGap: 1.5, takeover: null, controller: () => 100 })
  assert.ok(go.steps.every((step) => step.accel <= 2))
  assert.equal(go.collided, true)
})

test('기록이 끝난 뒤 8초까지 계산한다', () => {
  for (const scenario of scenarios) {
    const result = simulate(scenario, { targetGap: 2.5, takeover: null, controller: basicAcc })
    assert.equal(result.collided, false)
    assert.equal(result.steps.length - 1, scenario.frames.length - 1 + 80)
    assert.equal(result.steps.at(-1)!.t, Math.round((scenario.frames.at(-1)!.t + 8) * 10) / 10)
  }
})

test('충돌하면 그 자리에서 계산을 멈춘다', () => {
  const result = simulate(find('8676'), { targetGap: 1.5, takeover: 0.5, controller: basicAcc })
  assert.equal(result.steps.at(-1)!.gap, 0)
  assert.equal(result.minGap, 0)
  assert.equal(result.steps.at(-1)!.speed, result.collisionSpeed)
})

test('계산식의 결과가 숫자가 아니면 오류를 낸다', () => {
  assert.throws(() => simulate(find('8676'), { targetGap: 1.5, takeover: null, controller: () => NaN }))
})

test('미션 5: 기본 식은 3.5m에 못 미치고, 정지 간격을 4로 바꾸면 넘는다', () => {
  const settings = { targetGap: 1.5, takeover: null }
  const basic = simulate(find('8475'), { ...settings, controller: basicAcc })
  assert.ok(basic.minGap < 3.5)
  const wider = simulate(find('8475'), {
    ...settings,
    controller: ({ gap, speed, leadSpeed, targetGap }) =>
      0.25 * (gap - (4 + targetGap * speed)) + 0.9 * (leadSpeed - speed),
  })
  assert.ok(!wider.collided && wider.minGap >= 3.5)
  assert.ok(wider.steps.at(-1)!.gap <= 10)
  const brakeOnly = simulate(find('8475'), { ...settings, controller: () => -3.5 })
  assert.ok(brakeOnly.steps.at(-1)!.gap > 10)
})
