import { formatMinutes } from './format.js'

// 오늘의 기록을 보고 한 줄 회고를 쓴다. 진짜 AI 대신 규칙으로 만든 예시 문장이다.
export function writeReviews({ tasks, doneCount, week }) {
  const today = week.at(-1).minutes
  const yesterday = week.at(-2).minutes
  const next = tasks.find((task) => !task.done)
  const last = tasks.filter((task) => task.done).at(-1)
  const reviews = []

  if (tasks.length && !next) {
    reviews.push('오늘 적어 둔 일을 모두 끝냈어요. 남은 저녁은 마음 편히 쉬어요.')
  }
  if (last) reviews.push(`'${last.title}' 잘 해냈어요. 오늘 할 일 ${tasks.length}개 중 ${doneCount}개를 끝냈어요.`)
  if (next) {
    reviews.push(`다음은 '${next.title}' 차례예요. ${formatMinutes(next.minutes)}만 집중해 볼까요?`)
  }
  reviews.push(
    today >= yesterday
      ? `오늘 ${formatMinutes(today)} 공부했어요. 어제보다 많이 했어요!`
      : `오늘 ${formatMinutes(today)} 공부했어요. ${formatMinutes(yesterday - today)}만 더 하면 어제만큼이에요.`,
  )
  return reviews
}
