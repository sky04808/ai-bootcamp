// public/scenarios.json의 형식 (기획서 13장)

export type Frame = {
  t: number // 초
  gap: number // 앞차와의 거리(m)
  ego: number // 내 차 속도(m/s)
  lead: number // 앞차 속도(m/s)
}

export type Scenario = {
  id: string
  kind: 'crash' | 'near'
  title: string
  story: string
  note: string | null // 이 상황에서만 알려야 할 점
  speedEstimated: boolean
  refTime: number // 기준 순간(초). 충돌은 기록의 마지막, 뻔함은 가장 가까웠던 순간
  latestTakeover: number | null // 넘겨받기 한계(기준 순간의 몇 초 전)
  frames: Frame[]
}
