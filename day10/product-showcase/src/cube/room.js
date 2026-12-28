// 전시장의 크기. 단위는 제품과 같은 3D 공간의 길이다. (제품의 너비가 약 3)
export const SPACING = 12 // 전시 자리 사이의 간격
export const WALL_Z = -2.2 // 벽까지의 거리
export const FLOOR_Y = -0.95 // 바닥 높이. 제품의 가장 아래가 약 -0.7이라 살짝 떠 있다
export const EYE_Y = 0.6 // 카메라(눈) 높이
export const FOV = 45

const WIDE_SCREEN = 8 / 5

// 화면 크기에 맞춰 카메라 거리와, 벽에서 보이는 범위를 계산한다.
export function getLayout({ width, height }) {
  const aspect = width / height
  // 세로로 긴 화면에서는 제품이 잘리지 않도록 더 물러난다.
  const distance = 7 * Math.max(1, 0.8 / aspect)
  const visibleHeight = 2 * (distance - WALL_Z) * Math.tan((FOV * Math.PI) / 360)
  return {
    isWide: aspect >= WIDE_SCREEN,
    distance,
    visibleHeight,
    visibleWidth: visibleHeight * aspect,
    pixelsPerUnit: height / visibleHeight, // 벽에서 길이 1이 화면의 몇 px인지
  }
}
