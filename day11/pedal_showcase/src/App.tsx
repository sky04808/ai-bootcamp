import { useCallback, useEffect, useRef, useState } from 'react'
import { Player } from './Player.tsx'
import { SceneList } from './SceneList.tsx'
import type { Scene, SceneIndex } from './types.ts'

const SCENES = `${import.meta.env.BASE_URL}scenes`

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

const readSceneId = () => new URLSearchParams(window.location.search).get('scene')

// 휴대폰에서는 목록이 재생 화면 아래에 있다. index.css의 휴대폰 기준과 같은 값을 쓴다
const STACKED = '(max-width: 860px)'

function SceneLoader({ id }: { id: string }) {
  const [scene, setScene] = useState<Scene | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let ignore = false
    getJson<Scene>(`${SCENES}/${id}/scene.json`)
      .then((loaded) => !ignore && setScene(loaded))
      .catch(() => !ignore && setFailed(true))
    return () => {
      ignore = true
    }
  }, [id])

  if (failed) return <p className="message" role="alert">장면을 불러오지 못했습니다. 새로고침하거나 다른 장면을 골라 주세요.</p>
  if (!scene) return <p className="message" role="status">장면 불러오는 중</p>
  return <Player scene={scene} />
}

function App() {
  const [index, setIndex] = useState<SceneIndex | null>(null)
  const [failed, setFailed] = useState(false)
  const [sceneId, setSceneId] = useState<string | null>(null)
  const [badLink, setBadLink] = useState(false)
  const mainRef = useRef<HTMLElement>(null)

  // 주소에 적힌 장면을 연다. 없는 장면이면 안내하고 첫 장면을 연다
  const openFromAddress = useCallback((scenes: SceneIndex['scenes']) => {
    const id = readSceneId()
    const known = scenes.some((scene) => scene.id === id)
    if (id !== null && !known) {
      window.history.replaceState(null, '', `?scene=${scenes[0].id}`)
    }
    setBadLink(id !== null && !known)
    setSceneId(known ? id : scenes[0].id)
  }, [])

  useEffect(() => {
    getJson<SceneIndex>(`${SCENES}/index.json`)
      .then((loaded) => {
        setIndex(loaded)
        openFromAddress(loaded.scenes)
      })
      .catch(() => setFailed(true))
  }, [openFromAddress])

  // 뒤로 가기, 앞으로 가기
  useEffect(() => {
    if (!index) return
    const onPopState = () => openFromAddress(index.scenes)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [index, openFromAddress])

  const select = (id: string) => {
    setBadLink(false)
    if (window.matchMedia(STACKED).matches) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      // 안내 문구가 사라진 뒤의 위치로 가도록 화면을 다시 그린 다음에 움직인다
      requestAnimationFrame(() => mainRef.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }))
    }
    if (id === sceneId) return
    window.history.pushState(null, '', `?scene=${id}`)
    setSceneId(id)
  }

  return (
    <>
      <header className="top">
        <h1>되감기</h1>
        <p>주행 기록에서 위험 신호를 찾아 블랙박스와 3D로 보여줍니다</p>
        {index && (
          <p className="summary">
            분석한 주행 <strong>{index.summary.minutes}분</strong> · 찾은 순간{' '}
            <strong>{index.summary.events}건</strong> · 대표 장면 <strong>{index.scenes.length}개</strong>
          </p>
        )}
      </header>

      {badLink && (
        <p className="notice" role="alert">링크의 장면을 찾을 수 없어 첫 장면을 열었습니다.</p>
      )}
      {failed && (
        <p className="message" role="alert">장면 목록을 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.</p>
      )}
      {!failed && !index && <p className="message" role="status">장면 목록 불러오는 중</p>}

      {index && sceneId && (
        <main ref={mainRef}>
          <SceneList scenes={index.scenes} selectedId={sceneId} onSelect={select} />
          <SceneLoader key={sceneId} id={sceneId} />
        </main>
      )}

      <footer>
        <p>
          데이터: <a href="https://github.com/commaai/comma2k19">comma2k19</a> (comma.ai,{' '}
          <a href={`${import.meta.env.BASE_URL}licenses/comma2k19.txt`}>MIT 라이선스</a>). 일반 차량의
          미국 출퇴근 공개 기록이며, 레이더가 앞쪽만 보므로 옆과 뒤의 차는 나오지 않습니다.
        </p>
        <details>
          <summary>위험 신호를 찾는 기준</summary>
          <p>법이나 표준이 아니라 이 프로젝트에서 정한 값입니다. 사고가 아니라 사고로 이어질 수 있는 상황을 찾습니다. 속도 30km/h 이상(급감속은 10km/h 이상), 조향각 10도 이내에서만 찾습니다.</p>
          <ul>
            <li>급감속: 감속도 -3.0m/s² 이하가 0.3초 이상</li>
            <li>짧은 차간: 차간 시간 1.0초 미만이 1초 이상. 거리가 아니라 시간으로 찾으므로 영상에서는 멀어 보일 수 있습니다</li>
            <li>끼어들기: 옆 거리 2.0m 이상이던 차가 3초 안에 1.2m 이내로 들어와 앞차가 되고, 거리가 40m 이하</li>
          </ul>
          <p>
            Schafer, H., Santana, E., Haden, A., Biasini, R. (2018). A Commute in Data: The comma2k19
            Dataset. arXiv:1812.05752
          </p>
        </details>
      </footer>
    </>
  )
}

export default App
