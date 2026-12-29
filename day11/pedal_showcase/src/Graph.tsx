import { memo, useMemo } from 'react'
import { STEP } from './sim/simulate.ts'
import type { Tracks } from './sim/tracks.ts'

const WIDTH = 1000
const HEIGHT = 120
const DANGER = 5 // 이 거리(m) 아래를 붉게 표시한다

type Props = { tracks: Tracks; time: number; refLabel: string; onSeek: (time: number) => void }

// 선은 설정이 바뀔 때만 다시 그린다
const Lines = memo(function Lines({ tracks }: { tracks: Tracks }) {
  const { real, acc, top } = useMemo(() => {
    const realPoints: [number, number][] = []
    const accPoints: [number, number][] = []
    for (let time = 0; time <= tracks.duration + 1e-9; time += STEP) {
      const now = tracks.at(time)
      if (time <= tracks.recordEnd + 1e-9) realPoints.push([time, now.real.gap])
      if (time >= tracks.takeoverTime - 1e-9) accPoints.push([time, now.acc.gap])
    }
    const highest = Math.max(...realPoints.map((p) => p[1]), ...accPoints.map((p) => p[1]))
    return { real: realPoints, acc: accPoints, top: Math.max(5, Math.ceil(highest / 5) * 5) }
  }, [tracks])

  const path = (points: [number, number][]) =>
    points
      .map(([t, gap], i) => {
        const x = (t / tracks.duration) * WIDTH
        const y = HEIGHT - (gap / top) * HEIGHT
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
      })
      .join(' ')

  const area = (points: [number, number][]) =>
    `${path(points)} L${((points[points.length - 1][0] / tracks.duration) * WIDTH).toFixed(1)} ${HEIGHT} L${((points[0][0] / tracks.duration) * WIDTH).toFixed(1)} ${HEIGHT} Z`

  return (
    <>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        {/* 5m 아래는 위험한 거리로 표시한다 */}
        <rect x="0" width={WIDTH} y={HEIGHT - (DANGER / top) * HEIGHT} height={(DANGER / top) * HEIGHT} className="danger" />
        <line x1="0" x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} className="grid" />
        <path d={area(acc)} className="area" />
        <path d={path(real)} className="line real" />
        <path d={path(acc)} className="line acc" />
      </svg>
      <span className="axis top">{top}m</span>
      <span className="axis middle">{top / 2}m</span>
      <span className="axis bottom">0m</span>
    </>
  )
})

export function Graph({ tracks, time, refLabel, onSeek }: Props) {
  const percent = (value: number) => `${(value / tracks.duration) * 100}%`
  return (
    <div className="graph">
      <p className="legend">
        앞차와의 거리 <span className="key real" /> 실제 <span className="key acc" /> ACC <span className="key danger" /> 5m 이하
      </p>
      <div
        className="plot"
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          onSeek(((event.clientX - box.left) / box.width) * tracks.duration)
        }}
      >
        <Lines tracks={tracks} />
        {tracks.takeoverTime > 0 && (
          <span className="mark takeover" style={{ left: percent(tracks.takeoverTime) }}>
            <em>ACC 넘겨받음</em>
          </span>
        )}
        <span className="mark ref" style={{ left: percent(tracks.refTime) }}>
          <em>{refLabel}</em>
        </span>
        <span className="mark now" style={{ left: percent(time) }} />
      </div>
    </div>
  )
}
