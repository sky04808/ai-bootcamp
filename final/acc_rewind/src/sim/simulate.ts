// 시뮬레이션 (기획서 15장). 화면과 분리된 계산이다

import type { Controller } from './acc.ts'
import type { Scenario } from './types.ts'

export const STEP = 0.1 // 계산 간격(초)
export const MIN_ACCEL = -3.5 // 가속도 한계(m/s²). 계산식으로도 넘을 수 없다
export const MAX_ACCEL = 2
const LAG = 0.3 // 브레이크가 듣기까지 걸리는 시간(초)
const EXTRA_STEPS = 80 // 기록이 끝난 뒤 8초까지 계산한다

// 넘겨받는 시점: 기준 순간의 몇 초 전인지. null은 처음부터
export type Takeover = number | null
export const TAKEOVERS: Takeover[] = [null, 5, 3, 2, 1.5, 1, 0.5]

export type Settings = { targetGap: number; takeover: Takeover; controller: Controller }

export type SimStep = {
  t: number
  gap: number
  speed: number
  accel: number // 내 차의 실제 가속도(m/s²). 넘겨받기 전에는 0으로 둔다
}

export type SimResult = {
  takeoverIndex: number // ACC가 넘겨받은 순번
  steps: SimStep[] // 0번부터. 넘겨받기 전은 기록 그대로다
  collided: boolean
  collisionSpeed: number | null // 충돌했을 때의 속도(m/s)
  minGap: number // 넘겨받은 뒤의 최소 거리(m). 충돌하면 0
  maxDecel: number // 가장 센 감속(m/s², 0 이하)
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const refIndex = (scenario: Scenario) => Math.round(scenario.refTime / STEP)

export function takeoverIndex(scenario: Scenario, takeover: Takeover): number {
  return takeover === null ? 0 : refIndex(scenario) - Math.round(takeover / STEP)
}

// 기록이 짧거나 넘겨받기 한계보다 늦은 시점은 고를 수 없다
export function canTakeOver(scenario: Scenario, takeover: Takeover): boolean {
  if (takeover === null) return true
  if (takeoverIndex(scenario, takeover) < 0) return false
  return scenario.latestTakeover === null || takeover >= scenario.latestTakeover
}

export function simulate(scenario: Scenario, settings: Settings): SimResult {
  const { frames } = scenario
  const last = frames.length - 1
  const start = takeoverIndex(scenario, settings.takeover)
  if (start < 0 || start > last) throw new Error('넘겨받는 시점이 기록 밖입니다')

  const steps: SimStep[] = frames
    .slice(0, start + 1)
    .map((frame) => ({ t: frame.t, gap: frame.gap, speed: frame.ego, accel: 0 }))

  let gap = frames[start].gap
  let speed = frames[start].ego
  let accel = 0
  let minGap = gap
  let maxDecel = 0

  for (let i = start; i < last + EXTRA_STEPS; i++) {
    // 앞차는 기록대로 움직이고, 기록이 끝나면 마지막 속도를 유지한다
    const leadSpeed = frames[Math.min(i, last)].lead
    const wanted = settings.controller({ gap, speed, leadSpeed, targetGap: settings.targetGap })
    if (typeof wanted !== 'number' || !Number.isFinite(wanted)) {
      throw new Error(`계산식의 결과가 숫자가 아닙니다 (받은 값: ${String(wanted)}). return 뒤의 식을 확인하세요`)
    }

    accel += ((clamp(wanted, MIN_ACCEL, MAX_ACCEL) - accel) * STEP) / LAG
    const nextSpeed = Math.max(0, speed + accel * STEP)
    gap += (leadSpeed - (speed + nextSpeed) / 2) * STEP
    speed = nextSpeed
    maxDecel = Math.min(maxDecel, accel)

    const t = (i + 1) / 10
    if (gap <= 0) {
      steps.push({ t, gap: 0, speed, accel })
      return { takeoverIndex: start, steps, collided: true, collisionSpeed: speed, minGap: 0, maxDecel }
    }
    minGap = Math.min(minGap, gap)
    steps.push({ t, gap, speed, accel })
  }
  return { takeoverIndex: start, steps, collided: false, collisionSpeed: null, minGap, maxDecel }
}
