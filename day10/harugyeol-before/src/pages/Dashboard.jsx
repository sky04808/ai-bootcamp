import { useState } from 'react'
import DayBands from '../components/DayBands.jsx'
import Logo from '../components/Logo.jsx'
import StudyChart from '../components/StudyChart.jsx'
import TaskChip from '../components/TaskChip.jsx'
import { formatMinutes } from '../lib/format.js'
import { organize } from '../lib/organize.js'
import { writeReviews } from '../lib/review.js'
import usePlanner from '../lib/usePlanner.js'

const MENU = [
  { id: 'tasks', name: '오늘 할 일', short: '할 일' },
  { id: 'study', name: '공부 시간', short: '공부' },
  { id: 'streak', name: '연속 달성', short: '연속' },
  { id: 'review', name: '한 줄 회고', short: '회고' },
]

// 넓은 화면에서는 왼쪽, 휴대폰에서는 아래쪽에 놓이는 메뉴
function Menu() {
  const [current, setCurrent] = useState('tasks')
  return (
    <aside className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white md:sticky md:top-0 md:flex md:h-dvh md:w-56 md:shrink-0 md:flex-col md:border-t-0 md:border-r md:px-4 md:py-7">
      <div className="hidden px-3 md:block">
        <Logo />
      </div>
      <nav className="flex md:mt-10 md:flex-col md:gap-1" aria-label="대시보드 메뉴">
        {MENU.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            onClick={() => setCurrent(item.id)}
            aria-current={current === item.id ? 'true' : undefined}
            className={`flex min-h-14 flex-1 items-center justify-center md:min-h-11 md:flex-none md:justify-start md:rounded-xl md:px-3 ${
              current === item.id
                ? 'font-bold text-cherry-deep md:bg-[#fdf1f4]'
                : 'text-soft hover:text-ink'
            }`}
          >
            <span className="md:hidden">{item.short}</span>
            <span className="hidden md:inline">{item.name}</span>
          </a>
        ))}
      </nav>
      <p className="mt-auto hidden px-3 text-xs leading-relaxed text-soft md:block">
        예시 데이터예요. 바꾼 내용은 이 브라우저에만 저장돼요.
      </p>
    </aside>
  )
}

