// 결과를 화면에 쓸 글로 바꾼다

import type { SimResult } from './simulate.ts'
import type { Scenario } from './types.ts'

export const kmh = (speed: number) => Math.round(speed * 3.6)

// 충돌 속도를 글로 쓴다. 거의 멈춘 채 닿았으면 0km/h 대신 말로 쓴다 (기획서 17장)
export function crashText(speed: number): string {
  return kmh(speed) === 0 ? '아주 느리게 닿음' : `충돌 ${kmh(speed)}km/h`
}

// 이보다 가까이 다가갔으면 피했더라도 안정적으로 피한 것이 아니다.
// 기본 ACC가 멈췄을 때 앞차와 두려는 거리(2m)를 기준으로 삼았다 (기획서 14장)
export const SAFE_GAP = 2

// 화면에 보이는 숫자(소수 첫째 자리)로 판정한다. 1.96을 "2.0"으로 보여 주면서 가깝다고 하는 일을 막는다
export const shown = (value: number) => Math.round(value * 10) / 10

// 충돌은 피했지만 너무 가까이 다가갔다
export function isNarrow(result: SimResult): boolean {
  return !result.collided && shown(result.minGap) < SAFE_GAP
}

export function accOutcome(result: SimResult): string {
  if (result.collided) return crashText(result.collisionSpeed ?? 0)
  return isNarrow(result) ? '아슬아슬하게 피함' : '충돌 피함'
}

// 결과의 색: 충돌은 빨강, 아슬아슬하면 주황, 안정적으로 피했으면 강조색
export function outcomeTone(result: SimResult): 'crash' | 'warn' | 'on' {
  return result.collided ? 'crash' : isNarrow(result) ? 'warn' : 'on'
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
