// 할 일의 종류. icon은 components/Icon.jsx에 있는 이름이다.
//   words: 할 일에 이 낱말이 들어 있으면 그 종류로 분류한다 (위에서부터 먼저 찾는다)
//   minutes: 걸리는 시간을 적지 않았을 때 쓰는 기본값
export const CATEGORIES = {
  assignment: {
    name: '과제', icon: 'pencil', minutes: 60,
    words: ['과제', '레포트', '리포트', '발표', '제출', 'ppt', '숙제', '팀플'],
  },
  study: {
    name: '공부', icon: 'book', minutes: 50,
    words: ['공부', '단어', '문제', '인강', '강의', '시험', '토익', '복습', '예습', '수학', '영어', '통계', '독서'],
  },
  routine: {
    name: '루틴', icon: 'leaf', minutes: 20,
    words: ['운동', '스트레칭', '산책', '물 한', '물 마시', '일기', '청소', '정리', '요가', '필라테스', '빨래'],
  },
  plan: { name: '일정', icon: 'calendar', minutes: 60, words: [] }, // 나머지는 모두 일정
}

export function findCategory(text) {
  const lower = text.toLowerCase()
  const found = Object.entries(CATEGORIES).find(([, item]) =>
    item.words.some((word) => lower.includes(word)),
  )
  return found ? found[0] : 'plan'
}
