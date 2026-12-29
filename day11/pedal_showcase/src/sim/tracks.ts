// 3D와 숫자에 쓸 움직임을 만든다 (기획서 18장).
// 앞차는 하나만 계산해서 두 화면이 함께 쓴다. 그래서 기록이 있는 동안 앞차 위치는 항상 같다.
// 한쪽 화면에서 충돌하거나 기록이 끝나면, 그 화면은 그 순간에 멈춘다.

import { STEP, type SimResult } from './simulate.ts'
import type { Scenario } from './types.ts'

export const CAR_LENGTH = 4.6
export const CAR_WIDTH = 1.8
const BRAKE_LIGHT = -1 // 이보다 센 감속이면 브레이크등을 켠다(m/s²)
const TAIL_STEPS = 10 // 끝난 뒤 1초를 더 보여준다
const SETTLED = 0.05 // 속도 차이와 가속도가 이보다 작으면 자리를 잡은 것으로 본다

export type CarNow = {
  gap: number // 앞차 뒤 범퍼까지의 거리(m)
  speed: number // m/s
  braking: boolean
  x: number // 내 차 앞 범퍼의 위치(m)
  leadX: number // 앞차 뒤 범퍼의 위치(m)
  leadBraking: boolean
}

export type Moment = {
  real: CarNow & { ended: boolean } // ended: 기록이 끝남. 충돌 기록이면 충돌한 것이다
  acc: CarNow & { active: boolean; collided: boolean } // active: ACC가 넘겨받음
}

export type Tracks = {
  duration: number
  takeoverTime: number
  recordEnd: number
  refTime: number
  realCrashTime: number | null // 실제로 충돌한 시각. 충돌하지 않았으면 null
  accCrashTime: number | null // ACC가 충돌한 시각
  at: (time: number) => Moment
}

const mix = (a: number, b: number, ratio: number) => a + (b - a) * ratio

export function buildTracks(scenario: Scenario, result: SimResult): Tracks {
  const { frames } = scenario
  const last = frames.length - 1
  const simLast = result.steps.length - 1
  const leadSpeed = (i: number) => frames[Math.min(i, last)].lead

  // 기록이 끝난 뒤에는 ACC 차가 자리를 잡으면(앞차와 속도가 같아지면) 재생을 끝낸다.
  // 가장 가까웠던 순간은 반드시 보여준다
  let closest = result.takeoverIndex
  let settled = simLast
  for (let i = simLast; i >= result.takeoverIndex; i--) {
    const step = result.steps[i]
    if (step.gap <= result.steps[closest].gap) closest = i
    const calm = Math.abs(step.speed - leadSpeed(i)) < SETTLED && Math.abs(step.accel) < SETTLED
    if (calm && (settled === i + 1 || i === simLast)) settled = i
  }
  const end = Math.max(last, closest, settled)
  const count = end + 1 + TAIL_STEPS

  const leadX = [0]
  for (let i = 1; i < count; i++) leadX.push(leadX[i - 1] + leadSpeed(i - 1) * STEP)

  // 속도가 줄어드는 정도로 브레이크등을 정한다
  const slowing = (speeds: (i: number) => number, i: number) =>
    i < last && (speeds(i + 1) - speeds(i)) / STEP < BRAKE_LIGHT

  const realAt = (i: number) => ({
    gap: frames[i].gap,
    speed: frames[i].ego,
    // 기록의 마지막 순간은 바로 앞의 상태를 그대로 둔다
    braking: slowing((k) => frames[k].ego, Math.min(i, last - 1)),
  })
  const accAt = (i: number) => {
    // 넘겨받는 순간까지는 기록과 똑같다
    if (i <= result.takeoverIndex) return realAt(i)
    const step = result.steps[i]
    return { gap: step.gap, speed: step.speed, braking: step.accel < BRAKE_LIGHT }
  }

  // limit: 이 화면이 멈추는 순번. 그 뒤로는 그 순간의 모습 그대로 둔다
  function sample(time: number, limit: number, carAt: (i: number) => ReturnType<typeof realAt>): CarNow {
    const position = Math.min(limit, count - 1, Math.max(0, Math.round((time / STEP) * 1e6) / 1e6))
    const index = Math.floor(position)
    const next = Math.min(index + 1, limit, count - 1)
    const ratio = position - index
    const a = carAt(index)
    const b = carAt(next)
    const gap = mix(a.gap, b.gap, ratio)
    const x = mix(leadX[index], leadX[next], ratio)
    return {
      gap,
      speed: mix(a.speed, b.speed, ratio),
      braking: a.braking,
      x: x - gap,
      leadX: x,
      // 멈춘 화면은 멈추기 직전의 브레이크등을 그대로 둔다
      leadBraking: slowing(leadSpeed, position >= limit ? Math.max(0, index - 1) : index),
    }
  }

  function at(time: number): Moment {
    const accLimit = result.collided ? simLast : Math.min(simLast, count - 1)
    return {
      real: { ...sample(time, last, realAt), ended: time >= last * STEP },
      acc: {
        ...sample(time, accLimit, accAt),
        active: time >= result.takeoverIndex * STEP,
        collided: result.collided && time >= simLast * STEP,
      },
    }
  }

  return {
    duration: (count - 1) * STEP,
    takeoverTime: result.takeoverIndex * STEP,
    recordEnd: last * STEP,
    refTime: scenario.refTime,
    realCrashTime: scenario.kind === 'crash' ? last * STEP : null,
    accCrashTime: result.collided ? simLast * STEP : null,
    at,
  }
}
