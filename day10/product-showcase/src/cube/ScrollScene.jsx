import { useRef } from 'react'
import { MathUtils } from 'three'
import { useFrame } from '@react-three/fiber'
import { ContactShadows } from '@react-three/drei'
import DragRotate from './DragRotate.jsx'
import { EYE_Y, FLOOR_Y, getLayout } from './room.js'
import { getScrollPosition, getView } from './scroll.js'

const FOLLOW_SPEED = 7 // 목표를 따라가는 빠르기. 클수록 즉각적이고, 작을수록 느긋하다
const LOOK_AHEAD = 1.8 // 걷는 동안 진행 방향을 바라보는 정도
const PARALLAX = 0.22 // 마우스를 따라 카메라가 살짝 움직이는 정도

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const hasMouse = window.matchMedia('(hover: hover) and (pointer: fine)')

// 스크롤에 따라 전시장(gallery)을 옆으로 걷고, 제품(children)이 함께 움직이며 돈다.
// 카메라와 제품은 제자리에 두고 전시장을 반대쪽으로 밀어서, 옆으로 걷는 것처럼 보이게 한다.
export default function ScrollScene({ gallery, isDragging, onDraggingChange, children }) {
  const galleryRef = useRef()
  const placeRef = useRef() // 제품의 위치
  const turnRef = useRef() // 방향
  const current = useRef(null) // 지금 화면에 보이는 구도

  useFrame(({ camera, pointer, size }, delta) => {
    // '동작 줄이기'를 켠 사람에게는 중간 움직임 없이 섹션별 구도만 보여준다.
    const calm = reducedMotion.matches
    const position = getScrollPosition()
    const goal = getView(calm ? Math.round(position) : position)
    const canSway = hasMouse.matches && !calm
    goal.swayX = canSway ? pointer.x * PARALLAX : 0
    goal.swayY = canSway ? pointer.y * PARALLAX * 0.5 : 0

    if (!current.current || calm) {
      current.current = goal
    } else {
      // 다른 탭에 다녀온 직후처럼 시간이 많이 흘렀어도 튀지 않게 제한한다.
      const seconds = Math.min(delta, 0.1)
      for (const key of Object.keys(goal)) {
        current.current[key] = MathUtils.damp(current.current[key], goal[key], FOLLOW_SPEED, seconds)
      }
    }
    const view = current.current
    const { isWide, distance } = getLayout(size)

    // 1. 전시장: 걸어간 거리만큼 왼쪽으로 민다.
    galleryRef.current.position.x = -view.walk

    // 2. 제품: 좁은 화면에서는 글이 위에 있으므로 항상 가운데에 둔다.
    placeRef.current.position.set(isWide ? view.x : 0, view.y, view.z)
    turnRef.current.rotation.set(
      MathUtils.degToRad(view.tilt),
      MathUtils.degToRad(-view.angle),
      MathUtils.degToRad(view.roll),
      'XZY', // 먼저 옆으로 돌린 다음 기울인다
    )

    // 3. 카메라: 벽을 바라보다가, 걷는 동안에는 진행 방향으로 살짝 고개를 돌린다.
    camera.position.set(view.swayX, EYE_Y + view.swayY, distance)
    camera.lookAt(view.look * LOOK_AHEAD, EYE_Y, 0)
    camera.updateMatrixWorld()
    // -1: 드래그와 핫스팟보다 먼저 계산해서, 점이 제품보다 한 박자 늦게 따라오지 않게 한다.
  }, -1)

  return (
    <>
      <group ref={galleryRef}>{gallery}</group>
      <group ref={placeRef}>
        <DragRotate isDragging={isDragging} onDraggingChange={onDraggingChange}>
          <group ref={turnRef}>{children}</group>
        </DragRotate>
      </group>
      {/* 바닥 그림자: 제품이 기울거나 떠오르면 그림자도 함께 변한다. */}
      <ContactShadows
        position={[0, FLOOR_Y + 0.01, 0]}
        scale={11}
        far={2.2}
        blur={2.2}
        opacity={0.55}
        resolution={512}
      />
    </>
  )
}
