// 결과를 화면에 쓸 글로 바꾼다

import type { SimResult } from './simulate.ts'
import type { Scenario } from './types.ts'

export const kmh = (speed: number) => Math.round(speed * 3.6)

// 충돌 속도를 글로 쓴다. 거의 멈춘 채 닿았으면 0km/h 대신 말로 쓴다 (기획서 17장)
export function crashText(speed: number): string {
  return kmh(speed) === 0 ? '아주 느리게 닿음' : `충돌 ${kmh(speed)}km/h`
}

export function accOutcome(result: SimResult): string {
  return result.collided ? crashText(result.collisionSpeed ?? 0) : '충돌 피함'
}

// 실제로 있었던 일
export function realOutcome(scenario: Scenario): string {
  const { frames } = scenario
  if (scenario.kind === 'crash') return crashText(frames[frames.length - 1].ego)
  return `충돌 피함 · 최소 거리 ${Math.min(...frames.map((frame) => frame.gap)).toFixed(1)}m`
}

export function takeoverName(takeover: number | null): string {
  return takeover === null ? '처음부터' : `${takeover}초 전`
}
