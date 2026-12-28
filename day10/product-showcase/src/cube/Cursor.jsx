import { useEffect, useRef } from 'react'

// 마우스를 따라다니는 고리. 모양은 body의 data-cursor 값에 따라 style.css에서 바뀐다.
export default function Cursor() {
  const ref = useRef()

  useEffect(() => {
    const move = (event) => {
      if (event.pointerType !== 'mouse') return
      ref.current.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`
      ref.current.dataset.shown = 'true'
      ref.current.dataset.link = Boolean(event.target.closest?.('a, button'))
    }
    const hide = () => {
      ref.current.dataset.shown = 'false'
    }
    window.addEventListener('pointermove', move)
    document.documentElement.addEventListener('pointerleave', hide)
    return () => {
      window.removeEventListener('pointermove', move)
      document.documentElement.removeEventListener('pointerleave', hide)
    }
  }, [])

  return (
    <div ref={ref} className="cursor" aria-hidden="true">
      <i />
      <span>드래그해서 돌려보기</span>
    </div>
  )
}
