import { useLayoutEffect, useRef, useState } from 'react'
import { Vector3 } from 'three'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { HOTSPOTS } from './hotspots.js'
import { getScrollPosition } from './scroll.js'

const HIT_RADIUS = 0.15 // 마우스를 알아채는 범위. 점보다 넉넉해야 올리기 쉽다
const GAP = 26 // 점과 설명 상자 사이의 간격(px)
const EDGE = 12 // 설명 상자와 화면 끝 사이의 최소 간격(px)

const worldPosition = new Vector3()
const worldFacing = new Vector3()

// 설명 상자를 점의 오른쪽에 두고, 자리가 없으면 왼쪽, 그것도 안 되면 아래에 둔다.
function placeTip(dot, tip) {
  const { left: x } = dot.getBoundingClientRect()
  const width = tip.offsetWidth
  const screen = document.documentElement.clientWidth
  let left = GAP
  let top = -tip.offsetHeight / 2

  if (x + GAP + width + EDGE > screen) {
    left = -GAP - width
    if (x + left < EDGE) {
      left = Math.min(Math.max(x - width / 2, EDGE), screen - width - EDGE) - x
      top = GAP
    }
  }
  tip.style.left = `${left}px`
  tip.style.top = `${top}px`
}

function Hotspot({ spot, isOpen, onOpen, onClose, isSettled }) {
  const hitRef = useRef()
  const dotRef = useRef()
  const tipRef = useRef()
  const isVisible = useRef(false)

  useLayoutEffect(() => {
    if (isOpen && dotRef.current) placeTip(dotRef.current, tipRef.current)
  }, [isOpen])

  // 제품 반대편에 있거나 섹션을 이동하는 중이면 숨긴다.
  useFrame(({ camera }) => {
    if (!dotRef.current) return
    hitRef.current.getWorldPosition(worldPosition)
    worldFacing.fromArray(spot.facing).transformDirection(hitRef.current.matrixWorld)
    const toCamera = camera.position.clone().sub(worldPosition).normalize()
    const visible = isSettled.current && worldFacing.dot(toCamera) > 0.2
    if (visible === isVisible.current) return

    isVisible.current = visible
    // className은 React가 다시 쓰면서 지우므로, 따로 data 속성에 표시한다.
    dotRef.current.dataset.visible = visible
    if (!visible) onClose(spot.id)
  })

  return (
    <group position={spot.position}>
      {/* 레이캐스팅용 투명 공: 마우스에서 쏜 광선이 닿으면 설명을 연다. */}
      <mesh
        ref={hitRef}
        visible={false}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse' && isVisible.current) onOpen(spot.id)
        }}
        onPointerOut={(event) => {
          if (event.pointerType === 'mouse') onClose(spot.id)
        }}
        onPointerUp={(event) => {
          // 터치에는 hover가 없으므로 한 번 누르면 열리고, 다시 누르면 닫힌다.
          if (event.pointerType === 'mouse' || !isVisible.current) return
          if (isOpen) onClose(spot.id)
          else onOpen(spot.id)
        }}
      >
        <sphereGeometry args={[HIT_RADIUS, 12, 12]} />
      </mesh>

      {/* HTML 오버레이: 3D 위치를 따라다니는 진짜 HTML. 글자가 또렷하고 CSS를 쓸 수 있다. */}
      {/* zIndexRange: 열린 설명을 다른 점보다 앞에 둔다.
          eps -1: 점이 멈춰 있을 때도 앞뒤 순서를 매번 갱신하게 한다. */}
      <Html zIndexRange={isOpen ? [20, 20] : [10, 10]} eps={-1}>
        <div ref={dotRef} className={`hotspot ${isOpen ? 'open' : ''}`}>
          {isOpen && (
            <div className="ripples" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          )}
          {/* Tab 키로도 설명을 볼 수 있도록 버튼으로 만든다. */}
          <button
            type="button"
            aria-label={spot.title}
            aria-describedby={`tip-${spot.id}`}
            onFocus={() => onOpen(spot.id)}
            onBlur={() => onClose(spot.id)}
          />
          <div ref={tipRef} id={`tip-${spot.id}`} className="tip" role="tooltip">
            <strong>{spot.title}</strong>
            <span>{spot.body}</span>
          </div>
        </div>
      </Html>
    </group>
  )
}

export default function Hotspots({ isDragging }) {
  const [openId, setOpenId] = useState(null)
  const isSettled = useRef(false) // 섹션에 도착해 멈춰 있는지

  useFrame(() => {
    const position = getScrollPosition()
    isSettled.current = Math.abs(position - Math.round(position)) < 0.03
  })

  // 다른 점의 설명까지 닫지 않도록, 열려 있는 것이 자기 것일 때만 닫는다.
  const close = (id) => setOpenId((current) => (current === id ? null : current))

  return HOTSPOTS.map((spot) => (
    <Hotspot
      key={spot.id}
      spot={spot}
      isOpen={openId === spot.id && !isDragging}
      onOpen={setOpenId}
      onClose={close}
      isSettled={isSettled}
    />
  ))
}
