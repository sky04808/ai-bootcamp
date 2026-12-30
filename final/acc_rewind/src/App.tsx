import { useEffect, useState } from 'react'
import { Player } from './Player.tsx'
import { DEFAULT_CODE } from './sim/custom.ts'
import { MISSIONS } from './sim/missions.ts'
import type { Scenario } from './sim/types.ts'

// 미션 번호 또는 자유 시험
type Mode = number | 'free'

// 미션을 한 번이라도 열어 봤는지 이 브라우저에 적어 둔다. 처음 온 사람에게만 미션부터 권한다.
// 저장을 막아 둔 브라우저에서는 매번 권하게 될 뿐이다
const OPENED = 'rewind-missions-opened'
function readOpened() {
  try {
    return localStorage.getItem(OPENED) === '1'
  } catch {
    return false
  }
}

function App() {
  const [scenarios, setScenarios] = useState<Scenario[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // 계산식은 상황을 바꿔도 남아 있어야 하므로 여기에 둔다.
  // draft: 편집 칸의 글, applied: 실제로 쓰는 계산식(null이면 기본 ACC)
  const [draft, setDraft] = useState(DEFAULT_CODE)
  const [applied, setApplied] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('free') // 첫 화면은 자유 시험이다. 미션 칸을 누르면 미션으로 들어간다
  const [done, setDone] = useState<number[]>([]) // 달성한 미션
  const [opened, setOpened] = useState(readOpened)

  const mission = MISSIONS.find((item) => item.id === mode) ?? null
  const choose = (next: Mode) => {
    setMode(next)
    // 미션 5는 계산식으로, 미션 1~4는 기본 ACC로 푼다. 자유 시험은 쓰던 대로 둔다
    const target = MISSIONS.find((item) => item.id === next)
    if (!target) return
    setApplied(target.code ? draft : null)
    setOpened(true)
    try {
      localStorage.setItem(OPENED, '1')
    } catch {
      // 저장하지 못해도 미션은 그대로 할 수 있다
    }
  }
  const pass = (id: number) => setDone((old) => (old.includes(id) ? old : [...old, id]))

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}scenarios.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then(setScenarios)
      .catch(() => setFailed(true))
  }, [])

  const scenario = mission
    ? scenarios?.find((item) => item.id === mission.scenarioId)
    : (scenarios?.find((item) => item.id === selectedId) ?? scenarios?.[0])
  return (
    <>
      <header className="top">
        <h1>되감기</h1>
        <p>실제 추돌 위기로 ACC를 시험하는 시뮬레이션 시험장</p>
      </header>
      <main>
        {failed && <p role="alert">상황을 불러오지 못했습니다. 새로고침해 주세요.</p>}
        {!failed && !scenarios && <p role="status">상황 불러오는 중</p>}
        {scenarios && scenario && (
          <>
            {mission && (
              <nav className="tabs" aria-label="미션 고르기">
                {MISSIONS.map((item) => (
                  <button type="button" key={item.id} aria-current={item.id === mode} onClick={() => choose(item.id)}>
                    <span className={done.includes(item.id) ? 'kind on' : 'kind'}>
                      미션 {item.id}
                      {done.includes(item.id) && ' · 달성'}
                    </span>
                    {item.name}
                  </button>
                ))}
                <button type="button" className="switch" onClick={() => choose('free')}>
                  <span className="kind">미션 끝내기</span>
                  자유 시험으로
                </button>
              </nav>
            )}
            {!mission && (
              <nav className="tabs" aria-label="상황 고르기">
                {scenarios.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    aria-current={item.id === scenario.id}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <span className={item.kind === 'crash' ? 'kind crash' : 'kind'}>
                      {item.kind === 'crash' ? '충돌' : '충돌할 뻔함'}
                    </span>
                    {item.title}
                  </button>
                ))}
                {/* 미션 칸. 아직 달성하지 않은 첫 미션으로 들어간다 */}
                <button
                  type="button"
                  className={opened ? 'switch' : 'switch first'}
                  onClick={() => choose(MISSIONS.find((item) => !done.includes(item.id))?.id ?? 1)}
                >
                  <span className="kind on">
                    {opened
                      ? `미션 ${MISSIONS.length}개${done.length > 0 ? ` · ${done.length}개 달성` : ''}`
                      : `처음이라면 여기부터 · 미션 ${MISSIONS.length}개`}
                  </span>
                  미션 해 보기
                </button>
              </nav>
            )}
            {/* 미션이나 상황을 바꾸면 설정과 재생 위치를 처음으로 되돌린다 */}
            <Player
              key={`${mode}-${scenario.id}`}
              scenario={scenario}
              mission={mission}
              onPass={() => mission && pass(mission.id)}
              // 못 풀어도 다음으로 갈 수 있다. 마지막 미션 다음은 자유 시험이다
              onNext={() => mission && choose(mission.id < MISSIONS.length ? mission.id + 1 : 'free')}
              draft={draft}
              applied={applied}
              onDraft={setDraft}
              onApply={setApplied}
            />
          </>
        )}
      </main>
      <footer>
        <p>
          <strong>실제 기록을 단순화한 시뮬레이션입니다. 실제 차량의 안전 성능을 뜻하지 않습니다.</strong>
        </p>
        <p>
          도로와 차, 길가 풍경은 참고용입니다. 데이터:{' '}
          <a href="https://doi.org/10.15787/VTT1/CEU6RB">100-Car Data</a> (VTTI, CC0 1.0)
        </p>
      </footer>
    </>
  )
}

export default App
