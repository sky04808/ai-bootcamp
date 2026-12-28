import { useEffect, useRef, useState } from 'react'
import { MathUtils, Quaternion, Vector3 } from 'three'
import { useFrame } from '@react-three/fiber'

const DRAG_SPEED = 0.008 // 1px 드래그할 때 도는 각도(라디안)
const FOLLOW_SPEED = 18 // 드래그하는 동안 마우스를 따라오는 빠르기
const RETURN_SPEED = 9 // 손을 뗐을 때 제자리로 돌아오는 빠르기
const MAX_PITCH = MathUtils.degToRad(80) // 위아래로 뒤집히지 않게 막는 한계
const FULL_TURN = Math.PI * 2

const UP = new Vector3(0, 1, 0)
const cameraRight = new Vector3()
const pitchTurn = new Quaternion()

// 제품(children)을 잡고 상하좌우로 끌어서 돌려볼 수 있게 한다.
export default function DragRotate({ isDragging, onDraggingChange, children }) {
  const groupRef = useRef()
  const [isOver, setIsOver] = useState(false) // 마우스가 제품 위에 있는지
  const hold = useRef(null) // 누르고 있는 동안의 마우스 정보. 떼면 null
  const goal = useRef({ yaw: 0, pitch: 0 }) // 목표 각도 (yaw = 좌우, pitch = 위아래)
  const now = useRef({ yaw: 0, pitch: 0 }) // 지금 보이는 각도

  useEffect(() => {
    const move = (event) => {
      const start = hold.current
      if (!start || event.pointerId !== start.id) return

      // 살짝 흔들린 클릭은 드래그로 치지 않는다.
      const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y)
      if (!start.moved && distance < 4) return
      if (!start.moved) {
        start.moved = true
        onDraggingChange(true)
      }

      goal.current.yaw += (event.clientX - start.lastX) * DRAG_SPEED
      // 터치에서 위아래로 미는 동작은 섹션 이동에 쓰므로 좌우로만 돌린다.
      if (event.pointerType !== 'touch') {
        goal.current.pitch = MathUtils.clamp(
          goal.current.pitch + (event.clientY - start.lastY) * DRAG_SPEED,
          -MAX_PITCH,
          MAX_PITCH,
        )
      }
      start.lastX = event.clientX
      start.lastY = event.clientY
    }

    const release = () => {
      if (!hold.current) return
      hold.current = null
      // 여러 바퀴 돌렸어도 가까운 쪽으로 반 바퀴 안에서 돌아오게 한다.
      const extraTurns = Math.round(now.current.yaw / FULL_TURN) * FULL_TURN
      now.current.yaw -= extraTurns
      goal.current = { yaw: 0, pitch: 0 }
      onDraggingChange(false)
    }

    // 제품이나 창 밖에서 손을 떼도 알 수 있도록 window에서 듣는다.
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('blur', release)
    }
  }, [onDraggingChange])

  useFrame(({ camera }, delta) => {
    const speed = hold.current ? FOLLOW_SPEED : RETURN_SPEED
    const seconds = Math.min(delta, 0.1)
    now.current.yaw = MathUtils.damp(now.current.yaw, goal.current.yaw, speed, seconds)
    now.current.pitch = MathUtils.damp(now.current.pitch, goal.current.pitch, speed, seconds)

    // 카메라가 어느 쪽에 있든, 화면에서 끄는 방향 그대로 돌아가게 한다.
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0)
    pitchTurn.setFromAxisAngle(cameraRight, now.current.pitch)
    groupRef.current.quaternion.setFromAxisAngle(UP, now.current.yaw).premultiply(pitchTurn)
  })

  // 마우스 고리의 모양을 바꾼다. (Cursor.jsx, style.css)
  useEffect(() => {
    if (isDragging) {
      document.body.dataset.cursor = 'grabbing'
      document.body.dataset.dragged = 'true' // 한 번 돌려봤으면 안내 문구를 더 보여주지 않는다
    } else {
      document.body.dataset.cursor = isOver ? 'grab' : ''
    }
  }, [isDragging, isOver])

  return (
    <group ref={groupRef}>
      {/* 레이캐스팅용 투명 상자. 마우스 위치에서 쏜 광선이 여기에 닿으면 제품을 잡은 것이다.
          삼각형 38만 개짜리 모델을 직접 검사하면 느려서 단순한 상자로 대신한다. */}
      <mesh
        visible={false}
        onPointerDown={(event) => {
          if (event.button !== 0 || hold.current) return
          const { clientX, clientY, pointerId } = event.nativeEvent
          hold.current = {
            id: pointerId,
            x: clientX,
            y: clientY,
            lastX: clientX,
            lastY: clientY,
            moved: false,
          }
        }}
        onPointerOver={() => setIsOver(true)}
        onPointerOut={() => setIsOver(false)}
      >
        <boxGeometry args={[2.8, 1.5, 3]} />
      </mesh>
      {children}
    </group>
  )
}
