// 화면에 보여 줄 글자를 만드는 함수들

import type { Scene, SceneKind, SceneSummary } from './types.ts'

export const KIND_NAMES: Record<SceneKind, string> = {
  cutin: '끼어들기',
  brake: '급감속',
  close: '짧은 차간', // 표와 기획서의 '근접'. 거리가 아니라 시간이 짧다는 뜻이 보이게 한다
}

// 값이 없으면 0이 아니라 —로 쓴다
export function show(value: number | null, digits: number): string {
  if (value === null) return '—'
  const text = value.toFixed(digits)
  // 아주 작은 음수가 -0.0으로 보이지 않게 한다
  return Number(text) === 0 ? text.replace('-', '') : text
}

// 장면 번호의 앞부분이 그 장면을 대표하는 종류다. 예: cutin-02
export const mainKind = (id: string) => id.split('-')[0] as SceneKind

// 대표 종류를 맨 앞에 둔다
export function kindNames(scene: Pick<SceneSummary, 'id' | 'types'>): string[] {
  const main = mainKind(scene.id)
  return [main, ...scene.types.filter((kind) => kind !== main)].map((kind) => KIND_NAMES[kind])
}

// 원본 기록에서의 위치. 예: 2018-08-03 10:35 주행의 12분 38초
export function sourceText({ source }: Pick<SceneSummary, 'source'>, eventTime: number): string {
  const [date, clock] = source.route.split('_')[1].split('--')
  const [hour, minute] = clock.split('-')
  const total = Math.floor(source.segment * 60 + source.startSec + eventTime)
  // 분과 초 사이는 줄이 바뀌지 않는 공백(\u00a0)이다
  return `${date} ${hour}:${minute} 주행의 ${Math.floor(total / 60)}분\u00a0${total % 60}초`
}

// 위험 신호가 나온 순간의 한 줄 설명
export function eventText(scene: Scene): string {
  const frame = scene.frames[Math.round(scene.eventTime * 10)]
  const parts = [kindNames(scene).join('·')]
  if (mainKind(scene.id) === 'brake') parts.push(`감속도 ${show(frame.accel, 1)}m/s²`)
  if (frame.gap !== null) parts.push(`앞차와 ${show(frame.gap, 1)}m`)
  if (frame.thw !== null) parts.push(`차간 ${show(frame.thw, 2)}초`)
  return parts.join(' · ')
}
