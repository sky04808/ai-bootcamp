// 사용자가 고친 계산식을 실행한다 (기획서 16장). 화면이 멈추지 않도록 worker.ts 안에서 부른다

import type { Controller } from './acc.ts'
import { simulate, type SimResult, type Takeover } from './simulate.ts'
import type { Scenario } from './types.ts'

// 처음에 들어 있는 식. 기본 ACC와 똑같다
export const DEFAULT_CODE = `// gap: 앞차와의 거리(m), speed: 내 속도(m/s)
// leadSpeed: 앞차 속도(m/s), targetGap: 목표 간격(초)
// 원하는 가속도(m/s²)를 돌려주세요. 음수면 브레이크입니다.

// 멈췄을 때 앞차와 둘 거리(m)
const 정지간격 = 2;
// 간격 차이에 반응하는 세기
const 거리반응 = 0.25;
// 속도 차이에 반응하는 세기
const 속도반응 = 0.9;

function acc({ gap, speed, leadSpeed, targetGap }) {
  const wanted = 정지간격 + targetGap * speed;
  return 거리반응 * (gap - wanted) + 속도반응 * (leadSpeed - speed);
}
`

export type Job = { code: string; scenario: Scenario; targetGap: number; takeover: Takeover }
export type Reply =
  | { kind: 'ok'; result: SimResult }
  // line: 몇 번째 줄인지. 알 수 없으면 null. syntax: 문법 오류라서 실행하지 못함
  | { kind: 'error'; message: string; line: number | null; syntax: boolean }

// 글을 함수로 바꾼다. 문법이 틀리면 SyntaxError가 난다
export function compile(code: string): Controller {
  return define(parse(code))
}

// 읽기만 한다. 문법이 틀리면 여기서 SyntaxError가 난다
function parse(code: string) {
  // 엄격 모드로 읽는다. 선언 없이 쓴 이름(acc = ...)이 바깥에 남아 다음 실행에 섞이는 일을 막는다.
  // 같은 줄에 붙여서 줄 번호는 그대로다
  return new Function(`'use strict';${code}\nreturn typeof acc === 'undefined' ? undefined : acc`) as () => unknown
}

// 한 번 실행해서 acc 함수를 꺼낸다
function define(read: () => unknown): Controller {
  const acc = read()
  if (typeof acc !== 'function') throw new Error('acc라는 이름의 함수가 없습니다. function acc(...) { ... } 모양을 지켜 주세요')
  return acc as Controller
}

// 자주 나오는 오류를 한국어로 풀어 쓴다. 원래 글도 함께 보여준다
export function explain(message: string): string {
  const rules: [RegExp, (found: string) => string][] = [
    [/^(\S+) is not defined$/, (name) => `${name}라는 이름이 없습니다. 철자를 확인하세요`],
    [/^Unexpected end of input$/, () => '괄호나 중괄호가 닫히지 않았습니다'],
    [/^missing \) after argument list$/, () => '괄호 )가 빠졌습니다'],
    [/^Unexpected token '?(.+?)'?$/, (token) => `이 자리에 올 수 없는 글자가 있습니다: ${token} 그 앞에서 괄호가 닫혔는지 확인하세요`],
    [/^Invalid or unexpected token$/, () => '코드에 쓸 수 없는 글자가 있습니다'],
    [/^Unexpected (identifier|number|string).*$/, () => '연산 기호나 쉼표, 세미콜론이 빠진 것 같습니다'],
    [/^Assignment to constant variable\.?$/, () => 'const로 만든 값은 바꿀 수 없습니다. let을 쓰세요'],
    [/^Cannot read propert.*$/, () => '없는 값에서 무언가를 꺼내려 했습니다'],
  ]
  for (const [pattern, write] of rules) {
    const found = message.match(pattern)
    if (found) return `${write(found[1] ?? '')} (${message})`
  }
  return message
}

// 오류가 사용자 코드의 몇 번째 줄에서 났는지 찾는다.
// new Function은 코드 앞에 두 줄을 붙이므로 2를 뺀다
function lineOf(error: unknown, code: string): number | null {
  const stack = error instanceof Error ? (error.stack ?? '') : ''
  const found = stack.match(/(?:<anonymous>|> Function):(\d+):\d+/)
  if (!found) return null
  const line = Number(found[1]) - 2
  return line >= 1 && line <= code.split('\n').length ? line : null
}

export function runCode(job: Job): Reply {
  let read: () => unknown
  try {
    read = parse(job.code)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { kind: 'error', message: explain(message), line: null, syntax: true }
  }
  try {
    const controller = define(read)
    const result = simulate(job.scenario, { targetGap: job.targetGap, takeover: job.takeover, controller })
    return { kind: 'ok', result }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { kind: 'error', message: explain(message), line: lineOf(error, job.code), syntax: false }
  }
}
