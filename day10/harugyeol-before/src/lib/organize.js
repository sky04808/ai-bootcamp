import { CATEGORIES, findCategory } from './categories.js'

const EVENING = 19 * 60 // 시간을 적지 않은 일은 저녁 7시부터 차례로 넣는다
const LAST = 23 * 60 + 30
const BREAK = 10 // 할 일 사이에 쉬는 시간(분)

const toClock = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

// "1시간 30분", "2시간 반", "40분" → 분
function takeDuration(text) {
  const match = text.match(/(\d+)\s*시간(?:\s*(반)|\s*(\d+)\s*분)?|(\d+)\s*분/)
  if (!match) return [null, text]
  const minutes = match[1]
    ? Number(match[1]) * 60 + (match[2] ? 30 : Number(match[3] ?? 0))
    : Number(match[4])
  return [minutes, text.replace(match[0], ' ')]
}

// "오후 4시 반", "16:30", "9시" → 자정부터 센 분
function takeStart(text) {
  const match = text.match(
    /(오전|오후|아침|저녁|밤)?\s*(\d{1,2})(?::(\d{2})|시(?!간)(?:\s*(반)|\s*(\d{1,2})분)?)(?:에|부터|까지)?/,
  )
  if (!match) return [null, text]
  const [whole, part, hourText, colon, half, minuteText] = match
  let hour = Number(hourText)
  const isMorning = part === '오전' || part === '아침'
  if (part && !isMorning && hour < 12) hour += 12
  if (isMorning && hour === 12) hour = 0
  // 오전, 오후를 적지 않은 1~7시는 오후로 본다.
  if (!part && !colon && hour >= 1 && hour <= 7) hour += 12
  const start = hour * 60 + (half ? 30 : Number(colon ?? minuteText ?? 0))
  return start < 24 * 60 ? [start, text.replace(whole, ' ')] : [null, text]
}

// 한 줄로 적은 글을 할 일 목록으로 바꾼다.
// 진짜 AI 대신 정해진 규칙으로 흉내 낸 예시다. AI를 연결할 때는 이 함수만 바꾸면 된다.
export function organize(text) {
  const items = text
    .split(/[,\n]|\s그리고\s/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      // 시각을 먼저 찾아야 "4시 30분"의 30분을 걸리는 시간으로 착각하지 않는다.
      const [start, afterStart] = takeStart(part)
      const [duration, rest] = takeDuration(afterStart)
      const title = rest.replace(/\s+/g, ' ').replace(/^동안\s|\s동안$/g, '').trim() || part
      const category = findCategory(title)
      return { title, category, start, minutes: duration || CATEGORIES[category].minutes }
    })

  const placed = items.filter((item) => item.start !== null)
  for (const item of items.filter((one) => one.start === null)) {
    let start = EVENING
    let clash
    // 이미 잡힌 일과 겹치면 그 뒤로 미룬다.
    while (
      (clash = placed.find((p) => start < p.start + p.minutes + BREAK && p.start < start + item.minutes + BREAK))
    ) {
      start = clash.start + clash.minutes + BREAK
    }
    placed.push({ ...item, start })
  }

  return placed
    .sort((a, b) => a.start - b.start)
    .map(({ start, ...item }) => ({
      ...item,
      id: crypto.randomUUID(),
      time: start <= LAST ? toClock(start) : '', // 자정에 가까우면 시간을 정하지 않는다
      done: false,
    }))
}
