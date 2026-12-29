// 어떤 시각을 넣어도 그 순간의 3D와 숫자를 계산해 준다.
// 이전 화면을 기억하지 않으므로 멈추거나 건너뛰어도 영상과 어긋나지 않는다.

import type { CarState, Scene } from './types.ts'

const STEP = 0.1 // 장면 파일의 시간 간격(초)
const FADE = 0.3 // 차가 나타나고 사라지는 시간(초)
const FAR = 80 // 이보다 먼 차는 그리지 않는다(m)
const FAR_FADE = 5 // 80m 앞에서부터 흐려지는 거리(m)

// 한 차가 끊기지 않고 보인 구간
type Span = { id: string; start: number; states: CarState[] }

export type CarView = CarState & { opacity: number }

export type Moment = {
  speed: number
  accel: number
  leadId: string | null
  gap: number | null
  thw: number | null
  distance: number // 장면이 시작된 뒤 내 차가 달린 거리(m)
  cars: CarView[]
}

export type Timeline = { carIds: string[]; at: (time: number) => Moment }

const mix = (a: number, b: number, ratio: number) => a + (b - a) * ratio
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function findSpans(scene: Scene): Span[] {
  const spans: Span[] = []
  const open = new Map<string, Span>()
  scene.frames.forEach((frame, index) => {
    const seen = new Set(frame.cars.map((car) => car.id))
    for (const id of [...open.keys()]) if (!seen.has(id)) open.delete(id)
    for (const car of frame.cars) {
      let span = open.get(car.id)
      if (!span) {
        span = { id: car.id, start: index, states: [] }
        open.set(car.id, span)
        spans.push(span)
      }
      span.states.push(car)
    }
  })
  return spans
}

export function createTimeline(scene: Scene): Timeline {
  const { frames } = scene
  const last = frames.length - 1
  const spans = findSpans(scene)

  const distances = [0]
  for (let i = 1; i <= last; i++) {
    distances.push(distances[i - 1] + ((frames[i - 1].speed + frames[i].speed) / 2) * STEP)
  }

  function viewCar(span: Span, position: number, mySpeed: number): CarView | null {
    const end = span.start + span.states.length - 1
    const late = (position - end) * STEP // 사라진 뒤 지난 시간(초)
    if (position < span.start || late >= FADE) return null

    const local = clamp(position - span.start, 0, span.states.length - 1)
    const a = span.states[Math.floor(local)]
    const b = span.states[Math.ceil(local)]
    const ratio = local % 1
    const v = mix(a.v, b.v, ratio)
    // 사라지는 동안에는 마지막 속도로 계속 움직인다
    const x = mix(a.x, b.x, ratio) + Math.max(0, late) * (v - mySpeed)
    // 장면이 시작할 때부터 있던 차는 처음부터 진하게 보인다
    const fadeIn = span.start === 0 ? 1 : ((position - span.start) * STEP) / FADE
    const fadeOut = 1 - Math.max(0, late) / FADE
    const opacity = clamp(Math.min(fadeIn, fadeOut, (FAR - x) / FAR_FADE), 0, 1)
    if (opacity <= 0) return null
    return { id: span.id, x, y: mix(a.y, b.y, ratio), v, opacity }
  }

  function at(time: number): Moment {
    // 0.3 / 0.1 = 2.9999...처럼 되는 계산 오차를 없앤다
    const position = clamp(Math.round((time / STEP) * 1e6) / 1e6, 0, last)
    const index = Math.floor(position)
    const ratio = position - index
    const a = frames[index]
    const b = frames[Math.min(index + 1, last)]

    // 앞차가 바뀌는 순간에는 두 차의 거리를 섞지 않는다
    const sameLead = a.leadId !== null && a.leadId === b.leadId
    const mixLead = (from: number | null, to: number | null) =>
      sameLead && from !== null && to !== null ? mix(from, to, ratio) : from

    const speed = mix(a.speed, b.speed, ratio)
    // 끊겼다 다시 나타난 차가 겹치면 더 진한 쪽만 남긴다
    const cars = new Map<string, CarView>()
    for (const span of spans) {
      const car = viewCar(span, position, speed)
      if (car && car.opacity > (cars.get(car.id)?.opacity ?? 0)) cars.set(car.id, car)
    }
    return {
      speed,
      accel: mix(a.accel, b.accel, ratio),
      leadId: a.leadId,
      gap: mixLead(a.gap, b.gap),
      thw: mixLead(a.thw, b.thw),
      distance: mix(distances[index], distances[Math.min(index + 1, last)], ratio),
      cars: [...cars.values()],
    }
  }

  return { carIds: [...new Set(spans.map((span) => span.id))], at }
}
