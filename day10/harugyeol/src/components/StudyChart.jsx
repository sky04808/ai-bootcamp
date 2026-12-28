import { formatMinutes } from '../lib/format.js'

const dayName = (date) => date.toLocaleDateString('ko-KR', { weekday: 'short' })
const fullDate = (date) =>
  date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })

// 최근 7일의 공부 시간 막대그래프. 막대마다 시간을 적어서 눈금 없이도 읽을 수 있다.
export default function StudyChart({ week }) {
  const longest = Math.max(60, ...week.map((day) => day.minutes))

  return (
    <ul className="flex gap-1.5 sm:gap-3">
      {week.map((day) => (
        <li key={day.date.toDateString()} className="min-w-0 flex-1 text-center">
          <span className="sr-only">{`${fullDate(day.date)} ${formatMinutes(day.minutes)}`}</span>
          <div aria-hidden="true">
            <div className="flex h-52 flex-col justify-end border-b border-line">
              <span className={`mb-2 text-[13px] leading-tight ${day.isToday ? 'font-bold' : 'text-soft'}`}>
                {formatMinutes(day.minutes)
                  .split(' ')
                  .map((part) => (
                    <span key={part} className="block">
                      {part}
                    </span>
                  ))}
              </span>
              <span
                className={`mx-auto block w-full max-w-14 rounded-t-xl ${day.isToday ? 'bg-green' : 'bg-pink'}`}
                style={{ height: `${(day.minutes / longest) * 158}px` }}
              />
            </div>
            <span className={`mt-2 block ${day.isToday ? 'font-bold' : 'text-soft'}`}>
              {day.isToday ? '오늘' : dayName(day.date)}
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}