function Tasks({ tasks, onToggle, onRemove, onAdd }) {
  const [text, setText] = useState('')
  return (
    <section id="tasks" className="scroll-mt-8">
      <h2 className="font-display text-2xl">오늘 할 일</h2>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (!text.trim()) return
          onAdd(organize(text))
          setText('')
        }}
      >
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength="200"
          aria-label="추가할 일. 쉼표로 나눠 여러 개를 적을 수 있어요"
          placeholder="8시에 영어 단어 30분, 방 청소"
          className="min-h-12 min-w-0 flex-1 rounded-full border border-line px-5 placeholder:text-soft"
        />
        <button className="min-h-12 shrink-0 rounded-full bg-ink px-5 font-semibold text-white transition-colors hover:bg-cherry">
          추가
        </button>
      </form>
      <ul className="mt-4 divide-y divide-line">
        {tasks.length === 0 && <li className="py-8 text-soft">아직 할 일이 없어요. 위에 한 줄만 적어 보세요.</li>}
        {tasks.map((task) => (
          <li key={task.id} className="flex items-center gap-3">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 py-3.5">
              <input
                type="checkbox"
                checked={task.done}
                onChange={() => onToggle(task.id)}
                className="size-5 shrink-0 accent-cherry"
              />
              <span className="min-w-0 flex-1">
                <span className={`block break-words ${task.done ? 'text-soft line-through' : ''}`}>
                  {task.title}
                </span>
                <span className="text-sm text-soft tabular-nums">
                  {task.time || '시간 미정'}, {formatMinutes(task.minutes)}
                </span>
              </span>
              <TaskChip category={task.category} />
            </label>
            <button
              type="button"
              onClick={() => onRemove(task.id)}
              aria-label={`${task.title} 삭제`}
              className="grid size-10 shrink-0 place-items-center rounded-full text-soft hover:bg-[#fdf1f4] hover:text-cherry-deep"
            >
              <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
                <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Timer({ running, isRunning, onToggle }) {
  const parts = [Math.floor(running / 3600), Math.floor(running / 60) % 60, running % 60]
  return (
    <section className="rounded-3xl bg-cherry p-7 text-white" aria-label="공부 시간 기록">
      <p>{isRunning ? '공부하는 중이에요' : '지금부터 공부할까요?'}</p>
      <p className="mt-3 font-display text-6xl tracking-[-0.05em] tabular-nums" role="timer">
        {parts.map((part) => String(part).padStart(2, '0')).join(':')}
      </p>
      <button
        type="button"
        onClick={onToggle}
        className="mt-6 min-h-12 w-full rounded-full bg-white font-semibold text-cherry-deep transition-colors hover:bg-butter hover:text-ink"
      >
        {isRunning ? '멈추고 기록하기' : '공부 시작'}
      </button>
    </section>
  )
}

function Streak({ streak, isTodayDone }) {
  // 최근 4주. 연속 달성한 날만큼 뒤에서부터 채운다. (그 전 기록은 예시)
  const missed = [2, 9, 15]
  const days = Array.from({ length: 28 }, (_, i) => (i === 27 ? isTodayDone : !missed.includes(i)))
  return (
    <section id="streak" className="scroll-mt-8 rounded-3xl bg-sky p-7">
      <h2 className="font-display text-2xl">연속 달성</h2>
      <p className="mt-2">
        <span className="font-display text-6xl tracking-tight">{streak}</span>일째
      </p>
      <div className="mt-5 grid grid-cols-7 gap-2" role="img" aria-label={`최근 4주 중 ${days.filter(Boolean).length}일 달성`}>
        {days.map((isDone, index) => (
          <span
            key={index}
            className={`aspect-square rounded-full ${isDone ? 'bg-ink' : 'bg-white/70'} ${
              index === 27 ? 'ring-2 ring-cherry ring-offset-2 ring-offset-sky' : ''
            }`}
          />
        ))}
      </div>
      <p className="mt-5 text-sm">
        {isTodayDone ? '오늘도 채웠어요.' : '할 일을 하나만 끝내면 오늘도 이어져요.'}
      </p>
    </section>
  )
}

function Review({ reviews }) {
  const [index, setIndex] = useState(0)
  return (
    <section id="review" className="flex scroll-mt-8 flex-col rounded-3xl bg-butter p-7">
      <h2 className="font-display text-2xl">AI 한 줄 회고</h2>
      <p className="my-6 font-hand text-[2rem] leading-snug" aria-live="polite">
        {reviews[index % reviews.length]}
      </p>
      <button
        type="button"
        onClick={() => setIndex(index + 1)}
        className="mt-auto min-h-11 self-start rounded-full border border-ink px-5 font-semibold transition-colors hover:bg-ink hover:text-white"
      >
        다르게 써줘
      </button>
    </section>
  )
}

export default function Dashboard() {
  const planner = usePlanner()
  const { tasks, doneCount, week } = planner
  const left = tasks.length - doneCount
  const total = week.reduce((sum, day) => sum + day.minutes, 0)

  let title = `오늘은 ${left}개 남았어요`
  if (!tasks.length) title = '오늘은 무엇을 해볼까요?'
  else if (!left) title = '오늘 할 일을 다 했어요'

  return (
    <div className="md:flex">
      <Menu />
      <main className="mx-auto w-full max-w-6xl min-w-0 px-5 pt-6 pb-28 md:px-10 md:py-9">
        <div className="mb-6 md:hidden">
          <Logo />
        </div>
        <p className="text-soft">
          {new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })}
        </p>
        <h1 className="mt-1 mb-6 font-display text-4xl tracking-tight md:text-5xl">{title}</h1>
        {tasks.length > 0 && (
          <>
            <DayBands tasks={tasks} />
            <p className="mt-2 text-sm text-soft">할 일을 끝낼 때마다 오늘의 결에 색이 차올라요.</p>
          </>
        )}

        <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Tasks
            tasks={tasks}
            onToggle={planner.toggleTask}
            onRemove={planner.removeTask}
            onAdd={planner.addTasks}
          />
          <div className="space-y-5">
            <Timer running={planner.running} isRunning={planner.isRunning} onToggle={planner.toggleTimer} />
            <Streak streak={planner.streak} isTodayDone={doneCount > 0} />
          </div>
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section id="study" className="scroll-mt-8 rounded-3xl border border-line p-7">
            <h2 className="font-display text-2xl">이번 주 공부 시간</h2>
            <p className="mt-1 mb-9 text-soft">최근 7일 동안 {formatMinutes(total)} 공부했어요</p>
            <StudyChart week={week} />
          </section>
          <Review reviews={writeReviews(planner)} />
        </div>
      </main>
    </div>
  )
}
