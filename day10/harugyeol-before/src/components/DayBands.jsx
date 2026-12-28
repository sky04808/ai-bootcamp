import { CATEGORIES } from '../lib/categories.js'

const HEIGHT = 120

// 오늘의 결: 할 일마다 한 겹. 오래 걸리는 일일수록 두껍고, 끝내면 색이 찬다.
export default function DayBands({ tasks }) {
  // 아주 짧은 일도 보이도록 최소 두께를 준다.
  const weights = tasks.map((task) => Math.max(25, Math.min(task.minutes, 120)))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let y = 12

  return (
    <svg
      viewBox={`0 0 1000 ${HEIGHT}`}
      preserveAspectRatio="none"
      className="block h-28 w-full rounded-2xl bg-[#faf6f7]"
      aria-hidden="true"
    >
      {tasks.map((task, index) => {
        const top = y
        y += (weights[index] / total) * (HEIGHT - 12)
        const points = Array.from(
          { length: 41 },
          (_, i) => `${i * 25},${(top + Math.sin(i / 4.2 + index * 0.6) * 6).toFixed(1)}`,
        )
        return (
          <path
            key={task.id}
            d={`M${points.join('L')}V${HEIGHT}H0Z`}
            fill={task.done ? CATEGORIES[task.category].color : '#faf6f7'}
            stroke={task.done ? 'none' : '#dccbd2'}
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
            className="transition-[fill] duration-500"
          />
        )
      })}
    </svg>
  )
}
