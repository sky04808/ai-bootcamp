// 장면 파일 형식 (기획서 12장)

export type SceneKind = 'brake' | 'close' | 'cutin'

export type CarState = {
  id: string
  x: number // 앞 거리(m)
  y: number // 왼쪽 거리(m)
  v: number // 속도(m/s)
}

export type Frame = {
  t: number
  speed: number
  accel: number
  steer: number
  leadId: string | null
  gap: number | null
  thw: number | null
  cars: CarState[]
}

export type Scene = {
  id: string
  types: SceneKind[]
  title: string
  duration: number
  eventTime: number
  headline: { label: string; value: number; unit: string }
  focusId: string | null
  source: { chunk: 1 | 2; route: string; segment: number; startSec: number }
  frames: Frame[]
}
