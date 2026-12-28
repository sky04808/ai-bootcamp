import { MathUtils } from 'three'
import { SPACING } from './room.js'
import { VIEWS } from './views.js'

const { lerp, smootherstep, clamp } = MathUtils

// 지금 몇 번째 섹션인지 소수로 돌려준다. (예: 1.5 = 두 번째와 세 번째의 중간)
export function getScrollPosition() {
  const sections = document.querySelectorAll('main section')
  const screenMiddle = window.innerHeight / 2

  for (let i = 0; i < sections.length - 1; i += 1) {
    const now = sections[i].getBoundingClientRect()
    const next = sections[i + 1].getBoundingClientRect()
    const nowMiddle = now.top + now.height / 2
    const nextMiddle = next.top + next.height / 2
    if (screenMiddle < nextMiddle) {
      return i + clamp((screenMiddle - nowMiddle) / (nextMiddle - nowMiddle), 0, 1)
    }
  }
  return sections.length - 1
}

// 스크롤 위치에 맞는 구도를 계산한다.
// 시간이 아니라 위치로만 정해지기 때문에, 위로 올리면 지나온 길을 그대로 되돌아간다.
export function getView(position) {
  const index = Math.min(Math.floor(position), VIEWS.length - 2)
  const from = VIEWS[index]
  const to = VIEWS[index + 1]
  const t = position - index
  const { move } = to

  const turn = smootherstep(t, ...move.turn) // 회전: 짧은 구간에서 빠르게
  const swing = Math.sin(turn * Math.PI) // 이동 중간에 가장 크고, 도착하면 0

  return {
    walk: position * SPACING, // 전시장을 따라 걸어간 거리
    look: Math.sin(t * Math.PI), // 걷는 동안 진행 방향으로 고개를 돌리는 정도
    angle: lerp(from.angle, to.angle, turn),
    tilt: lerp(from.tilt, to.tilt, turn) + move.pitch * swing,
    roll: move.roll * swing,
    x: lerp(from.position[0], to.position[0], t),
    y: lerp(from.position[1], to.position[1], t) + move.lift * swing,
    z: lerp(from.position[2], to.position[2], t),
  }
}
