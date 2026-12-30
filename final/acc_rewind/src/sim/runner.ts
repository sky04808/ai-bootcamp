// worker에 일을 맡기고, 1초 안에 끝나지 않으면 멈춘다 (기획서 16장)

import type { Job, Reply } from './custom.ts'

export const TIME_LIMIT = 1000 // ms

export type Outcome = Reply | { kind: 'timeout' } | { kind: 'skipped' } // skipped: 더 새로운 요청이 와서 건너뜀

let worker: Worker | null = null
let workerCode: string | null = null // 지금 worker가 실행해 본 코드
let lastId = 0
let ready: Promise<void> = Promise.resolve()

function start() {
  const next = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  worker = next
  ready = new Promise((resolve, reject) => {
    next.addEventListener('message', () => resolve(), { once: true })
    next.addEventListener('error', () => reject(new Error('계산을 맡을 worker를 시작하지 못했습니다')), { once: true })
  })
}

function execute(job: Job): Promise<Outcome> {
  // 코드가 바뀌면 worker를 새로 만든다. 이전 코드가 남긴 값이 다음 실행에 섞이지 않게 하기 위해서다
  if (worker && workerCode !== job.code) {
    worker.terminate()
    worker = null
  }
  if (!worker) start()
  workerCode = job.code
  const id = ++lastId
  return ready.then(
    () =>
      new Promise<Outcome>((resolve) => {
        const current = worker!
        const finish = (outcome: Outcome) => {
          clearTimeout(timer)
          current.onmessage = null
          current.onerror = null
          resolve(outcome)
        }
        // 1초가 지나면 worker를 통째로 끝낸다. 다음 요청 때 새로 만든다
        const timer = setTimeout(() => {
          current.terminate()
          worker = null
          finish({ kind: 'timeout' })
        }, TIME_LIMIT)
        // 사용자 코드가 직접 보낸 메시지는 번호가 없으므로 무시한다
        current.onmessage = (event: MessageEvent<{ id: number; reply: Reply } | undefined>) => {
          if (event.data?.id === id) finish(event.data.reply)
        }
        current.onerror = (event) => {
          current.terminate()
          worker = null
          finish({ kind: 'error', message: event.message || '계산 중에 오류가 났습니다', line: null, syntax: false })
        }
        current.postMessage({ id, job })
      }),
    (error: Error) => {
      worker = null
      return { kind: 'error', message: error.message, line: null, syntax: false } as Outcome
    },
  )
}

// 문법 오류가 몇 번째 줄인지 알아낸다. 문법이 틀린 코드만 넣으므로 실행되지는 않는다.
// 혹시 읽혀서 실행되더라도 0.5초 뒤에 끝낸다.
// 브라우저는 스크립트를 통째로 읽다가 실패했을 때만 줄 번호를 알려 주므로, 작은 worker를 따로 만든다
function syntaxLine(code: string): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([`${code}\npostMessage(0)`], { type: 'text/javascript' }))
    const probe = new Worker(url)
    const finish = (line: number | null) => {
      clearTimeout(timer)
      probe.terminate()
      URL.revokeObjectURL(url)
      resolve(line)
    }
    const timer = setTimeout(() => finish(null), 500)
    probe.onmessage = () => finish(null)
    probe.onerror = (event) => {
      event.preventDefault()
      const line = event.lineno
      finish(line >= 1 && line <= code.split('\n').length ? line : null)
    }
  })
}

let running = false
let waiting: { job: Job; resolve: (outcome: Outcome) => void } | null = null

// 한 번에 하나만 실행한다. 실행 중에 요청이 여러 번 오면 마지막 것만 실행한다
export function run(job: Job): Promise<Outcome> {
  return new Promise((resolve) => {
    waiting?.resolve({ kind: 'skipped' })
    waiting = { job, resolve }
    if (!running) void next()
  })
}

async function next() {
  running = true
  while (waiting) {
    const { job, resolve } = waiting
    waiting = null
    const outcome = await execute(job)
    if (outcome.kind === 'error' && outcome.syntax) resolve({ ...outcome, line: await syntaxLine(job.code) })
    else resolve(outcome)
  }
  running = false
}
