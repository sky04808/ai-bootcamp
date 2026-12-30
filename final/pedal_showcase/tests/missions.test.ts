import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { basicAcc } from '../src/sim/acc.ts'
import { DEFAULT_CODE, runCode, type Reply } from '../src/sim/custom.ts'
import { judge, MISSIONS, type Mission } from '../src/sim/missions.ts'
import { canTakeOver, simulate, TAKEOVERS, type Takeover } from '../src/sim/simulate.ts'
import type { Scenario } from '../src/sim/types.ts'

const scenarios: Scenario[] = JSON.parse(
  readFileSync(new URL('../public/scenarios.json', import.meta.url), 'utf8'),
)
const mission = (id: number) => MISSIONS.find((item) => item.id === id)!
const scenarioOf = (item: Mission) => scenarios.find((scenario) => scenario.id === item.scenarioId)!

// 기본 ACC로 풀어 본다
function passed(id: number, targetGap: number, takeover: Takeover): boolean {
  const item = mission(id)
  const scenario = scenarioOf(item)
  const result = simulate(scenario, { targetGap, takeover, controller: basicAcc })
  return judge(item, { scenario, targetGap, takeover, result }).passed
}

// 계산식을 넣어 푼다. 설정은 미션이 정한 값으로 고정이다
function passedWithCode(id: number, code: string): boolean {
  const item = mission(id)
  const scenario = scenarioOf(item)
  const reply: Reply = runCode({ code, scenario, ...item.start })
  assert.equal(reply.kind, 'ok')
  const { result } = reply as Extract<Reply, { kind: 'ok' }>
  return judge(item, { scenario, ...item.start, result }).passed
}

test('미션은 5개이고 모두 있는 상황을 쓴다', () => {
  assert.deepEqual(MISSIONS.map((item) => item.id), [1, 2, 3, 4, 5])
  for (const item of MISSIONS) {
    assert.ok(scenarioOf(item), `미션 ${item.id}의 상황이 없다`)
    assert.ok(canTakeOver(scenarioOf(item), item.start.takeover))
  }
})

test('미션을 열었을 때의 설정으로는 통과하지 못한다', () => {
  for (const item of MISSIONS) {
    const { targetGap, takeover } = item.start
    assert.equal(item.code ? passedWithCode(item.id, DEFAULT_CODE) : passed(item.id, targetGap, takeover), false)
  }
})

test('미션 1: 1.5초 전까지는 통과하고, 1초 전은 피해도 너무 가까워 실패한다', () => {
  for (const takeover of [null, 5, 3, 2, 1.5]) assert.equal(passed(1, 1.5, takeover), true, String(takeover))
  assert.equal(passed(1, 1.5, 1), false) // 피했지만 0.4m까지 다가간다
  assert.equal(passed(1, 1.5, 0.5), false) // 충돌
})

test('미션 2: 목표 간격과 상관없이 3초 전만 통과한다', () => {
  for (const targetGap of [1.0, 1.5, 2.5]) {
    for (const takeover of TAKEOVERS) {
      assert.equal(passed(2, targetGap, takeover), takeover === 3, `${targetGap}초, ${takeover}`)
    }
  }
})

test('미션 3: 3초 전으로 고정하면 목표 간격 1.2초만 통과한다', () => {
  assert.deepEqual(mission(3).lock, { targetGap: false, takeover: true })
  assert.equal(mission(3).start.takeover, 3)
  for (let step = 10; step <= 25; step++) {
    assert.equal(passed(3, step / 10, 3), step === 12, `${step / 10}초`)
  }
  assert.equal(passed(3, 1.1, 3), false) // 부드럽지만 3.4m로 가깝다
  assert.equal(passed(3, 1.3, 3), false) // 3.8m로 멀지만 감속 -2.5
})

test('미션 4: 목표 간격 1.9초부터 통과한다', () => {
  assert.equal(passed(4, 1.9, null), true)
  assert.equal(passed(4, 2.5, null), true)
  assert.equal(passed(4, 1.8, null), false) // 9.5m
  assert.equal(passed(4, 2.5, 5), false) // 4.5m
})

test('미션 5: 기본 식과 return -3.5는 실패하고, 정지간격을 4로 바꾸면 통과한다', () => {
  assert.equal(passedWithCode(5, DEFAULT_CODE), false) // 최소 거리 2.9m
  assert.equal(passedWithCode(5, 'function acc() { return -3.5 }'), false) // 끝났을 때 10m보다 멀다
  assert.equal(passedWithCode(5, DEFAULT_CODE.replace('정지간격 = 2', '정지간격 = 4')), true)
})

test('미션 5는 슬라이더만으로는 통과할 수 없다', () => {
  const item = mission(5)
  assert.equal(item.code, true)
  assert.deepEqual(item.start, { targetGap: 1.5, takeover: null })
  assert.deepEqual(item.lock, { targetGap: true, takeover: true })
})
