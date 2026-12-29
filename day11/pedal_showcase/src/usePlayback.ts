import { useCallback, useEffect, useRef, useState } from 'react'

// 재생 시계. 평소에는 영상의 현재 시간을 그대로 쓰고,
// 영상을 열 수 없을 때만 자체 시계를 쓴다. (기획서 13장)
export function usePlayback(duration: number) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const backup = useRef({ time: 0, startedAt: 0, running: false })
  const [playing, setPlaying] = useState(false)
  const [rate, setRateState] = useState(1)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const rateRef = useRef(1)
  const failedRef = useRef(false)
  const startedRef = useRef(false)

  const getTime = useCallback(() => {
    if (!failedRef.current) return videoRef.current?.currentTime ?? 0
    const { time, startedAt, running } = backup.current
    const passed = running ? ((performance.now() - startedAt) / 1000) * rateRef.current : 0
    return Math.min(duration, time + passed)
  }, [duration])

  // 자체 시계를 지금 시각에서 다시 시작하거나 멈춘다
  const setBackup = useCallback((time: number, running: boolean) => {
    backup.current = { time, startedAt: performance.now(), running }
    setPlaying(running)
  }, [])

  const seek = useCallback(
    (time: number) => {
      if (failedRef.current) setBackup(time, backup.current.running)
      else if (videoRef.current) videoRef.current.currentTime = time
    },
    [setBackup],
  )

  const toggle = useCallback(() => {
    if (failedRef.current) {
      const time = getTime()
      setBackup(time >= duration ? 0 : time, !backup.current.running)
      return
    }
    const video = videoRef.current
    if (!video) return
    // 자동 재생이 막히거나 바로 멈추면 play()가 실패한다. 버튼은 영상 상태를 따르므로 무시해도 된다
    if (video.paused) video.play().catch(() => {})
    else video.pause()
  }, [duration, getTime, setBackup])

  const setRate = useCallback(
    (next: number) => {
      if (failedRef.current) setBackup(getTime(), backup.current.running)
      rateRef.current = next
      if (videoRef.current) videoRef.current.playbackRate = next
      setRateState(next)
    },
    [getTime, setBackup],
  )

  const onVideoError = useCallback(() => {
    if (failedRef.current) return
    const video = videoRef.current
    // 사용자가 멈춰 둔 상태면 멈춘 채로 둔다. 아직 시작하지 못했으면 자동 재생을 이어받는다
    const paused = startedRef.current && (video?.paused ?? false)
    failedRef.current = true
    setFailed(true)
    setBackup(video?.currentTime ?? 0, !paused)
  }, [setBackup])

  // 자체 시계는 끝에 닿으면 스스로 멈춰야 한다
  useEffect(() => {
    if (!failed || !playing) return
    const timer = setInterval(() => {
      if (getTime() >= duration) setBackup(duration, false)
    }, 100)
    return () => clearInterval(timer)
  }, [failed, playing, duration, getTime, setBackup])

  const videoProps = {
    ref: videoRef,
    onPlay: () => {
      startedRef.current = true
      setPlaying(true)
    },
    onPause: () => setPlaying(false),
    onCanPlay: () => setLoading(false),
    onWaiting: () => setLoading(true),
    onError: onVideoError,
  }
  return { videoProps, getTime, playing, rate, failed, loading, seek, toggle, setRate }
}
