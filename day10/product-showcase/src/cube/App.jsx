import { Suspense, useCallback, useMemo, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import ColorPicker from './ColorPicker.jsx'
import Cursor from './Cursor.jsx'
import Gallery from './Gallery.jsx'
import Header from './Header.jsx'
import Hotspots from './Hotspots.jsx'
import LoadingStatus from './LoadingStatus.jsx'
import ModelErrorBoundary from './ModelErrorBoundary.jsx'
import ScrollScene from './ScrollScene.jsx'
import StudioLights from './StudioLights.jsx'
import Sunglasses from './Sunglasses.jsx'
import WallText from './WallText.jsx'
import { COLORS } from './colors.js'
import { FOV } from './room.js'
import { getSections } from './sections.js'
import useSectionScroll from './useSectionScroll.js'

// 화면 전체에 고정되는 3D 배경
function Background({ sections, color }) {
  const [progress, setProgress] = useState(0) // 0 ~ 1
  const [status, setStatus] = useState('loading') // loading, ready, error
  const [isDragging, setIsDragging] = useState(false)
  const handleReady = useCallback(() => setStatus('ready'), [])
  const handleError = useCallback(() => setStatus('error'), [])

  return (
    <div className="background">
      {/* 카메라 위치는 ScrollScene이 스크롤에 맞춰 정한다. */}
      <Canvas camera={{ fov: FOV }}>
        <color attach="background" args={['#ffffff']} />
        <StudioLights />
        {/* 모델을 받는 중이거나 받지 못했어도 전시장은 걸어 다닐 수 있게, 제품만 따로 감싼다. */}
        <ScrollScene
          gallery={
            <>
              <Gallery />
              <WallText sections={sections} />
            </>
          }
          isDragging={isDragging}
          onDraggingChange={setIsDragging}
        >
          <ModelErrorBoundary onError={handleError}>
            <Suspense fallback={null}>
              <Sunglasses color={color} onProgress={setProgress} onReady={handleReady} />
              <Hotspots isDragging={isDragging} />
            </Suspense>
          </ModelErrorBoundary>
        </ScrollScene>
      </Canvas>
      <LoadingStatus status={status} progress={progress} />
    </div>
  )
}

export default function App() {
  const moveTo = useSectionScroll()
  const [color, setColor] = useState(COLORS[0])
  const sections = useMemo(() => getSections(color), [color])

  return (
    <>
      <Background sections={sections} color={color} />
      <Header onMove={moveTo} />
      {/* 눈에 보이는 글자는 3D 벽에 있다(WallText.jsx). 여기의 글은 화면 읽기 프로그램과 검색을 위한 것이고,
          섹션의 높이가 스크롤할 거리를 만든다. */}
      <main>
        {sections.map((section, index) => {
          // 제품 이름만 가장 큰 제목(h1)으로 쓴다.
          const Title = index === 0 ? 'h1' : 'h2'
          return (
            <section key={section.id} id={section.id}>
              <div className="copy">
                <Title>{section.title}</Title>
                <p>{section.body}</p>
              </div>
            </section>
          )
        })}
      </main>
      <ColorPicker color={color} onChange={setColor} />
      {/* CC BY 4.0 모델은 제작자, 출처, 라이선스, 수정 여부를 적어야 한다. */}
      <footer>
        학습용으로 만든 페이지이며 실제 판매 페이지가 아닙니다. 3D 모델:{' '}
        <a href="https://sketchfab.com/3d-models/balenciaga-sunglasses-cda3e70d71c54d12898c81531550be4c">
          Balenciaga Sunglasses
        </a>
        , 제작 <a href="https://sketchfab.com/bojansolar">redizajnd</a>,{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> (용량을 줄이고
        색상을 바꿔 사용)
      </footer>
      <Cursor />
    </>
  )
}
