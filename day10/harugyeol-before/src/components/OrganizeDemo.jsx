import { useState } from 'react'
import { formatMinutes } from '../lib/format.js'
import { organize } from '../lib/organize.js'
import TaskChip from './TaskChip.jsx'

const EXAMPLE = '영어 단어 30분, 4시에 알바 3시간, 통계 과제 1시간 반, 자기 전에 스트레칭'

// 랜딩 페이지에서 바로 써보는 '할 일 자동 정리'
export default function OrganizeDemo() {
  const [text, setText] = useState(EXAMPLE)
  const [tasks, setTasks] = useState(() => organize(EXAMPLE))

  return (
    <div className="grid items-start gap-8 md:grid-cols-2">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          setTasks(organize(text))
        }}
      >
        <label htmlFor="demo" className="text-soft">
          할 일을 쉼표로 나눠 생각나는 대로 적어 보세요
        </label>
        <textarea
          id="demo"
          rows="4"
          maxLength="200"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="mt-3 block w-full resize-none rounded-2xl border border-line bg-white p-5 text-lg leading-relaxed"
        />
        <button className="mt-4 min-h-12 rounded-full bg-ink px-6 font-semibold text-white transition-colors hover:bg-cherry">
          정리하기
        </button>
      </form>

      <ul aria-live="polite" className="divide-y divide-line border-y border-line">
        {tasks.length === 0 && <li className="py-6 text-soft">왼쪽에 할 일을 적으면 여기에 정리돼요.</li>}
        {tasks.map((task) => (
          <li key={task.id} className="flex items-center gap-4 py-4">
            <span className="w-14 shrink-0 tabular-nums">{task.time || '미정'}</span>
            <span className="min-w-0 flex-1 text-lg break-words">{task.title}</span>
            <span className="text-sm whitespace-nowrap text-soft">{formatMinutes(task.minutes)}</span>
            <TaskChip category={task.category} />
          </li>
        ))}
      </ul>
    </div>
  )
}
