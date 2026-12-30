// 화면과 따로 도는 곳에서 사용자의 계산식을 실행한다.
// 반복이 끝나지 않는 코드가 들어와도 화면은 멈추지 않고, runner.ts가 1초 뒤에 이 worker를 끝낸다

import { runCode, type Job } from './custom.ts'

self.onmessage = (event: MessageEvent<{ id: number; job: Job }>) => {
  self.postMessage({ id: event.data.id, reply: runCode(event.data.job) })
}

// 준비가 끝났다고 알린다. 시간은 이 뒤부터 잰다
self.postMessage('ready')
