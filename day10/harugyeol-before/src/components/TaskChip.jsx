import { CATEGORIES } from '../lib/categories.js'

// 할 일의 종류를 알려주는 이름표
export default function TaskChip({ category }) {
  const { name, color } = CATEGORIES[category]
  return (
    <span className="shrink-0 rounded-full px-2.5 py-0.5 text-[13px]" style={{ background: color }}>
      {name}
    </span>
  )
}
