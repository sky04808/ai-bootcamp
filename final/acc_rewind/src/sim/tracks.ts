// 3D와 숫자에 쓸 움직임을 만든다 (기획서 18장).
// 앞차는 하나만 계산해서 두 화면이 함께 쓴다. 그래서 기록이 있는 동안 앞차 위치는 항상 같다.
// 한쪽 화면에서 충돌하거나 기록이 끝나면, 그 화면은 그 순간에 멈춘다.

import { STEP, type SimResult } from './simulate.ts'
import type { Scenario } from './types.ts'

export const CAR_LENGTH = 4.6
export const CAR_WIDTH = 1.8
const BRAKE_LIGHT = -1 // 이보다 센 감속이면 브레이크등을 켠다(m/s²)
const TAIL_STEPS = 15 // 끝난 뒤 1.5초를 더 보여준다
const LEAD_STEPS = 80 // 기준 순간의 8초 전부터 보여준다
const NEAR = 0.05 // 최소 거리에 이만큼(m) 안으로 들어오면 가장 가까운 순간으로 본다
const CALM = 0.1 // 속도 차이(m/s)와 가속도(m/s²)가 이보다 작으면 자리를 잡은 것으로 본다
const HOLD_STEPS = 10 // 기록이 끝난 뒤 1초는 빠르게 넘기지 않는다. 실제 충돌 장면이 이때 나온다
const SLOW = { speed: 1, accel: 0.5 } // 이보다 느리게 다가가는 구간은 빠르게 넘긴다
export const FAST_RATE = 4 // 빠르게 넘길 때의 배속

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
  start: number // 처음 재생을 시작하는 시각
  fastFrom: number // 이 시각부터 fastUntil까지는 거의 변화가 없어 빠르게 넘긴다. 없으면 Infinity
  fastUntil: number
  closestAfterEnd: boolean // 가장 가까운 순간이 재생이 끝난 뒤에 온다
  minGap: number // ACC가 넘겨받은 뒤의 최소 거리(m). 결과 칸의 숫자와 같다
  takeoverTime: number
  recordEnd: number
  refTime: number
  realCrashTime: number | null // 실제로 충돌한 시각. 충돌하지 않았으면 null
  accCrashTime: number | null // ACC가 충돌한 시각
  at: (time: number) => Moment
}

const mix = (a: number, b: number, ratio: number) => a + (b - a) * ratio

// 화면에 숫자로 쓰는 거리. 차의 위치는 그대로 두고 숫자만 결과와 맞춘다.
// 충돌한 뒤에는 0이다(기록의 마지막 거리는 0.1m쯤 남아 있다).
// ACC가 최소 거리에 거의 이르러 재생을 끝냈으면(NEAR) 최소 거리를 쓴다. 0.45m와 0.44m가 0.5m와 0.4m로 갈려 보이지 않게 한다
export function gapShown(tracks: Tracks, side: 'real' | 'acc', now: Moment): number {
  if (side === 'real') return tracks.realCrashTime !== null && now.real.ended ? 0 : now.real.gap
  if (now.acc.collided) return 0
  return now.acc.active && now.acc.gap - tracks.minGap < NEAR ? tracks.minGap : now.acc.gap
}

export function buildTracks(scenario: Scenario, result: SimResult): Tracks {
  const { frames } = scenario
  const last = frames.length - 1
  const simLast = result.steps.length - 1
  const leadSpeed = (i: number) => frames[Math.min(i, last)].lead

  // 재생은 볼 것이 끝나면 멈춘다. ACC 차가 가장 가까운 거리에 이르렀거나(NEAR), 앞차와 속도가 같아지면(CALM) 끝낸다.
  // 그 전에 아주 느리게 다가가기만 하는 구간(SLOW)은 빠르게 넘긴다
  const steps = result.steps
  let near = result.takeoverIndex
  while (near < simLast && steps[near].gap > result.minGap + NEAR) near++
  let calm = simLast
  let slow = simLast // 이 뒤로는 끝까지 아주 느리게만 움직인다
  const quiet = (i: number, speed: number, accel: number) =>
    Math.abs(steps[i].speed - leadSpeed(i)) < speed && Math.abs(steps[i].accel) < accel
  while (calm > result.takeoverIndex && quiet(calm - 1, CALM, CALM)) calm--
  const hold = Math.max(last + HOLD_STEPS, result.takeoverIndex)
  while (slow > hold && quiet(slow - 1, SLOW.speed, SLOW.accel)) slow--
  // 가장 가까운 순간이 재생이 끝난 뒤에 오는지. 아주 느리게 다가가는 중에 재생을 끝낸 경우다
  let closest = result.takeoverIndex
  for (let i = closest; i <= simLast; i++) if (steps[i].gap < steps[closest].gap) closest = i
  const end = result.collided ? Math.max(last, simLast) : Math.max(last, Math.min(near, calm))
  const count = end + 1 + TAIL_STEPS
  // 처음 재생은 기준 순간의 8초 전에서 시작한다. ACC가 그보다 먼저 충돌하면 그 충돌의 8초 전에서 시작한다.
  // 앞부분은 재생 막대로 되돌려 볼 수 있다
  const refIndex = Math.round(scenario.refTime / STEP)
  const startIndex = Math.max(0, (result.collided ? Math.min(refIndex, simLast) : refIndex) - LEAD_STEPS)
  const fast = !result.collided && slow < end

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
      real: { ...sample(time, last, realAt), ended: time >= last / 10 },
      acc: {
        ...sample(time, accLimit, accAt),
        active: time >= result.takeoverIndex / 10,
        collided: result.collided && time >= simLast / 10,
      },
    }
  }

  return {
    // 0.1을 곱하면 20.900000000000002처럼 오차가 생겨 재생 막대의 끝과 어긋난다. 그래서 10으로 나눈다
    duration: (count - 1) / 10,
    start: startIndex / 10,
    fastFrom: fast ? slow / 10 : Infinity,
    fastUntil: fast ? end / 10 : Infinity,
    closestAfterEnd: !result.collided && closest > count - 1,
    minGap: result.minGap,
    takeoverTime: result.takeoverIndex / 10,
    recordEnd: last / 10,
    refTime: scenario.refTime,
    realCrashTime: scenario.kind === 'crash' ? last / 10 : null,
    accCrashTime: result.collided ? simLast / 10 : null,
    at,
  }
}
