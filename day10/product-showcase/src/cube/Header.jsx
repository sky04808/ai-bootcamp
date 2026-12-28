import { useEffect, useState } from 'react'
import { getScrollPosition } from './scroll.js'
import { SECTIONS } from './sections.js'

// 화면 위쪽의 제품 이름과 섹션 바로가기
export default function Header({ onMove }) {
  const [current, setCurrent] = useState(0)

  useEffect(() => {
    const update = () => setCurrent(Math.round(getScrollPosition()))
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  return (
    <header>
      <strong>{SECTIONS[0].title}</strong>
      <nav aria-label="섹션 바로가기">
        {SECTIONS.map((section, index) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            aria-current={index === current ? 'true' : undefined}
            onClick={(event) => {
              event.preventDefault()
              onMove(index)
            }}
          >
            {section.menu}
          </a>
        ))}
      </nav>
    </header>
  )
}
