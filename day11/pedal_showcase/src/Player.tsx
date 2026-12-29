import { useEffect, useMemo, useState } from 'react'
import { Scene3D } from './scene/Scene3D.tsx'
import { VIEWS, type View } from './scene/views.ts'
import { basicAcc, DEFAULT_TARGET_GAP } from './sim/acc.ts'
import { simulate } from './sim/simulate.ts'
import { buildTracks } from './sim/tracks.ts'
import type { Scenario } from './sim/types.ts'
import { useClock } from './useClock.ts'

const RATES = [0.5, 1]
const kmh = (speed: number) => (speed * 3.6).toFixed(0)

export function Player({ scenario }: { scenario: Scenario }) {
  const result = useMemo(
    () => simulate(scenario, { targetGap: DEFAULT_TARGET_GAP, takeover: null, controller: basicAcc }),
    [scenario],
  )
  const tracks = useMemo(() => buildTracks(scenario, result), [scenario, result])
  const { getTime, seek, toggle, setRate, playing, rate } = useClock(tracks.duration)
  const [view, setView] = useState<View>('side')
  const [time, setTime] = useState(0)

  // 숫자와 시간 막대도 3D와 같은 시계를 읽는다
  useEffect(() => {
    let request = 0
    const update = () => {
      setTime(getTime())
      request = requestAnimationFrame(update)
    }
    request = requestAnimationFrame(update)
    return () => cancelAnimationFrame(request)
  }, [getTime])

  const now = tracks.at(time)
  const crashed = scenario.kind === 'crash' && now.real.ended
  return (
    <section className="player">
      <div className="head">
        <h2>{scenario.title}</h2>
        <p>{scenario.story}</p>
      </div>

      <div className="views" role="group" aria-label="3D 시점">
        {(Object.keys(VIEWS) as View[]).map((key) => (
          <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}>
            {VIEWS[key]}
          </button>
        ))}
      </div>

      <div className="screens">
        <div className="screen">
          <h3>실제 운전 (기록)</h3>
          <div className="canvas">
            <Scene3D tracks={tracks} side="real" view={view} getTime={getTime} />
          </div>
          <p className="numbers">
            거리 <strong>{now.real.gap.toFixed(1)}m</strong> · 속도 <strong>{kmh(now.real.speed)}km/h</strong>
            {scenario.speedEstimated && <span className="muted"> 추정</span>}
            {crashed && <span className="crash"> 충돌, {kmh(now.real.speed)}km/h</span>}
            {!crashed && now.real.ended && <span className="muted"> 기록 끝</span>}
          </p>
        </div>
        <div className="screen">
          <h3>ACC 운전 (시뮬레이션)</h3>
          <div className="canvas">
            <Scene3D tracks={tracks} side="acc" view={view} getTime={getTime} />
          </div>
          <p className="numbers">
            거리 <strong>{now.acc.gap.toFixed(1)}m</strong> · 속도 <strong>{kmh(now.acc.speed)}km/h</strong>
            {now.acc.collided && <span className="crash"> 충돌, {kmh(now.acc.speed)}km/h</span>}
            {!now.acc.active && <span className="muted"> 아직 넘겨받기 전</span>}
          </p>
        </div>
      </div>

      <div className="controls">
        <button type="button" className="play" onClick={toggle}>
          {playing ? '일시정지' : '재생'}
        </button>
        <input
          type="range"
          aria-label="재생 위치"
          aria-valuetext={`${time.toFixed(1)}초`}
          min={0}
          max={tracks.duration}
          step={0.05}
          value={time}
          onChange={(event) => {
            seek(Number(event.target.value))
            setTime(Number(event.target.value))
          }}
        />
        <span className="clock">
          {time.toFixed(1)} / {tracks.duration.toFixed(1)}초
        </span>
        <div role="group" aria-label="재생 속도">
          {RATES.map((value) => (
            <button type="button" key={value} aria-pressed={rate === value} onClick={() => setRate(value)}>
              {value}x
            </button>
          ))}
        </div>
      </div>

      <p className="result">
        결과: {result.collided ? `충돌 ${kmh(result.collisionSpeed ?? 0)}km/h` : '충돌 피함'} · 최소 거리{' '}
        {result.minGap.toFixed(1)}m · 최대 감속 {result.maxDecel.toFixed(1)}m/s² (목표 간격{' '}
        {DEFAULT_TARGET_GAP}초, 처음부터 ACC)
      </p>
    </section>
  )
}
