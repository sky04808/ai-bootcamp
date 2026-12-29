import { Canvas, useFrame } from '@react-three/fiber'
import { memo, useRef } from 'react'
import type { Group, MeshStandardMaterial, PerspectiveCamera } from 'three'
import { CAR_LENGTH, CAR_WIDTH, type Tracks } from '../sim/tracks.ts'
import type { View } from './views.ts'

// 위치: 앞쪽이 x, 위가 y. 내 차로의 가운데가 z = 0이다
const LANE = 3.5
const DASH = 3
const DASH_PERIOD = 12
const ROAD_LENGTH = 480

const COLORS = { me: '#3b82f6', lead: '#ef4444' }

type CarProps = {
  color: string
  group: React.RefObject<Group | null>
  lights: React.RefObject<MeshStandardMaterial | null>
}

// 차의 가운데가 원점이다. 뒤쪽에 브레이크등이 있다
function Car({ color, group, lights }: CarProps) {
  return (
    <group ref={group}>
      <mesh position={[0, 0.6, 0]}>
        <boxGeometry args={[CAR_LENGTH, 0.75, CAR_WIDTH]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[-0.25, 1.2, 0]}>
        <boxGeometry args={[CAR_LENGTH * 0.5, 0.5, CAR_WIDTH * 0.85]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[-CAR_LENGTH / 2 - 0.02, 0.72, 0]}>
        <boxGeometry args={[0.06, 0.18, CAR_WIDTH * 0.9]} />
        <meshStandardMaterial ref={lights} color="#3a0d0d" emissive="#ff2a2a" emissiveIntensity={0} />
      </mesh>
    </group>
  )
}

function Road({ group }: { group: React.RefObject<Group | null> }) {
  const lines = [-1.5, -0.5, 0.5, 1.5].map((n) => n * LANE)
  const starts: number[] = []
  for (let x = -ROAD_LENGTH / 2; x < ROAD_LENGTH / 2; x += DASH_PERIOD) starts.push(x)
  return (
    <group ref={group}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[ROAD_LENGTH, LANE * 3 + 1]} />
        <meshStandardMaterial color="#1b242b" />
      </mesh>
      {lines.map((z) =>
        starts.map((x) => (
          <mesh key={`${z}/${x}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.02, z]}>
            <planeGeometry args={[DASH, 0.15]} />
            <meshBasicMaterial color="#9fb0ba" />
          </mesh>
        )),
      )}
    </group>
  )
}

type Props = { tracks: Tracks; side: 'real' | 'acc'; view: View; getTime: () => number }

function World({ tracks, side, view, getTime }: Props) {
  const me = useRef<Group>(null)
  const lead = useRef<Group>(null)
  const road = useRef<Group>(null)
  const myLights = useRef<MeshStandardMaterial>(null)
  const leadLights = useRef<MeshStandardMaterial>(null)

  useFrame(({ camera, gl, size }) => {
    const time = getTime()
    const now = tracks.at(time)
    const car = now[side]

    const myCenter = car.x - CAR_LENGTH / 2
    me.current?.position.set(myCenter, 0, 0)
    lead.current?.position.set(now.leadX + CAR_LENGTH / 2, 0, 0)
    if (myLights.current) myLights.current.emissiveIntensity = car.braking ? 2.5 : 0
    if (leadLights.current) leadLights.current.emissiveIntensity = now.leadBraking ? 2.5 : 0

    // 두 화면이 같은 자리를 같은 크기로 보도록, 더 먼 쪽의 거리에 맞춘다
    const span = Math.min(70, Math.max(6, now.real.gap, now.acc.gap))
    const width = span + CAR_LENGTH * 2 + 6
    const center = now.leadX + CAR_LENGTH - (span + CAR_LENGTH * 2) / 2
    const lens = camera as PerspectiveCamera
    const halfWidth = Math.tan((lens.fov * Math.PI) / 360) * (size.width / size.height)
    const distance = width / (2 * halfWidth)

    if (view === 'side') {
      camera.up.set(0, 1, 0)
      camera.position.set(center, 2 + distance * 0.15, distance)
      camera.lookAt(center, 1, 0)
    } else if (view === 'top') {
      camera.up.set(0, 0, -1)
      camera.position.set(center, distance, 0)
      camera.lookAt(center, 0, 0)
    } else {
      camera.up.set(0, 1, 0)
      camera.position.set(myCenter - 9, 4, 0)
      camera.lookAt(myCenter + 12, 0.8, 0)
    }

    // 도로는 카메라를 따라다닌다. 차로선 간격만큼씩 옮겨서 선이 흐르는 것처럼 보인다
    const focus = view === 'behind' ? myCenter : center
    road.current?.position.set(Math.round(focus / DASH_PERIOD) * DASH_PERIOD, 0, 0)

    // 화면에 그린 값. 두 화면이 맞는지 확인할 때 쓴다
    const data = gl.domElement.dataset
    data.time = time.toFixed(3)
    data.me = car.x.toFixed(3)
    data.lead = now.leadX.toFixed(3)
  })

  return (
    <>
      <ambientLight intensity={1.4} />
      <directionalLight position={[-10, 20, 10]} intensity={1.6} />
      <Road group={road} />
      <Car color={COLORS.me} group={me} lights={myLights} />
      <Car color={COLORS.lead} group={lead} lights={leadLights} />
    </>
  )
}

export const Scene3D = memo(function Scene3D(props: Props) {
  return (
    <Canvas camera={{ position: [0, 5, 20], fov: 40, near: 0.1, far: 600 }}>
      <color attach="background" args={['#0a1013']} />
      <World {...props} />
    </Canvas>
  )
})
