import { CATEGORIES } from '../lib/categories.js'
import Icon from './Icon.jsx'

// 할 일의 종류를 알려주는 동그란 아이콘
export default function CategoryIcon({ category }) {
  const { name, icon } = CATEGORIES[category]
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-blush text-green" title={name}>
      <Icon name={icon} />
      <span className="sr-only">{name}</span>
    </span>
  )
}
