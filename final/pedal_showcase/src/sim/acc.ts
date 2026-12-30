// 기본 ACC (기획서 14장)

export type AccInput = {
  gap: number // 앞차와의 거리(m)
  speed: number // 내 속도(m/s)
  leadSpeed: number // 앞차 속도(m/s)
  targetGap: number // 목표 간격(초)
}

// 원하는 가속도(m/s²)를 돌려준다. 음수면 브레이크다
export type Controller = (input: AccInput) => number

export const DEFAULT_TARGET_GAP = 1.5

export const basicAcc: Controller = ({ gap, speed, leadSpeed, targetGap }) => {
  const wanted = 2 + targetGap * speed
  return 0.25 * (gap - wanted) + 0.9 * (leadSpeed - speed)
}
