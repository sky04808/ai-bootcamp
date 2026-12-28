import { toMap } from './geo.js'

const PERIOD = 3 // 어두워졌다 밝아지는 데 걸리는 시간(초)

// 구마다의 밝기(0 어두움 ~ 1 밝음). 이웃한 구와 어긋나도록 빠르기와 시작점을 조금씩 다르게 한다.
//   selected: 고른 구의 순서. 고른 구는 계속 밝고 나머지는 어둡게 멈춘다. 없으면 -1
export function getGlow(index, time, selected, calm) {
  if (selected >= 0) return index === selected ? 1 : 0.1
  if (calm) return index % 2 ? 0.75 : 0.25 // 움직임을 줄인 설정에서는 깜빡이지 않는다
  const period = PERIOD * (0.8 + index * 0.05)
  return 0.5 + 0.5 * Math.sin((time / period) * Math.PI * 2 + index * 2.4)
}

// 구의 넓이(km²)로 다가갈 거리(km)를 정한다. 가장 작은 구는 1km, 넓은 군은 2.5km
export function getCloseUp({ geometry }) {
  let area = 0
  for (const [ring] of geometry.coordinates) {
    const points = ring.map(([lon, lat]) => toMap(lon, lat))
    let sum = 0
    for (let i = 1; i < points.length; i += 1) sum += points[i - 1][0] * points[i][1] - points[i][0] * points[i - 1][1]
    area += Math.abs(sum) / 2
  }
  return Math.min(2.5, Math.max(1, 1 + (Math.sqrt(area) - 2.7) / 7))
}
