import { useCallback, useEffect, useRef, useState } from 'react'

// 재생 시계. 두 3D 화면과 숫자가 이 시계 하나를 함께 읽는다
export function useClock(duration: number) {
  const time = useRef(0)
  const state = useRef({ playing: true, rate: 1 })
  const [playing, setPlayingState] = useState(true)
  const [rate, setRateState] = useState(1)

  const setPlaying = useCallback((next: boolean) => {
    state.current.playing = next
    setPlayingState(next)
  }, [])

  useEffect(() => {
    let request = 0
    let before = performance.now()
    const tick = (now: number) => {
      // 다른 탭에 있다가 돌아와도 한 번에 멀리 건너뛰지 않게 한다
      const passed = Math.min(0.1, (now - before) / 1000)
      before = now
      if (state.current.playing) {
        time.current = Math.min(duration, time.current + passed * state.current.rate)
        if (time.current >= duration) setPlaying(false)
      }
      request = requestAnimationFrame(tick)
    }
    request = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(request)
  }, [duration, setPlaying])

  const getTime = useCallback(() => time.current, [])
  const seek = useCallback(
    (next: number) => {
      time.current = Math.min(duration, Math.max(0, next))
    },
    [duration],
  )
  const toggle = useCallback(() => {
    if (!state.current.playing && time.current >= duration) time.current = 0
    setPlaying(!state.current.playing)
  }, [duration, setPlaying])
  const setRate = useCallback((next: number) => {
    state.current.rate = next
    setRateState(next)
  }, [])

  return { getTime, seek, toggle, setRate, playing, rate }
}
