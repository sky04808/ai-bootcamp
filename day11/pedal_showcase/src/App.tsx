import { useEffect, useState } from 'react'
import { Player } from './Player.tsx'
import type { Scene } from './types.ts'

const DEFAULT_SCENE = 'cutin-06'

// 주소의 ?scene=cutin-01에서 장면 이름을 읽는다. 목록과 안내 문구는 6단계에서 만든다
function readSceneId() {
  const id = new URLSearchParams(window.location.search).get('scene')
  return id && /^[a-z]+-\d+$/.test(id) ? id : DEFAULT_SCENE
}

function App() {
  const [scene, setScene] = useState<Scene | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}scenes/${readSceneId()}/scene.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then(setScene)
      .catch(() => setError(true))
  }, [])

  return (
    <main>
      <h1>되감기</h1>
      {error && <p>장면을 불러오지 못했습니다.</p>}
      {!error && !scene && <p>불러오는 중…</p>}
      {scene && <Player key={scene.id} scene={scene} />}
    </main>
  )
}

export default App
