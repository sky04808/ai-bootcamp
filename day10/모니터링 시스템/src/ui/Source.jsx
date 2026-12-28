// 이 값이 진짜인지 예시인지 항상 알려 주는 표시
export default function Source({ live }) {
  if (!live) return <span className="source">불러오는 중</span>
  if (live.source === 'error') return <span className="source is-error">불러오지 못함</span>
  if (live.source === 'sample') return <span className="source is-sample">예시 데이터</span>
  const time = new Date(live.updatedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
  return <span className="source is-live">실시간 · {time} 받음</span>
}
