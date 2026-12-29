import { useEffect, useState } from 'react'
import { Player } from './Player.tsx'
import type { Scenario } from './sim/types.ts'

const FIRST = '8676' // 지금은 한 상황만 보여준다

function App() {
  const [scenarios, setScenarios] = useState<Scenario[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}scenarios.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then(setScenarios)
      .catch(() => setFailed(true))
  }, [])

  const scenario = scenarios?.find((item) => item.id === FIRST)
  return (
    <>
      <header className="top">
        <h1>되감기</h1>
        <p>실제 추돌 위기로 ACC를 시험하는 시뮬레이션 시험장</p>
      </header>
      <main>
        {failed && <p role="alert">상황을 불러오지 못했습니다. 새로고침해 주세요.</p>}
        {!failed && !scenarios && <p role="status">상황 불러오는 중</p>}
        {scenario && <Player scenario={scenario} />}
      </main>
      <footer>
        <p>실제 기록을 단순화한 시뮬레이션입니다. 실제 차량의 안전 성능을 뜻하지 않습니다.</p>
        <p>
          도로와 차 모양은 참고용입니다. 데이터:{' '}
          <a href="https://doi.org/10.15787/VTT1/CEU6RB">100-Car Data</a> (VTTI, CC0 1.0)
        </p>
      </footer>
    </>
  )
}

export default App
