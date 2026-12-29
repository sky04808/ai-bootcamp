import { useEffect, useMemo, useState } from 'react'
import { Scene3D } from './Scene3D.tsx'
import { createTimeline } from './timeline.ts'
import type { Scene } from './types.ts'
import { usePlayback } from './usePlayback.ts'

const RATES = [0.25, 0.5, 1]

// 값이 없으면 0이 아니라 —로 쓴다
function show(value: number | null, digits: number, unit: string) {
  if (value === null) return '—'
  const text = value.toFixed(digits)
  // 아주 작은 음수가 -0.0으로 보이지 않게 한다
  return `${Number(text) === 0 ? text.replace('-', '') : text}${unit}`
}

export function Player({ scene }: { scene: Scene }) {
  const timeline = useMemo(() => createTimeline(scene), [scene])
  const { videoProps, getTime, playing, rate, failed, seek, toggle, setRate } = usePlayback(
    scene.duration,
  )
  const [time, setTime] = useState(0)

  // 숫자와 시간 막대도 3D와 같은 시계를 읽는다
  useEffect(() => {
    let request = 0
    const update = () => {
      setTime(getTime())
      request = requestAnimationFrame(update)
    }
    update()
    return () => cancelAnimationFrame(request)
  }, [getTime])

  const now = timeline.at(time)
  return (
    <section>
      <h2>{scene.title}</h2>
      <div className="screens">
        <div className="screen">
          {failed ? (
            <p>영상을 불러오지 못해 3D와 숫자만 재생합니다.</p>
          ) : (
            <video
              {...videoProps}
              src={`${import.meta.env.BASE_URL}scenes/${scene.id}/video.mp4`}
              autoPlay
              muted
              playsInline
              preload="auto"
            />
          )}
        </div>
        <div className="screen">
          <Scene3D timeline={timeline} focusId={scene.focusId} getTime={getTime} />
        </div>
      </div>
      <dl className="numbers">
        <div><dt>속도</dt><dd>{show(now.speed * 3.6, 0, 'km/h')}</dd></div>
        <div><dt>앞차 거리</dt><dd>{show(now.gap, 1, 'm')}</dd></div>
        <div><dt>차간 시간</dt><dd>{show(now.thw, 2, '초')}</dd></div>
        <div><dt>감속도</dt><dd>{show(now.accel, 1, 'm/s²')}</dd></div>
      </dl>
      <div className="controls">
        <button type="button" onClick={toggle}>{playing ? '일시정지' : '재생'}</button>
        <input
          type="range"
          aria-label="재생 위치"
          min={0}
          max={scene.duration}
          step={0.05}
          value={time}
          onChange={(event) => {
            const next = Number(event.target.value)
            seek(next)
            // 바로 반영하지 않으면 막대가 옛 위치로 되돌아가 그 값으로 다시 이동한다
            setTime(next)
          }}
        />
        <span>{time.toFixed(1)}초</span>
        {RATES.map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={rate === value}
            onClick={() => setRate(value)}
          >
            {value}x
          </button>
        ))}
      </div>
    </section>
  )
}
