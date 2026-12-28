// 미세먼지 등급. 환경부 기준의 네 단계
export const GRADES = [
  { name: '좋음', color: '#4a9fe8' },
  { name: '보통', color: '#4fb87a' },
  { name: '나쁨', color: '#f0a63a' },
  { name: '매우 나쁨', color: '#e5534b' },
]
export const UNKNOWN = { name: '측정값 없음', color: '#7d8b93' }

const step = (value, limits) => {
  if (value === null || value === undefined) return -1
  const index = limits.findIndex((limit) => value <= limit)
  return index < 0 ? 3 : index
}

// 미세먼지(PM10)와 초미세먼지(PM2.5) 가운데 더 나쁜 쪽의 등급
export function getGrade({ pm10, pm25 }) {
  return GRADES[Math.max(step(pm25, [15, 35, 75]), step(pm10, [30, 80, 150]))] ?? UNKNOWN
}

export const TRAFFIC = {
  1: { name: '원활', color: '#4fb87a' },
  2: { name: '서행', color: '#f0c03a' },
  3: { name: '정체', color: '#e5534b' },
}

export const INCIDENT_COLORS = { 사고: '#e5534b', 공사: '#f0a63a', 행사: '#c9a7e8', 기상: '#4a9fe8', 통제: '#e5534b', 기타: '#aab6bc' }
