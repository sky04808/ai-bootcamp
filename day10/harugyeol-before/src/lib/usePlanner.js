import { useEffect, useState } from 'react'

const KEY = 'harugyeol'
const PAST_STREAK = 11 // 어제까지 연속으로 달성한 날 (예시)
const PAST_WEEK = [95, 140, 60, 175, 120, 85] // 6일 전부터 어제까지 공부한 분 (예시)

const SAMPLE_TASKS = [
  { id: 's1', title: '일어나서 스트레칭', category: 'routine', time: '07:30', minutes: 10, done: true },
  { id: 's2', title: '토익 단어 50개', category: 'study', time: '09:00', minutes: 40, done: true },
  { id: 's3', title: '통계학 과제 3번까지', category: 'assignment', time: '13:00', minutes: 90, done: false },
  { id: 's4', title: '카페 알바', category: 'plan', time: '16:00', minutes: 180, done: false },
  { id: 's5', title: '한국사 인강 12강', category: 'study', time: '20:00', minutes: 50, done: false },
  { id: 's6', title: '일기 세 줄', category: 'routine', time: '23:00', minutes: 10, done: false },
]

const dayKey = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
const createDay = () => ({
  day: dayKey(new Date()),
  tasks: SAMPLE_TASKS,
  seconds: 45 * 60, // 오늘 공부한 시간(초)
  startedAt: null, // 공부 기록을 시작한 시각. 멈춰 있으면 null
})

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    // 날짜가 바뀌면 새 하루를 시작한다.
    if (saved?.day === dayKey(new Date()) && Array.isArray(saved.tasks)) return saved
  } catch {
    // 저장된 내용이 깨졌으면 예시로 다시 시작한다.
  }
  return createDay()
}

// 대시보드의 모든 데이터. 이 브라우저에만 저장된다.
export default function usePlanner() {
  const [state, setState] = useState(load)
  const [now, setNow] = useState(() => Date.now())
  const isRunning = state.startedAt !== null

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      // 저장할 수 없는 브라우저에서도 화면은 그대로 쓸 수 있다.
    }
  }, [state])

  useEffect(() => {
    if (!isRunning) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [isRunning])

  const running = isRunning ? Math.max(0, Math.floor((now - state.startedAt) / 1000)) : 0
  const doneCount = state.tasks.filter((task) => task.done).length

  // 최근 7일. 마지막이 오늘이다.
  const week = [...PAST_WEEK, (state.seconds + running) / 60].map((minutes, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - index))
    return { date, minutes: Math.floor(minutes), isToday: index === 6 }
  })

  return {
    tasks: state.tasks,
    doneCount,
    week,
    running,
    isRunning,
    streak: PAST_STREAK + (doneCount > 0 ? 1 : 0),
    toggleTask: (id) =>
      setState((old) => ({
        ...old,
        tasks: old.tasks.map((task) => (task.id === id ? { ...task, done: !task.done } : task)),
      })),
    removeTask: (id) =>
      setState((old) => ({ ...old, tasks: old.tasks.filter((task) => task.id !== id) })),
    addTasks: (tasks) =>
      setState((old) => ({
        ...old,
        // 시간이 정해지지 않은 일은 맨 뒤로 보낸다.
        tasks: [...old.tasks, ...tasks].sort((a, b) =>
          (a.time || '99').localeCompare(b.time || '99'),
        ),
      })),
    toggleTimer: () => {
      const time = Date.now()
      setNow(time)
      setState((old) =>
        old.startedAt === null
          ? { ...old, startedAt: time }
          : {
              ...old,
              seconds: old.seconds + Math.floor((time - old.startedAt) / 1000),
              startedAt: null,
            },
      )
    },
  }
}
