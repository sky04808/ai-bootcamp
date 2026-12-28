import { useState } from 'react'
import CategoryIcon from '../components/CategoryIcon.jsx'
import Icon from '../components/Icon.jsx'
import Logo from '../components/Logo.jsx'
import Progress from '../components/Progress.jsx'
import StudyChart from '../components/StudyChart.jsx'
import { formatMinutes } from '../lib/format.js'
import { organize } from '../lib/organize.js'
import { writeReviews } from '../lib/review.js'
import usePlanner from '../lib/usePlanner.js'

const MENU = [
  { id: 'tasks', name: '할 일', icon: 'list' },
  { id: 'study', name: '공부 시간', icon: 'clock' },
  { id: 'streak', name: '연속 달성', icon: 'flag' },
  { id: 'review', name: '회고', icon: 'note' },
]

// 넓은 화면에서는 왼쪽, 휴대폰에서는 아래쪽에 놓이는 메뉴
function Menu() {
  const [current, setCurrent] = useState('tasks')
  return (
    <aside className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white lg:sticky lg:top-4 lg:flex lg:h-[calc(100dvh-32px)] lg:w-56 lg:shrink-0 lg:flex-col lg:rounded-card lg:border lg:p-5">
      <div className="hidden lg:block">
        <Logo />
      </div>
      <nav className="flex p-1.5 lg:mt-8 lg:flex-col lg:gap-1 lg:p-0" aria-label="대시보드 메뉴">
        {MENU.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            onClick={() => setCurrent(item.id)}
            aria-current={current === item.id ? 'true' : undefined}
            className={`flex min-h-12 flex-1 flex-col items-center justify-center rounded-2xl py-1 text-sm lg:flex-none lg:flex-row lg:justify-start lg:gap-3 lg:rounded-full lg:px-4 lg:text-base ${
              current === item.id ? 'bg-pink font-semibold text-green' : 'text-soft hover:text-ink'
            }`}
          >
            <Icon name={item.icon} />
            {item.name}
          </a>
        ))}
      </nav>
      <p className="mt-auto hidden text-sm text-soft lg:block">
        예시 데이터예요. 바꾼 내용은 이 브라우저에만 저장돼요.
      </p>
    </aside>
  )
}

