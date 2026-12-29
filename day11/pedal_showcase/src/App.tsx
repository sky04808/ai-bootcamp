import { useEffect, useState } from 'react'
import { Player } from './Player.tsx'
import { DEFAULT_CODE } from './sim/custom.ts'
import type { Scenario } from './sim/types.ts'

function App() {
  const [scenarios, setScenarios] = useState<Scenario[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // 계산식은 상황을 바꿔도 남아 있어야 하므로 여기에 둔다.
  // draft: 편집 칸의 글, applied: 실제로 쓰는 계산식(null이면 기본 ACC)
  const [draft, setDraft] = useState(DEFAULT_CODE)
  const [applied, setApplied] = useState<string | null>(null)

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}scenarios.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then(setScenarios)
      .catch(() => setFailed(true))
  }, [])

  const scenario = scenarios?.find((item) => item.id === selectedId) ?? scenarios?.[0]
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
            </nav>
            {/* 상황을 바꾸면 설정과 재생 위치를 처음으로 되돌린다 */}
            <Player
              key={scenario.id}
              scenario={scenario}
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
