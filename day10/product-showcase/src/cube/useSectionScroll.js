import { useCallback, useEffect, useRef } from 'react'
import { getScrollPosition } from './scroll.js'

const MOVE_SECONDS = 1.6 // 한 섹션을 이동하는 데 걸리는 시간
const WHEEL_PAUSE = 160 // 휠이 이만큼(ms) 멈춰야 '스크롤 한 번'이 끝난 것으로 본다
const SWIPE_DISTANCE = 40 // 손가락을 이만큼(px) 밀면 이동한다

const NEXT_KEYS = ['ArrowDown', 'PageDown', ' ']
const PREVIOUS_KEYS = ['ArrowUp', 'PageUp']

// 스크롤을 얼마나 세게, 많이 했는지와 상관없이 한 번에 섹션 하나만 이동하게 한다.
// 돌려주는 함수에 섹션 번호를 넣으면 그 섹션으로 바로 이동한다. (위쪽 메뉴에서 사용)
export default function useSectionScroll() {
  const moveToRef = useRef(null)

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const getSections = () => [...document.querySelectorAll('main section')]

    let frame = 0 // 0이 아니면 이동하는 중
    let currentIndex = Math.round(getScrollPosition())
    let lastWheelTime = -Infinity
    let touchStart = null

    // 그 섹션이 화면에 꽉 차는 스크롤 위치. 마지막 섹션은 맨 아래 안내문까지 보이게 한다.
    function getTop(index) {
      const sections = getSections()
      if (index === sections.length - 1) {
        return document.documentElement.scrollHeight - window.innerHeight
      }
      return sections[index].offsetTop
    }

    function moveTo(index) {
      currentIndex = index
      const from = window.scrollY
      const to = getTop(index)
      if (reducedMotion.matches) {
        window.scrollTo(0, to)
        return
      }

      // 여러 섹션을 건너뛸 때는 너무 빨라지지 않게 시간을 조금 늘린다.
      const steps = Math.max(1, Math.abs(index - getScrollPosition()))
      const seconds = MOVE_SECONDS * Math.sqrt(steps)
      const startTime = performance.now()
      const step = (now) => {
        const t = Math.min(1, Math.max(0, now - startTime) / 1000 / seconds)
        const eased = (1 - Math.cos(Math.PI * t)) / 2 // 부드럽게 출발하고 멈춘다
        window.scrollTo(0, from + (to - from) * eased)
        frame = t < 1 ? requestAnimationFrame(step) : 0
      }
      frame = requestAnimationFrame(step)
    }

    moveToRef.current = (index) => {
      if (!frame) moveTo(index)
    }

    // direction: 1 = 다음 섹션, -1 = 이전 섹션
    function moveOne(direction) {
      if (frame) return // 이동 중에 들어온 스크롤은 무시한다
      // 스크롤바를 끌어서 섹션 중간에 멈춰 있을 수도 있으므로 실제 위치에서 계산한다.
      const position = getScrollPosition()
      const index =
        direction > 0 ? Math.floor(position + 0.02) + 1 : Math.ceil(position - 0.02) - 1
      if (index >= 0 && index < getSections().length) moveTo(index)
    }

    function handleWheel(event) {
      if (event.ctrlKey) return // Ctrl + 휠은 브라우저 확대/축소
      event.preventDefault()
      if (event.deltaY === 0) return
      // 휠을 길게 굴리거나 터치패드의 관성으로 신호가 이어져도 한 번으로 센다.
      const isNewScroll = event.timeStamp - lastWheelTime > WHEEL_PAUSE
      lastWheelTime = event.timeStamp
      if (isNewScroll) moveOne(Math.sign(event.deltaY))
    }

    function handleTouchStart(event) {
      // 두 손가락 확대는 막지 않는다.
      touchStart = event.touches.length === 1 ? event.touches[0] : null
    }

    function handleTouchMove(event) {
      if (event.touches.length > 1) return
      event.preventDefault()
      if (touchStart === null) return
      const distance = touchStart.clientY - event.touches[0].clientY
      const sideways = Math.abs(touchStart.clientX - event.touches[0].clientX)
      if (sideways > Math.abs(distance)) return // 좌우로 미는 동작은 제품 돌리기
      if (Math.abs(distance) < SWIPE_DISTANCE) return
      touchStart = null // 손가락을 뗄 때까지 다시 이동하지 않는다
      moveOne(Math.sign(distance))
    }

    function handleKeyDown(event) {
      if (event.ctrlKey || event.altKey || event.metaKey) return
      // 버튼에서 누른 Space와 입력칸에서 누른 키는 원래 기능대로 둔다.
      if (event.target.closest('input, select, textarea')) return
      if (event.key === ' ' && event.target.closest('button, a')) return
      const isNext = NEXT_KEYS.includes(event.key) && !(event.key === ' ' && event.shiftKey)
      const isPrevious =
        PREVIOUS_KEYS.includes(event.key) || (event.key === ' ' && event.shiftKey)
      if (!isNext && !isPrevious) return
      event.preventDefault()
      if (!event.repeat) moveOne(isNext ? 1 : -1) // 꾹 누르고 있어도 한 번만
    }

    // 창 크기가 바뀌면 섹션 위치도 바뀌므로 보던 섹션에 다시 맞춘다.
    function handleResize() {
      cancelAnimationFrame(frame)
      frame = 0
      window.scrollTo(0, getTop(currentIndex))
    }

    // passive: false 여야 브라우저의 기본 스크롤을 막을 수 있다.
    window.addEventListener('wheel', handleWheel, { passive: false })
    window.addEventListener('touchstart', handleTouchStart, { passive: true })
    window.addEventListener('touchmove', handleTouchMove, { passive: false })
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('wheel', handleWheel)
      window.removeEventListener('touchstart', handleTouchStart)
      window.removeEventListener('touchmove', handleTouchMove)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleResize)
    }
  }, [])

  return useCallback((index) => moveToRef.current?.(index), [])
}
