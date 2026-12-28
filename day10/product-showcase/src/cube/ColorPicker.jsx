import { useEffect, useState } from 'react'
import { COLORS } from './colors.js'
import { getScrollPosition } from './scroll.js'
import { SECTIONS } from './sections.js'

const COLOR_SECTION = SECTIONS.findIndex((section) => section.id === 'color')

// 색상 섹션에 도착하면 나타나는 색상 버튼
export default function ColorPicker({ color, onChange }) {
  const [isShown, setIsShown] = useState(false)

  useEffect(() => {
    const update = () => setIsShown(Math.abs(getScrollPosition() - COLOR_SECTION) < 0.15)
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  return (
    <div className="colors" data-shown={isShown} role="group" aria-label="제품 색상">
      {COLORS.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === color.id}
          onClick={() => onChange(item)}
        >
          <i style={{ background: item.chip }} />
          {item.name}
        </button>
      ))}
    </div>
  )
}
