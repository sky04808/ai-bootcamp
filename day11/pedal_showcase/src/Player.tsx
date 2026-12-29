import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { ErrorBoundary } from './ErrorBoundary.tsx'
import { Graph } from './Graph.tsx'
import { VIEWS, type View } from './scene/views.ts'
import { basicAcc, DEFAULT_TARGET_GAP } from './sim/acc.ts'
import { accOutcome, crashText, kmh, realOutcome, takeoverName } from './sim/outcome.ts'
import { canTakeOver, simulate, STEP, takeoverIndex, TAKEOVERS, type Takeover } from './sim/simulate.ts'
import { buildTracks } from './sim/tracks.ts'
import type { Scenario } from './sim/types.ts'
import { useClock } from './useClock.ts'

// 3D 부품은 커서 따로 받는다
const Scene3D = lazy(() => import('./scene/Scene3D.tsx').then((module) => ({ default: module.Scene3D })))

const RATES = [0.5, 1]
const LEAD_IN = 2 // 넘겨받는 시점을 고르면 그 몇 초 전부터 다시 보여준다

function Dial({ label, value, unit, note = '' }: { label: string; value: string | number; unit: string; note?: string }) {
  return (
    <span className="dial">
      <span>{label}</span>
      <strong>{value}</strong>
      {unit}
      {note && <em>{note}</em>}
    </span>
  )
}

function Screen({ children, hud }: { children: React.ReactNode; hud: React.ReactNode }) {
  return (
    <div className="canvas">
      {hud}
      <ErrorBoundary fallback={<p className="canvas-message">3D를 표시하지 못했습니다. 숫자와 그래프는 그대로 볼 수 있습니다.</p>}>
        <Suspense fallback={<p className="canvas-message">3D 불러오는 중</p>}>{children}</Suspense>
      </ErrorBoundary>
    </div>
  )
}

