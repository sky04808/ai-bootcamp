import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { CopyLink } from './CopyLink.tsx'
import { ErrorBoundary } from './ErrorBoundary.tsx'
import { eventText, show, sourceText } from './format.ts'
import { createTimeline } from './timeline.ts'
import type { Scene } from './types.ts'
import { usePlayback } from './usePlayback.ts'

// 3D 부품은 커서 따로 받는다. 그동안 목록과 영상은 먼저 볼 수 있다
const Scene3D = lazy(() => import('./Scene3D.tsx').then((module) => ({ default: module.Scene3D })))

const RATES = [0.25, 0.5, 1]
const CLOSE_THW = 1 // 이보다 짧으면 짧은 차간(근접)으로 본다(초)
const HARD_BRAKE = -3 // 이보다 세면 급감속으로 본다(m/s²)

type NumberProps = { name: string; value: string; unit: string; help: string; danger?: boolean }

function NumberBox({ name, value, unit, help, danger = false }: NumberProps) {
  return (
    <div className={danger ? 'number danger' : 'number'}>
      <dt>{name}</dt>
      <dd>
        <strong>{value}</strong>
        {value !== '—' && <span className="unit">{unit}</span>}
        <small>{help}</small>
      </dd>
    </div>
  )
}

export function Player({ scene }: { scene: Scene }) {
  const timeline = useMemo(() => createTimeline(scene), [scene])
  const { videoProps, getTime, playing, rate, failed, loading, seek, toggle, setRate } =
    usePlayback(scene.duration)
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

  const moveTo = (next: number) => {
    seek(next)
    // 바로 반영하지 않으면 막대가 옛 위치로 되돌아가 그 값으로 다시 이동한다
    setTime(next)
  }

  const now = timeline.at(time)
  const base = `${import.meta.env.BASE_URL}scenes/${scene.id}`
  return (
    <section className="player">
      <div className="player-head">
        <div>
          <h2>{scene.title}</h2>
          <p className="event">{eventText(scene)}</p>
          <p className="source">{sourceText(scene, scene.eventTime)}</p>
          {scene.note && <p className="source">{scene.note}</p>}
        </div>
        <CopyLink sceneId={scene.id} />
      </div>

      <div className="screens">
        <div className="screen">
          {failed ? (
            <div className="screen-message" role="status">
              <p>영상을 불러오지 못했습니다.</p>
              <p>나머지는 그대로 재생됩니다.</p>
            </div>
          ) : (
            <video {...videoProps} src={`${base}/video.mp4`} autoPlay muted playsInline preload="auto" />
          )}
          {!failed && loading && (
            <div className="loading" role="status">영상 불러오는 중</div>
          )}
          <span className="screen-name">블랙박스</span>
        </div>
        <div className="screen">
          <ErrorBoundary
            fallback={
              <div className="screen-message" role="status">
                <p>3D를 표시하지 못했습니다.</p>
                <p>나머지는 그대로 재생됩니다. 새로고침하면 다시 시도합니다.</p>
              </div>
            }
          >
            <Suspense fallback={<div className="loading" role="status">3D 불러오는 중</div>}>
              <Scene3D timeline={timeline} focusId={scene.focusId} getTime={getTime} />
            </Suspense>
          </ErrorBoundary>
          <span className="screen-name">3D</span>
        </div>
      </div>

      <div className="controls">
        <button type="button" className="play" onClick={toggle}>
          {playing ? '일시정지' : '재생'}
        </button>
        <button type="button" onClick={() => moveTo(Math.max(0, time - 1))}>1초 뒤로</button>
        <div className="timebar">
          <input
            type="range"
            aria-label="재생 위치"
            aria-valuetext={`${time.toFixed(1)}초`}
            min={0}
            max={scene.duration}
            step={0.05}
            value={time}
            onChange={(event) => moveTo(Number(event.target.value))}
          />
          <button
            type="button"
            className="event-dot"
            style={{ '--at': scene.eventTime / scene.duration } as React.CSSProperties}
            onClick={() => moveTo(scene.eventTime)}
          >
            위험 신호
          </button>
        </div>
        <span className="clock">{time.toFixed(1)} / {scene.duration}초</span>
        <div className="group" role="group" aria-label="재생 속도">
          {RATES.map((value) => (
            <button type="button" key={value} aria-pressed={rate === value} onClick={() => setRate(value)}>
              {value}x
            </button>
          ))}
        </div>
      </div>

      <dl className="numbers">
        <NumberBox name="속도" value={show(now.speed * 3.6, 0)} unit="km/h" help="내 차의 속도" />
        <NumberBox name="앞차 거리" value={show(now.gap, 1)} unit="m" help="레이더로 잰 앞차 뒷면까지의 거리" />
        <NumberBox
          name="차간 시간"
          value={show(now.thw, 2)}
          unit="초"
          help="앞차가 지나간 자리에 내 차가 도착하는 데 걸리는 시간. 멀어 보여도 빠르게 달리면 짧아진다"
          danger={now.thw !== null && now.thw < CLOSE_THW}
        />
        <NumberBox
          name="감속도"
          value={show(now.accel, 1)}
          unit="m/s²"
          help="속도가 변하는 정도. 음수가 클수록 세게 줄어든다"
          danger={now.accel <= HARD_BRAKE}
        />
      </dl>
    </section>
  )
}
