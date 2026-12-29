import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { memo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import type { Camera, Group, Mesh, MeshStandardMaterial } from 'three'
import type { Timeline } from './timeline.ts'

// 위치 바꾸기: 앞 거리 x, 왼쪽 거리 y → three.js의 (x, 0, -y)
const CAR_LENGTH = 4.6
const CAR_WIDTH = 1.8
const LANE = 3.5
const DASH = 3
const DASH_PERIOD = 12
const ROAD_START = -24
const ROAD_END = 96

const COLORS = { me: '#3b82f6', focus: '#ef4444', other: '#8b98a5' }

// 레이더 거리는 내 앞 범퍼에서 상대 차 뒷면까지다
const centerX = (gap: number) => CAR_LENGTH / 2 + gap + CAR_LENGTH / 2

function CarBody({ color }: { color: string }) {
  return (
    <>
      <mesh position={[0, 0.6, 0]}>
        <boxGeometry args={[CAR_LENGTH, 0.75, CAR_WIDTH]} />
        <meshStandardMaterial color={color} transparent />
      </mesh>
      <mesh position={[-0.25, 1.2, 0]}>
        <boxGeometry args={[CAR_LENGTH * 0.5, 0.5, CAR_WIDTH * 0.85]} />
        <meshStandardMaterial color={color} transparent />
      </mesh>
    </>
  )
}

function Road({ dashes }: { dashes: React.RefObject<Group | null> }) {
  const lines = [-1.5, -0.5, 0.5, 1.5].map((n) => n * LANE)
  const starts: number[] = []
  for (let x = ROAD_START; x < ROAD_END; x += DASH_PERIOD) starts.push(x)
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(ROAD_START + ROAD_END) / 2, 0, 0]}>
        <planeGeometry args={[ROAD_END - ROAD_START, LANE * 3 + 1]} />
        <meshStandardMaterial color="#1b242b" />
      </mesh>
      <group ref={dashes}>
        {lines.map((z) =>
          starts.map((x) => (
            <mesh key={`${z}/${x}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.02, z]}>
              <planeGeometry args={[DASH, 0.15]} />
              <meshBasicMaterial color="#9fb0ba" />
            </mesh>
          )),
        )}
      </group>
    </>
  )
}

const point = new Vector3()

// 3D 위치 위에 이름표(HTML)를 옮긴다. text가 null이면 숨긴다
function placeTag(
  tag: HTMLDivElement | null,
  text: string | null,
  position: [number, number, number],
  camera: Camera,
  size: { width: number; height: number },
) {
  if (!tag) return
  point.set(...position).project(camera)
  const hidden = text === null || Math.abs(point.z) > 1
  tag.style.visibility = hidden ? 'hidden' : 'visible'
  if (hidden) return
  tag.textContent = text
  const left = ((point.x + 1) / 2) * size.width
  const top = ((1 - point.y) / 2) * size.height
  tag.style.transform = `translate(${left}px, ${top}px) translate(-50%, -50%)`
}

// 시점: 카메라 위치와 바라보는 곳
const VIEWS = {
  me: { name: '자차', position: new Vector3(-11, 5.5, 0), target: new Vector3(16, 0, 0) },
  top: { name: '항공', position: new Vector3(8, 52, 0), target: new Vector3(15, 0, 0) },
  free: { name: '자유', position: null, target: new Vector3(16, 0, 0) },
}
type View = keyof typeof VIEWS

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// 자차·항공은 정해진 자리로 부드럽게 옮기고, 자유는 지금 자리에서 마우스로 돌린다
function CameraRig({ view }: { view: View }) {
  const target = useRef(VIEWS.me.target.clone())
  useFrame(({ camera }, delta) => {
    const { position, target: goal } = VIEWS[view]
    if (!position) return
    const ratio = reducedMotion() ? 1 : 1 - Math.exp(-7 * delta)
    camera.position.lerp(position, ratio)
    target.current.lerp(goal, ratio)
    camera.lookAt(target.current)
  })
  return view === 'free' ? (
    <OrbitControls target={VIEWS.free.target} maxPolarAngle={Math.PI * 0.42} maxDistance={90} />
  ) : null
}

type Props = { timeline: Timeline; focusId: string | null; getTime: () => number }
type Tags = {
  myTag: React.RefObject<HTMLDivElement | null>
  leadTag: React.RefObject<HTMLDivElement | null>
  focusTag: React.RefObject<HTMLDivElement | null>
}

function World({ timeline, focusId, getTime, myTag, leadTag, focusTag }: Props & Tags) {
  const cars = useRef(new Map<string, Group>())
  const dashes = useRef<Group>(null)
  const line = useRef<Mesh>(null)

  useFrame(({ gl, camera, size }) => {
    const time = getTime()
    const now = timeline.at(time)
    // 화면에 그린 시각. 영상과 맞는지 확인할 때 쓴다
    gl.domElement.dataset.time = time.toFixed(3)

    if (dashes.current) dashes.current.position.x = -(now.distance % DASH_PERIOD)

    const visible = new Map(now.cars.map((car) => [car.id, car]))
    for (const [id, group] of cars.current) {
      const car = visible.get(id)
      group.visible = car !== undefined
      if (!car) continue
      group.position.set(centerX(car.x), 0, -car.y)
      group.traverse((child) => {
        const mesh = child as Mesh
        if (mesh.isMesh) (mesh.material as MeshStandardMaterial).opacity = car.opacity
      })
    }

    // 내 차와 앞차 사이의 선과 거리
    const lead = now.leadId ? visible.get(now.leadId) : undefined
    if (line.current) line.current.visible = lead !== undefined && now.gap !== null
    if (lead && now.gap !== null) {
      const length = Math.hypot(now.gap, lead.y)
      line.current?.position.set(CAR_LENGTH / 2 + now.gap / 2, 0.3, -lead.y / 2)
      line.current?.rotation.set(0, Math.atan2(lead.y, now.gap), 0)
      line.current?.scale.set(length, 1, 1)
    }

    placeTag(myTag.current, '내 차', [0, 2.2, 0], camera, size)
    placeTag(
      leadTag.current,
      lead && now.gap !== null ? `앞차 ${now.gap.toFixed(1)}m` : null,
      lead ? [centerX(lead.x), 2.4, -lead.y] : [0, 0, 0],
      camera,
      size,
    )
    // 주목할 차가 앞차가 되면 앞차 이름표만 남긴다
    const focus = focusId && focusId !== now.leadId ? visible.get(focusId) : undefined
    placeTag(
      focusTag.current,
      focus ? '주목할 차' : null,
      focus ? [centerX(focus.x), 2.4, -focus.y] : [0, 0, 0],
      camera,
      size,
    )
  })

  return (
    <>
      <ambientLight intensity={1.4} />
      <directionalLight position={[-10, 20, 10]} intensity={1.6} />
      <Road dashes={dashes} />
      <CarBody color={COLORS.me} />
      {timeline.carIds.map((id) => (
        <group
          key={id}
          visible={false}
          ref={(group) => {
            if (group) cars.current.set(id, group)
            else cars.current.delete(id)
          }}
        >
          <CarBody color={id === focusId ? COLORS.focus : COLORS.other} />
        </group>
      ))}
      <mesh ref={line} visible={false}>
        <boxGeometry args={[1, 0.06, 0.12]} />
        <meshBasicMaterial color="#2dd4bf" />
      </mesh>
    </>
  )
}

export const Scene3D = memo(function Scene3D(props: Props) {
  const [view, setView] = useState<View>('me')
  const myTag = useRef<HTMLDivElement>(null)
  const leadTag = useRef<HTMLDivElement>(null)
  const focusTag = useRef<HTMLDivElement>(null)
  return (
    <div className="scene3d">
      <Canvas camera={{ position: VIEWS.me.position.toArray(), fov: 50, near: 0.1, far: 300 }}>
        <color attach="background" args={['#0a1013']} />
        <CameraRig view={view} />
        <World {...props} myTag={myTag} leadTag={leadTag} focusTag={focusTag} />
      </Canvas>
      <div className="tag" ref={focusTag} />
      <div className="tag" ref={myTag} />
      <div className="tag" ref={leadTag} />
      <div className="views" role="group" aria-label="3D 시점">
        {(Object.keys(VIEWS) as View[]).map((key) => (
          <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}>
            {VIEWS[key].name}
          </button>
        ))}
      </div>
      <p className="scene-note">
        <span className="dot me" /> 내 차 <span className="dot focus" /> 주목할 차{' '}
        <span className="dot other" /> 주변 차
        <br />
        차로선은 참고용, 차량 크기는 실제와 다를 수 있음
      </p>
    </div>
  )
})
