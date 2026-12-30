import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { basicAcc } from '../src/sim/acc.ts'
import { accOutcome, crashText, realOutcome, takeoverName } from '../src/sim/outcome.ts'
import { simulate } from '../src/sim/simulate.ts'
import type { Scenario } from '../src/sim/types.ts'

const scenarios: Scenario[] = JSON.parse(
  readFileSync(new URL('../public/scenarios.json', import.meta.url), 'utf8'),
)
const find = (id: string) => scenarios.find((scenario) => scenario.id === id)!
const run = (id: string, targetGap: number, takeover: number | null) =>
  accOutcome(simulate(find(id), { targetGap, takeover, controller: basicAcc }))

test('ACC 결과를 글로 쓴다', () => {
  assert.equal(run('8676', 1.5, null), '충돌 피함')
  assert.equal(run('8676', 1.5, 1.5), '충돌 피함') // 2.2m
  assert.equal(run('8676', 1.5, 1), '아슬아슬하게 피함') // 0.4m. 2m보다 가깝다
  assert.equal(run('8676', 1.0, 0.5), '충돌 13km/h')
  // 거의 멈춘 채 닿으면 0km/h 대신 말로 쓴다
  assert.equal(run('8657', 1.0, 0.5), '아주 느리게 닿음')
  assert.equal(crashText(0.1), '아주 느리게 닿음')
})

test('실제로 있었던 일을 글로 쓴다 (기획서 12장)', () => {
  assert.equal(realOutcome(find('8676')), '충돌 18km/h')
  assert.equal(realOutcome(find('8900')), '충돌 피함 · 최소 거리 1.9m')
  assert.equal(realOutcome(find('8991')), '충돌 피함 · 최소 거리 5.2m')
  assert.equal(realOutcome(find('8452')), '충돌 피함 · 최소 거리 2.7m')
})

test('넘겨받는 시점의 이름', () => {
  assert.equal(takeoverName(null), '처음부터')
  assert.equal(takeoverName(1.5), '1.5초 전')
})