function Tasks({ tasks, doneCount, onToggle, onRemove, onAdd }) {
  const [text, setText] = useState('')
  return (
    <section id="tasks" className="card scroll-mt-4 md:col-span-12 xl:col-span-7 xl:row-span-2">
      <h2 className="mb-4 text-2xl">
        {tasks.length ? `오늘 할 일 ${tasks.length}개 중 ${doneCount}개 완료` : '오늘 할 일'}
      </h2>
      <Progress done={doneCount} total={tasks.length} />
      <form
        className="mt-6 flex gap-2"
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
          className="min-h-12 min-w-0 flex-1 rounded-full border border-line bg-paper px-5 placeholder:text-soft"
        />
        <button className="pill shrink-0 bg-green text-white">추가</button>
      </form>
      <ul className="mt-4 divide-y divide-line">
        {tasks.length === 0 && <li className="py-6 text-soft">아직 할 일이 없어요. 위에 한 줄만 적어 보세요.</li>}
        {tasks.map((task) => (
          <li key={task.id} className="flex items-center gap-2">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-3.5">
              <CategoryIcon category={task.category} />
              <span className="min-w-0 flex-1">
                <span className={`block font-semibold break-words ${task.done ? 'text-soft line-through' : ''}`}>
                  {task.title}
                </span>
                <span className="block text-sm text-soft tabular-nums">
                  {task.time || '시간 미정'}, {formatMinutes(task.minutes)}
                </span>
              </span>
              <input
                type="checkbox"
                checked={task.done}
                onChange={() => onToggle(task.id)}
                className="size-6 shrink-0 accent-green"
              />
            </label>
            <button
              type="button"
              onClick={() => onRemove(task.id)}
              aria-label={`${task.title} 삭제`}
              className="grid size-10 shrink-0 place-items-center rounded-full text-soft transition-transform hover:scale-110 hover:text-ink"
            >
              <Icon name="close" className="size-4" />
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
    <section className="card md:col-span-5" aria-label="공부 시간 기록">
      <h2 className="text-xl">{isRunning ? '집중하고 있어요' : '지금 공부를 시작해 볼까요?'}</h2>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-blush p-5">
        <p className="text-4xl font-bold tracking-tight text-green tabular-nums" role="timer">
          {parts.map((part) => String(part).padStart(2, '0')).join(':')}
        </p>
        <button type="button" onClick={onToggle} className="pill bg-green text-white">
          {isRunning ? '멈추고 기록하기' : '공부 시작'}
        </button>
      </div>
    </section>
  )
}

function Streak({ streak, isTodayDone }) {
  // 최근 2주. 연속 달성한 날만큼 뒤에서부터 채운다. (그 전 기록은 예시)
  const days = Array.from({ length: 14 }, (_, i) => (i === 13 ? isTodayDone : i > 1))
  return (
    <section id="streak" className="card flex scroll-mt-4 flex-col md:col-span-7 xl:col-span-5">
      <h2 className="text-xl">
        <span className="mr-1 text-[56px] leading-none font-extrabold tracking-[-0.04em]">{streak}</span>일 연속으로
        해냈어요
      </h2>
      <div
        className="mt-6 grid flex-1 auto-rows-fr grid-cols-7 gap-2"
        role="img"
        aria-label={`최근 14일 중 ${days.filter(Boolean).length}일 달성`}
      >
        {days.map((isDone, index) => {
          // 라임 강조는 대시보드에서 '오늘' 한 칸에만 쓴다.
          let look = 'border-line bg-paper'
          if (isDone) look = index === 13 ? 'border-green bg-lime' : 'border-pink bg-pink'
          else if (index === 13) look = 'border-dashed border-green'
          return (
            <span key={index} className={`grid min-h-9 place-items-center rounded-2xl border text-green ${look}`}>
              {isDone && <Icon name="check" className="size-4" />}
            </span>
          )
        })}
      </div>
      <p className="mt-4 text-soft">
        {isTodayDone ? '오늘도 채웠어요. 내일 또 만나요.' : '할 일 1개만 끝내면 오늘도 이어져요.'}
      </p>
    </section>
  )
}

function Review({ reviews }) {
  const [index, setIndex] = useState(0)
  return (
    <section id="review" className="card flex scroll-mt-4 flex-col items-start md:col-span-12 xl:col-span-4">
      <h2 className="text-xl">AI 한 줄 회고</h2>
      <p
        className="my-5 w-full rounded-2xl rounded-bl-sm bg-pink p-5 text-xl leading-relaxed font-semibold"
        aria-live="polite"
      >
        {reviews[index % reviews.length]}
      </p>
      <button type="button" onClick={() => setIndex(index + 1)} className="pill mt-auto border border-green text-green">
        다르게 써주세요
      </button>
    </section>
  )
}

export default function Dashboard() {
  const planner = usePlanner()
  const { tasks, doneCount, week } = planner
  const total = week.reduce((sum, day) => sum + day.minutes, 0)
  const next = tasks.find((task) => !task.done)

  let title = '오늘은 무엇을 해볼까요?'
  if (next) title = `다음은 ${next.title}`
  else if (tasks.length) title = '오늘 할 일을 모두 끝냈어요'

  return (
    <div className="mx-auto max-w-[1400px] gap-6 p-4 pb-24 lg:flex lg:pb-4">
      <Menu />
      <main className="min-w-0 flex-1">
        <div className="mb-6 lg:hidden">
          <Logo />
        </div>
        <div className="mb-6 lg:mt-4">
          <p className="text-soft">
            {new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })}
          </p>
          <h1 className="text-[32px] md:text-[40px]">{title}</h1>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 xl:grid-rows-[auto_1fr_auto]">
          <Tasks
            tasks={tasks}
            doneCount={doneCount}
            onToggle={planner.toggleTask}
            onRemove={planner.removeTask}
            onAdd={planner.addTasks}
          />
          <Timer running={planner.running} isRunning={planner.isRunning} onToggle={planner.toggleTimer} />
          <Streak streak={planner.streak} isTodayDone={doneCount > 0} />
          <section id="study" className="card scroll-mt-4 md:col-span-12 xl:col-span-8">
            <h2 className="text-2xl">이번 주 공부 시간</h2>
            <p className="mt-1 mb-6 text-soft">최근 7일 동안 {formatMinutes(total)} 공부했어요.</p>
            <StudyChart week={week} />
          </section>
          <Review reviews={writeReviews(planner)} />
        </div>
      </main>
    </div>
  )
}
