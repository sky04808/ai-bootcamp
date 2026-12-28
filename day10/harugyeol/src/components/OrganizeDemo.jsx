import { useState } from 'react'
import { formatMinutes } from '../lib/format.js'
import { organize } from '../lib/organize.js'
import CategoryIcon from './CategoryIcon.jsx'

const EXAMPLE = '영어 단어 30분, 4시에 알바 3시간, 통계 과제 1시간 반, 자기 전에 스트레칭'

// 랜딩 페이지에서 바로 써보는 '할 일 자동 정리'
export default function OrganizeDemo() {
  const [text, setText] = useState(EXAMPLE)
  const [tasks, setTasks] = useState(() => organize(EXAMPLE))

  return (
    <div className="mt-8 grid items-start gap-8 md:grid-cols-2">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          setTasks(organize(text))
        }}
      >
        <label htmlFor="demo" className="font-semibold">
          쉼표로 나눠서 적어 보세요
        </label>
        <textarea
          id="demo"
          rows="5"
          maxLength="200"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="mt-3 block w-full resize-none rounded-2xl border border-line bg-paper p-4"
        />
        <button className="pill mt-4 bg-pink text-green">정리해 보기</button>
      </form>

      <ul aria-live="polite" className="space-y-4">
        {tasks.length === 0 && <li className="text-soft">할 일을 적으면 여기에 시간순으로 정리돼요.</li>}
        {tasks.map((task) => (
          <li key={task.id} className="flex items-center gap-3">
            <CategoryIcon category={task.category} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold break-words">{task.title}</span>
              <span className="block text-sm text-soft tabular-nums">
                {task.time || '시간 미정'}, {formatMinutes(task.minutes)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
