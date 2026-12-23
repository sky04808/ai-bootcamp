// 마감 목록을 다루는 순수 함수. 브라우저, 서버 함수, 테스트가 함께 쓴다. (비밀값을 넣지 않는다)

/** 한국 시간 기준 오늘 날짜 'YYYY-MM-DD' */
export function todayInKorea(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
}

/** 달력에 실제로 있는 'YYYY-MM-DD' 날짜인지 */
export function isValidDate(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

/** 마감까지 남은 날 수. 오늘이면 0, 지났으면 음수 */
export function daysLeft(due, today) {
  return Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export function dDayLabel(due, today) {
  const days = daysLeft(due, today);
  if (days === 0) return '오늘 마감';
  return days > 0 ? `D-${days}` : `${-days}일 지남`;
}

/** 마감이 가까운 순서로 정렬. 날짜가 같으면 과목 이름순. 원본 배열은 바꾸지 않는다 */
export function sortDeadlines(deadlines) {
  return [...deadlines].sort((a, b) =>
    a.due.localeCompare(b.due) || a.subject.localeCompare(b.subject, 'ko'));
}
