import { useState } from 'react'
import { formatMinutes } from '../lib/format.js'

const dayName = (date) => date.toLocaleDateString('ko-KR', { weekday: 'short' })
const fullDate = (date) =>
  date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })

// 최근 7일의 공부 시간 막대그래프
export default function StudyChart({ week }) {
  const [active, setActive] = useState(null) // 설명을 보여줄 막대
  // 눈금은 1시간 단위로 떨어지게 맞춘다.
  const maxHours = Math.max(3, Math.ceil(Math.max(...week.map((day) => day.minutes)) / 60))
  const step = Math.ceil(maxHours / 4)
  const top = Math.ceil(maxHours / step) * step
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step)

  return (
    <div className="flex gap-3">
      <div className="relative h-48 w-9 shrink-0 text-right text-xs text-soft" aria-hidden="true">
        {ticks.map((hour) => (
          <span
            key={hour}
            className="absolute right-0 translate-y-1/2 whitespace-nowrap"
            style={{ bottom: `${(hour / top) * 100}%` }}
          >
            {hour}시간
          </span>
        ))}
      </div>
      <div className="relative min-w-0 flex-1">
        <div className="absolute inset-x-0 top-0 h-48" aria-hidden="true">
          {ticks.map((hour) => (
            <div
              key={hour}
              className="absolute inset-x-0 border-t border-line"
              style={{ bottom: `${(hour / top) * 100}%` }}
            />
          ))}
        </div>
        <ul className="relative flex">
          {week.map((day, index) => (
            <li key={day.date.toDateString()} className="relative flex-1">
              <button
                type="button"
                aria-label={`${fullDate(day.date)} ${formatMinutes(day.minutes)}`}
                onPointerEnter={() => setActive(index)}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
                className="block w-full"
              >
                <span className="flex h-48 items-end justify-center">
                  <span
                    className={`relative w-6 rounded-t transition-[height] duration-500 ${
                      active === index ? 'bg-cherry-deep' : 'bg-cherry'
                    }`}
                    style={{ height: `${(day.minutes / top / 60) * 100}%` }}
                  >
                    {(day.isToday || active === index) && (
                      <span
                        className={`absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 rounded-md px-1.5 py-0.5 text-xs whitespace-nowrap ${
                          active === index ? 'z-10 bg-ink text-white' : 'bg-white text-ink'
                        }`}
                      >
                        {formatMinutes(day.minutes)}
                      </span>
                    )}
                  </span>
                </span>
                <span className={`mt-2 block text-sm ${day.isToday ? 'font-bold' : 'text-soft'}`}>
                  {day.isToday ? '오늘' : dayName(day.date)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
