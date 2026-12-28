import { MathUtils } from 'three'
import { CENTER } from './geo.js'

// 시각으로 대구에서 보는 해의 높이와 방향(도)을 구한다. 1도 안팎의 간단한 계산식
export function getSun(date = new Date()) {
  const days = date.getTime() / 86400000 - 10957.5 // 2000년 1월 1일 12시부터 지난 날
  const rad = MathUtils.degToRad
  const mean = rad(357.529 + 0.98560028 * days)
  const long = rad(280.459 + 0.98564736 * days + 1.915 * Math.sin(mean) + 0.02 * Math.sin(2 * mean))
  const tilt = rad(23.439)
  const right = Math.atan2(Math.cos(tilt) * Math.sin(long), Math.cos(long))
  const declination = Math.asin(Math.sin(tilt) * Math.sin(long))
  const hour = rad(280.46062 + 360.98564737 * days + CENTER.lon) - right
  const lat = rad(CENTER.lat)
  const height = Math.asin(
    Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hour),
  )
  const azimuth = Math.atan2(-Math.sin(hour), Math.tan(declination) * Math.cos(lat) - Math.sin(lat) * Math.cos(hour))
  return { height: MathUtils.radToDeg(height), azimuth: MathUtils.euclideanModulo(MathUtils.radToDeg(azimuth), 360) }
}

// 낮과 밤을 미리 볼 때 쓰는 해의 위치. '지금'이면 실제 해의 위치를 쓴다.
export const SUN_MODES = { now: null, day: { height: 45, azimuth: 210 }, night: { height: -30, azimuth: 0 } }
