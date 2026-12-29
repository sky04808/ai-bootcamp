// 3D와 숫자에 쓸 움직임을 만든다 (기획서 18장).
// 앞차는 하나만 계산해서 두 화면이 함께 쓴다. 그래서 앞차 위치는 항상 같다.

import { STEP, type SimResult } from './simulate.ts'
import type { Scenario } from './types.ts'

export const CAR_LENGTH = 4.6
export const CAR_WIDTH = 1.8
const BRAKE_LIGHT = -1 // 이보다 센 감속이면 브레이크등을 켠다(m/s²)
const TAIL_STEPS = 10 // 끝난 뒤 1초를 더 보여준다

export type CarNow = {
  gap: number // 앞차 뒤 범퍼까지의 거리(m)
  speed: number // m/s
  braking: boolean
  x: number // 내 차 앞 범퍼의 위치(m)
}

export type Moment = {
  leadX: number // 앞차 뒤 범퍼의 위치(m)
  leadSpeed: number
  leadBraking: boolean
  real: CarNow & { ended: boolean } // ended: 기록이 끝남
  acc: CarNow & { active: boolean; collided: boolean } // active: ACC가 넘겨받음
}

export type Tracks = { duration: number; takeoverTime: number; recordEnd: number; at: (time: number) => Moment }

const mix = (a: number, b: number, ratio: number) => a + (b - a) * ratio

export function buildTracks(scenario: Scenario, result: SimResult): Tracks {
  const { frames } = scenario
  const last = frames.length - 1
  const simLast = result.steps.length - 1
  const count = Math.max(frames.length, result.steps.length) + TAIL_STEPS

  const leadSpeed = (i: number) => frames[Math.min(i, last)].lead
  const leadX = [0]
  for (let i = 1; i < count; i++) leadX.push(leadX[i - 1] + leadSpeed(i - 1) * STEP)

  // 속도가 줄어드는 정도로 브레이크등을 정한다
  const slowing = (speeds: (i: number) => number, i: number, end: number) =>
    i < end && (speeds(i + 1) - speeds(i)) / STEP < BRAKE_LIGHT

  const realAt = (i: number) => {
    const frame = frames[Math.min(i, last)]
    return {
      gap: frame.gap,
      speed: frame.ego,
      braking: slowing((k) => frames[k].ego, i, last),
      ended: i >= last,
    }
  }
  const accAt = (i: number) => {
    // 넘겨받기 전에는 기록과 똑같이 움직인다
    if (i < result.takeoverIndex) return { ...realAt(i), active: false, collided: false }
    const step = result.steps[Math.min(i, simLast)]
    return {
      gap: step.gap,
      speed: step.speed,
      braking: step.accel < BRAKE_LIGHT,
      active: true,
      collided: result.collided && i >= simLast,
    }
  }

  function at(time: number): Moment {
    const position = Math.min(count - 1, Math.max(0, Math.round((time / STEP) * 1e6) / 1e6))
    const index = Math.floor(position)
    const next = Math.min(index + 1, count - 1)
    const ratio = position - index
    const x = mix(leadX[index], leadX[next], ratio)
    const car = <T extends { gap: number; speed: number }>(a: T, b: T) => {
      const gap = mix(a.gap, b.gap, ratio)
      return { ...a, gap, speed: mix(a.speed, b.speed, ratio), x: x - gap }
    }
    return {
      leadX: x,
      leadSpeed: mix(leadSpeed(index), leadSpeed(next), ratio),
      leadBraking: slowing(leadSpeed, index, last),
      real: car(realAt(index), realAt(next)),
      acc: car(accAt(index), accAt(next)),
    }
  }

  return {
    duration: (count - 1) * STEP,
    takeoverTime: result.takeoverIndex * STEP,
    recordEnd: last * STEP,
    at,
  }
}
