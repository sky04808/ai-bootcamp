import { memo, useMemo, useState } from 'react'
import { STEP } from './sim/simulate.ts'
import type { Tracks } from './sim/tracks.ts'

const WIDTH = 1000
const HEIGHT = 120
const DANGER = 5 // 이 거리(m) 아래를 붉게 표시한다
const LEAD_IN = 2 // 확대하면 넘겨받기 몇 초 전부터 보여 준다. 시점을 골랐을 때 다시 재생하는 위치와 같다

type Props = { tracks: Tracks; time: number; refLabel: string; onSeek: (time: number) => void }

// 선은 설정이 바뀔 때만 다시 그린다. from: 그래프의 왼쪽 끝 시각
const Lines = memo(function Lines({ tracks, from }: { tracks: Tracks; from: number }) {
  const span = tracks.duration - from
  const { real, acc, top } = useMemo(() => {
    const realPoints: [number, number][] = []
    const accPoints: [number, number][] = []
    for (let time = from; time <= tracks.duration + 1e-9; time += STEP) {
      const now = tracks.at(time)
      if (time <= tracks.recordEnd + 1e-9) realPoints.push([time, now.real.gap])
      if (time >= tracks.takeoverTime - 1e-9) accPoints.push([time, now.acc.gap])
    }
    const highest = Math.max(...realPoints.map((p) => p[1]), ...accPoints.map((p) => p[1]))
    // 위험 구간(5m)이 그래프를 다 덮지 않도록 세로는 10m부터 잡는다
    return { real: realPoints, acc: accPoints, top: Math.max(10, Math.ceil(highest / 5) * 5) }
  }, [tracks, from])

  const path = (points: [number, number][]) =>
    points
      .map(([t, gap], i) => {
        const x = ((t - from) / span) * WIDTH
        const y = HEIGHT - (gap / top) * HEIGHT
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
      })
      .join(' ')

  const area = (points: [number, number][]) =>
    `${path(points)} L${(((points[points.length - 1][0] - from) / span) * WIDTH).toFixed(1)} ${HEIGHT} L${(((points[0][0] - from) / span) * WIDTH).toFixed(1)} ${HEIGHT} Z`

  return (
    <>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        {/* 5m 아래는 위험한 거리로 표시한다 */}
        <rect x="0" width={WIDTH} y={HEIGHT - (DANGER / top) * HEIGHT} height={(DANGER / top) * HEIGHT} className="danger" />
        <line x1="0" x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} className="grid" />
        {acc.length > 1 && <path d={area(acc)} className="area" />}
        {real.length > 1 && <path d={path(real)} className="line real" />}
        {acc.length > 1 && <path d={path(acc)} className="line acc" />}
      </svg>
      <span className="axis top">{top}m</span>
      <span className="axis middle">{top / 2}m</span>
      <span className="axis bottom">0m</span>
    </>
  )
})

export function Graph({ tracks, time, refLabel, onSeek }: Props) {
  // 늦게 넘겨받으면 두 선이 갈리는 구간이 그래프의 오른쪽 끝에 몰린다. 그래서 넘겨받은 뒤를 확대해 보여 준다.
  // 처음부터 켰을 때는 전체가 갈리는 구간이라 확대할 것이 없다
  const [zoom, setZoom] = useState(true)
  const canZoom = tracks.takeoverTime > 0
  const from = canZoom && zoom ? Math.max(0, tracks.takeoverTime - LEAD_IN) : 0
  const span = tracks.duration - from
  const percent = (value: number) => `${((value - from) / span) * 100}%`
  return (
    <div className="graph">
      <p className="legend">
        앞차와의 거리 <span className="key real" /> 실제 <span className="key acc" /> ACC <span className="key danger" /> 5m 이하
        {canZoom && (
          <span className="group zoom" role="group" aria-label="그래프 범위">
            <button type="button" aria-pressed={zoom} onClick={() => setZoom(true)}>
              넘겨받은 뒤 확대
            </button>
            <button type="button" aria-pressed={!zoom} onClick={() => setZoom(false)}>
              전체
            </button>
          </span>
        )}
      </p>
      <div
        className="plot"
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          onSeek(from + ((event.clientX - box.left) / box.width) * span)
        }}
      >
        <Lines tracks={tracks} from={from} />
        {tracks.takeoverTime > 0 && (
          <span className="mark takeover" style={{ left: percent(tracks.takeoverTime) }}>
            <em>ACC 넘겨받음</em>
          </span>
        )}
        <span className="mark ref" style={{ left: percent(tracks.refTime) }}>
          <em>{refLabel}</em>
        </span>
        {/* 확대한 구간보다 앞을 재생하는 동안에는 왼쪽 끝에 흐리게 둔다 */}
        <span className={time < from ? 'mark now early' : 'mark now'} style={{ left: percent(Math.max(from, time)) }} />
      </div>
    </div>
  )
}