export function Player({ scenario }: { scenario: Scenario }) {
  const [targetGap, setTargetGap] = useState(DEFAULT_TARGET_GAP)
  const [takeover, setTakeover] = useState<Takeover>(null)
  const [view, setView] = useState<View>('side')
  const [time, setTime] = useState(0)

  const result = useMemo(
    () => simulate(scenario, { targetGap, takeover, controller: basicAcc }),
    [scenario, targetGap, takeover],
  )
  const tracks = useMemo(() => buildTracks(scenario, result), [scenario, result])
  const { getTime, seek, play, toggle, setRate, playing, rate } = useClock(tracks.duration)

  // 숫자와 그래프도 3D와 같은 시계를 읽는다
  useEffect(() => {
    let request = 0
    const update = () => {
      setTime(getTime())
      request = requestAnimationFrame(update)
    }
    request = requestAnimationFrame(update)
    return () => cancelAnimationFrame(request)
  }, [getTime])

  const moveTo = (next: number) => {
    seek(next)
    setTime(Math.min(tracks.duration, Math.max(0, next)))
  }

  // 넘겨받는 시점을 고르면 그 조금 앞에서부터 다시 재생한다
  const chooseTakeover = (next: Takeover) => {
    setTakeover(next)
    moveTo(Math.max(0, takeoverIndex(scenario, next) * STEP - LEAD_IN))
    play()
  }

  const now = tracks.at(time)
  const crashed = scenario.kind === 'crash' && now.real.ended
  const limit = scenario.latestTakeover
  return (
    <section className="player">
      <div className="head">
        <div>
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
      </div>

      <div className="screens">
        <div className="screen">
          <div className="screen-head">
            <h3>
              실제 운전 <small>기록</small>
            </h3>
            <span className={scenario.kind === 'crash' ? 'verdict crash' : 'verdict'}>{realOutcome(scenario)}</span>
          </div>
          <Screen
            hud={
              <p className="numbers">
                <Dial label="속도" value={kmh(now.real.speed)} unit="km/h" note={scenario.speedEstimated ? '추정' : ''} />
                <Dial label="거리" value={now.real.gap.toFixed(1)} unit="m" />
                {crashed && <span className="chip crash">{crashText(now.real.speed)}</span>}
                {!crashed && now.real.ended && <span className="chip">기록 끝</span>}
              </p>
            }
          >
            <Scene3D tracks={tracks} side="real" view={view} getTime={getTime} />
          </Screen>
        </div>
        <div className="screen">
          <div className="screen-head">
            <h3>
              ACC 운전 <small>시뮬레이션</small>
            </h3>
            <span className={result.collided ? 'verdict crash' : 'verdict on'}>{accOutcome(result)}</span>
          </div>
          <Screen
            hud={
              <p className="numbers">
                <Dial label="속도" value={kmh(now.acc.speed)} unit="km/h" note={scenario.speedEstimated ? '추정' : ''} />
                <Dial label="거리" value={now.acc.gap.toFixed(1)} unit="m" />
                {now.acc.collided && <span className="chip crash">{crashText(now.acc.speed)}</span>}
                {!now.acc.collided && (
                  <span className={now.acc.active ? 'chip on' : 'chip'}>
                    {now.acc.active ? 'ACC 운전 중' : '넘겨받기 전 (기록대로)'}
                  </span>
                )}
              </p>
            }
          >
            <Scene3D tracks={tracks} side="acc" view={view} getTime={getTime} />
          </Screen>
        </div>
      </div>

      <Graph
        tracks={tracks}
        time={time}
        refLabel={scenario.kind === 'crash' ? '실제 충돌' : '실제로 가장 가까웠던 순간'}
        onSeek={moveTo}
      />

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
          onChange={(event) => moveTo(Number(event.target.value))}
        />
        <span className="clock">
          {time.toFixed(1)} / {tracks.duration.toFixed(1)}초
        </span>
        <div className="group" role="group" aria-label="재생 속도">
          {RATES.map((value) => (
            <button type="button" key={value} aria-pressed={rate === value} onClick={() => setRate(value)}>
              {value}x
            </button>
          ))}
        </div>
      </div>

      <div className="panels">
        <div className="panel">
          <label className="setting">
            <span>목표 간격</span>
            <input
              type="range"
              min={1}
              max={2.5}
              step={0.1}
              value={targetGap}
              aria-valuetext={`${targetGap.toFixed(1)}초`}
              onChange={(event) => setTargetGap(Number(event.target.value))}
            />
            <strong>{targetGap.toFixed(1)}초</strong>
          </label>
          <div className="setting">
            <span id="takeover-name">넘겨받는 시점</span>
            <div className="group" role="group" aria-labelledby="takeover-name">
              {TAKEOVERS.map((value) => (
                <button
                  type="button"
                  key={String(value)}
                  aria-pressed={takeover === value}
                  disabled={!canTakeOver(scenario, value)}
                  onClick={() => chooseTakeover(value)}
                >
                  {takeoverName(value)}
                </button>
              ))}
            </div>
          </div>
          <p className="hint">
            {scenario.kind === 'crash' ? '실제 충돌' : '실제로 가장 가까웠던 순간'}의 몇 초 전에 ACC가 운전을 넘겨받을지
            고릅니다.
            {limit !== null &&
              ` 운전자가 ${limit}초 전부터 세게 브레이크를 밟았으므로, 그보다 늦은 시점은 고를 수 없습니다.`}
            {scenario.note && ` ${scenario.note}`}
          </p>
        </div>
        <div className="panel">
          <dl className="result">
            <div>
              <dt>ACC 결과</dt>
              <dd className={result.collided ? 'crash' : 'on'}>{accOutcome(result)}</dd>
            </div>
            <div>
              <dt>최소 거리</dt>
              <dd>{result.minGap.toFixed(1)}m</dd>
            </div>
            <div>
              <dt>최대 감속</dt>
              <dd>{result.maxDecel.toFixed(1)}m/s²</dd>
            </div>
          </dl>
          <p className="hint">
            실제 운전: {realOutcome(scenario)}. 최소 거리와 최대 감속은 ACC가 넘겨받은 뒤의 값입니다.
          </p>
        </div>
      </div>
    </section>
  )
}
