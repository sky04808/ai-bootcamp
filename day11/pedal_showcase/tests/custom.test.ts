import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { basicAcc } from '../src/sim/acc.ts'
import { compile, DEFAULT_CODE, explain, runCode, type Reply } from '../src/sim/custom.ts'
import { canTakeOver, simulate, TAKEOVERS } from '../src/sim/simulate.ts'
import type { Scenario } from '../src/sim/types.ts'

const scenarios: Scenario[] = JSON.parse(
  readFileSync(new URL('../public/scenarios.json', import.meta.url), 'utf8'),
)
const find = (id: string) => scenarios.find((scenario) => scenario.id === id)!
const run = (code: string, id = '8676') => runCode({ code, scenario: find(id), targetGap: 1.5, takeover: null })
const failed = (reply: Reply) => {
  assert.equal(reply.kind, 'error')
  return reply as Extract<Reply, { kind: 'error' }>
}

test('계산식을 고치지 않으면 기본 ACC와 결과가 똑같다', () => {
  for (const scenario of scenarios) {
    for (const takeover of TAKEOVERS.filter((value) => canTakeOver(scenario, value))) {
      for (const targetGap of [1.0, 1.5, 2.5]) {
        const reply = runCode({ code: DEFAULT_CODE, scenario, targetGap, takeover })
        const basic = simulate(scenario, { targetGap, takeover, controller: basicAcc })
        assert.deepEqual(reply, { kind: 'ok', result: basic })
      }
    }
  }
})

test('미션 5: 기본 식과 return -3.5는 실패하고, 정지 간격을 4로 바꾸면 통과한다', () => {
  const result = (code: string) => {
    const reply = run(code, '8475')
    assert.equal(reply.kind, 'ok')
    return (reply as Extract<Reply, { kind: 'ok' }>).result
  }
  const passed = (code: string) => {
    const { collided, minGap, steps } = result(code)
    return !collided && minGap >= 3.5 && steps.at(-1)!.gap <= 10
  }
  assert.equal(passed(DEFAULT_CODE), false)
  assert.equal(result(DEFAULT_CODE).minGap.toFixed(1), '2.9')
  assert.equal(passed('function acc() { return -3.5 }'), false)
  const wider = DEFAULT_CODE.replace('2 + targetGap', '4 + targetGap')
  assert.notEqual(wider, DEFAULT_CODE)
  assert.equal(passed(wider), true)
  assert.equal(result(wider).minGap.toFixed(1), '4.9')
})

test('문법 오류는 실행하지 않고 이유를 알려 준다', () => {
  const reply = failed(run(DEFAULT_CODE.replace('(gap - wanted)', '(gap - wanted')))
  assert.equal(reply.syntax, true)
  assert.match(reply.message, /괄호/)
  assert.equal(failed(run('function acc( {')).syntax, true)
})

test('결과가 숫자가 아니면 오류다', () => {
  for (const code of [
    'function acc() { return NaN }',
    'function acc() { return Infinity }',
    'function acc() { return "1" }',
    'function acc() { }', // return을 빼먹음
    'function acc({ gap }) { return gap / 0 - gap / 0 }',
  ]) {
    const reply = failed(run(code))
    assert.match(reply.message, /숫자가 아닙니다/, code)
    assert.equal(reply.syntax, false)
  }
})

test('실행 중 오류는 몇 번째 줄인지 알려 준다', () => {
  const reply = failed(run('// 첫 줄\nfunction acc({ gap }) {\n  const wanted = 2\n  return gap - wnated\n}\n'))
  assert.equal(reply.line, 4)
  assert.match(reply.message, /wnated라는 이름이 없습니다/)
  // 함수 밖에서 난 오류도 찾는다
  assert.equal(failed(run('const a = 1\na = 2\nfunction acc() { return 0 }')).line, 2)
})

test('실행 중에 난 SyntaxError는 문법 오류로 보지 않고 줄을 알려 준다', () => {
  const reply = failed(run('function acc() {\n  return JSON.parse("x")\n}'))
  assert.equal(reply.syntax, false)
  assert.equal(reply.line, 2)
})

test('선언 없이 쓴 acc는 다음 실행에 남지 않는다', () => {
  assert.equal(run('acc = () => 1').kind, 'error')
  assert.match(failed(run('function other() { return 0 }')).message, /acc라는 이름의 함수가 없습니다/)
  assert.equal('acc' in globalThis, false)
})

test('acc 함수가 없으면 알려 준다', () => {
  assert.match(failed(run('function other() { return 0 }')).message, /acc라는 이름의 함수가 없습니다/)
  assert.match(failed(run('')).message, /acc라는 이름의 함수가 없습니다/)
  assert.match(failed(run('const acc = 3')).message, /acc라는 이름의 함수가 없습니다/)
})

test('화살표 함수로 써도 되고, 마지막 줄이 주석이어도 된다', () => {
  assert.equal(run('const acc = ({ gap }) => gap > 5 ? 1 : -2 // 끝').kind, 'ok')
  assert.equal(typeof compile(DEFAULT_CODE), 'function')
})

test('가속도 한계는 계산식으로도 넘을 수 없다', () => {
  const reply = run('function acc() { return -100 }')
  assert.equal(reply.kind, 'ok')
  assert.ok((reply as Extract<Reply, { kind: 'ok' }>).result.maxDecel >= -3.5)
})

test('모르는 오류는 원래 글 그대로 보여준다', () => {
  assert.equal(explain('something odd'), 'something odd')
})
