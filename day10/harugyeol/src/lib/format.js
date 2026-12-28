// 95 → "1시간 35분"
export function formatMinutes(minutes) {
  const total = Math.floor(minutes)
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (!hours) return `${rest}분`
  return rest ? `${hours}시간 ${rest}분` : `${hours}시간`
}
