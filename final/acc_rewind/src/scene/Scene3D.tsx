import { Canvas, useFrame } from '@react-three/fiber'
import { memo, useCallback, useImperativeHandle, useMemo, useRef } from 'react'
import {
  ExtrudeGeometry,
  Matrix4,
  Shape,
  Vector3,
  type Group,
  type Fog,
  type InstancedMesh,
  type Mesh,
  type MeshBasicMaterial,
  type MeshStandardMaterial,
  type PerspectiveCamera,
} from 'three'
import { CAR_LENGTH, CAR_WIDTH, gapShown, type Tracks } from '../sim/tracks.ts'
import type { View } from './views.ts'

// 위치: 앞쪽이 x, 위가 y. 내 차로의 가운데가 z = 0이고, 카메라 쪽이 +z다
const LANE = 3.5
const ROAD_WIDTH = LANE * 3
const SHOULDER = 1.6
const EDGE = ROAD_WIDTH / 2 + SHOULDER // 가드레일이 서는 곳
const PERIOD = 48 // 도로와 풍경의 무늬가 되풀이되는 길이. 도로는 이만큼씩 옮겨 다닌다
const ROAD_LENGTH = 1440
const WHEEL = 0.33
const MIN_SPAN = 9 // 두 차가 붙어 있어도 이만큼(m)은 보여준다
const MAX_SPAN = 600 // 두 차가 이만큼(m) 떨어질 때까지는 한 화면에 담는다
const MARGIN = 5 // 양옆에 남기는 여백(m)
const FOG = '#d98f6e' // index.css의 하늘 아래쪽 색(--haze)과 같아야 한다

const COLORS = { me: '#2f7bff', lead: '#f1f3f6' }
// 거리가 가까울수록 눈에 띄는 색
const gapColor = (gap: number) => (gap < 5 ? '#ff5a4f' : gap < 10 ? '#ffb547' : '#3ddc97')
// 움직임을 줄이도록 설정한 사람에게는 흔들림과 번쩍임을 끈다
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

// 옆에서 본 차체 모양을 폭만큼 밀어내 만든다
function profile(points: [number, number][], width: number) {
  const shape = new Shape()
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
  const geometry = new ExtrudeGeometry(shape, { depth: width, bevelEnabled: false })
  geometry.translate(0, 0, -width / 2)
  return geometry
}
const HALF = CAR_LENGTH / 2
const BODY = profile(
  [
    [-HALF, 0.32],
    [-HALF, 0.95],
    [-HALF + 0.25, 1.03],
    [1.1, 1.03],
    [HALF - 0.2, 0.9],
    [HALF, 0.7],
    [HALF, 0.32],
  ],
  CAR_WIDTH,
)
const CABIN = profile(
  [
    [-1.4, 1.03],
    [-0.9, 1.47],
    [0.45, 1.47],
    [1.1, 1.03],
  ],
  CAR_WIDTH * 0.86,
)
const WHEELS: [number, number][] = [
  [1.4, 1],
  [1.4, -1],
  [-1.4, 1],
  [-1.4, -1],
]

type CarApi = { update: (center: number, braking: boolean) => void }

// 차의 가운데가 원점이다
function Car({ color, ref }: { color: string; ref: React.Ref<CarApi> }) {
  const group = useRef<Group>(null)
  const tail = useRef<MeshStandardMaterial>(null)
  const glow = useRef<MeshBasicMaterial>(null)
  const wheels = useRef<(Group | null)[]>([])

  useImperativeHandle(ref, () => ({
    update(center, braking) {
      group.current?.position.set(center, 0, 0)
      if (tail.current) tail.current.emissiveIntensity = braking ? 4 : 0.5
      if (glow.current) glow.current.opacity = braking ? 0.32 : 0
      for (const wheel of wheels.current) if (wheel) wheel.rotation.z = -center / WHEEL
    },
  }))

  return (
    <group ref={group}>
      <mesh geometry={BODY}>
        <meshStandardMaterial color={color} metalness={0.35} roughness={0.45} flatShading />
      </mesh>
      <mesh geometry={CABIN}>
        <meshStandardMaterial color="#0c1218" metalness={0.6} roughness={0.2} flatShading />
      </mesh>
      <mesh position={[-0.225, 1.49, 0]}>
        <boxGeometry args={[1.37, 0.05, CAR_WIDTH * 0.87]} />
        <meshStandardMaterial color={color} metalness={0.35} roughness={0.45} />
      </mesh>
      {WHEELS.map(([x, side], i) => (
        <group
          key={i}
          position={[x, WHEEL, side * (CAR_WIDTH / 2 - 0.1)]}
          ref={(wheel) => {
            wheels.current[i] = wheel
          }}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[WHEEL, WHEEL, 0.24, 16]} />
            <meshStandardMaterial color="#0b0d0f" roughness={0.9} />
          </mesh>
          {/* 바퀴가 도는 것이 보이도록 살을 붙인다 */}
          <mesh>
            <boxGeometry args={[WHEEL * 1.5, 0.07, 0.26]} />
            <meshStandardMaterial color="#8a949c" metalness={0.6} roughness={0.4} />
          </mesh>
        </group>
      ))}
      {/* 후미등: 브레이크를 밟으면 밝아진다 */}
      <mesh position={[-HALF - 0.01, 0.8, 0]}>
        <boxGeometry args={[0.06, 0.14, CAR_WIDTH * 0.92]} />
        <meshStandardMaterial ref={tail} color="#3a0d0d" emissive="#ff2a2a" emissiveIntensity={0.5} />
      </mesh>
      <mesh position={[HALF - 0.04, 0.74, 0]}>
        <boxGeometry args={[0.06, 0.1, CAR_WIDTH * 0.9]} />
        <meshStandardMaterial color="#fff4d6" emissive="#fff0c2" emissiveIntensity={1.6} />
      </mesh>
      {/* 차 아래 그림자와 브레이크등이 바닥에 비친 빛 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <planeGeometry args={[CAR_LENGTH + 0.5, CAR_WIDTH + 0.5]} />
        <meshBasicMaterial color="#000" transparent opacity={0.4} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-HALF - 1.3, 0.02, 0]}>
        <planeGeometry args={[2.6, CAR_WIDTH + 0.4]} />
        <meshBasicMaterial ref={glow} color="#ff2a2a" transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  )
}

// 같은 모양을 여러 곳에 한 번에 그린다
// 위치 셋, 또는 위치 셋과 크기 셋
type Spot = [number, number, number] | [number, number, number, number, number, number]

function Repeat({ at, children }: { at: Spot[]; children: React.ReactNode }) {
  const place = useCallback(
    (mesh: InstancedMesh | null) => {
      if (!mesh) return
      const matrix = new Matrix4()
      at.forEach(([x, y, z, sx = 1, sy = 1, sz = 1], i) => {
        mesh.setMatrixAt(i, matrix.makeScale(sx, sy, sz).setPosition(x, y, z))
      })
      mesh.instanceMatrix.needsUpdate = true
    },
    [at],
  )
  return (
    <instancedMesh ref={place} args={[undefined, undefined, at.length]} frustumCulled={false}>
      {children}
    </instancedMesh>
  )
}

function along(step: number, y: number, zs: number[]): Spot[] {
  const points: Spot[] = []
  for (const z of zs) for (let x = -ROAD_LENGTH / 2; x < ROAD_LENGTH / 2; x += step) points.push([x, y, z])
  return points
}
const DASHES = along(12, 0.01, [-LANE / 2, LANE / 2])
const FAR_POSTS = along(6, 0.35, [-EDGE])
const NEAR_POSTS = along(6, 0.35, [EDGE])
const POLES = along(24, 3.5, [-EDGE - 0.6]) // 카메라를 가리지 않도록 먼 쪽에만 세운다
const LAMPS = along(24, 7, [-EDGE + 0.4])

// 길가의 나무와 먼 건물. 지나가는 빠르기로 속도가 느껴진다.
// 번호로 정해지는 값이라 볼 때마다 같은 풍경이 나온다
const noise = (n: number) => {
  const x = Math.sin(n * 127.1 + 3.7) * 43758.5453
  return x - Math.floor(x)
}
function scenery(perPeriod: number, place: (n: number, x: number) => Spot): Spot[] {
  const spots: Spot[] = []
  for (let start = -ROAD_LENGTH / 2; start < ROAD_LENGTH / 2; start += PERIOD) {
    for (let n = 0; n < perPeriod; n++) spots.push(place(n, start + ((n + noise(n) * 0.6) * PERIOD) / perPeriod))
  }
  return spots
}
const tree = (side: number) => (n: number, x: number): Spot => {
  const height = 3 + noise(n + 20) * 3.5
  return [x, height / 2 + 0.2, side * (EDGE + 2.5 + noise(n + 40) * 5), 1 + noise(n + 60) * 0.8, height, 1 + noise(n + 60) * 0.8]
}
const FAR_TREES = scenery(7, tree(-1))
const NEAR_TREES = scenery(7, tree(1))
const PER_BLOCK = 6 // 무늬 하나에 서는 건물 수
const BUILDINGS = scenery(PER_BLOCK, (n, x) => {
  const height = 7 + noise(n + 80) * 24
  return [x, height / 2, -45 - noise(n + 100) * 30, 7 + noise(n + 120) * 7, height, 10]
})
// 불 켜진 창. 건물의 카메라 쪽 벽에 드문드문 붙인다. 무늬마다 같은 창이 켜져야 도로를 옮겨도 깜빡이지 않는다
const WINDOWS: Spot[] = BUILDINGS.flatMap(([x, , z, width = 1, height = 1], i) => {
  const n = i % PER_BLOCK
  const columns = Math.max(1, Math.floor(width / 2.4))
  const rows = Math.floor((height - 2) / 3)
  const spots: Spot[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (noise(n * 31 + row * 7 + column * 13 + 200) < 0.62) continue
      spots.push([x - width / 2 + ((column + 0.5) * width) / columns, 2.5 + row * 3, z + 5.05])
    }
  }
  return spots
})

type RoadProps = { group: React.RefObject<Group | null>; nearRail: React.RefObject<Group | null> }

function Road({ group, nearRail }: RoadProps) {
  const rail = (z: number) => (
    <mesh position={[0, 0.62, z]}>
      <boxGeometry args={[ROAD_LENGTH, 0.28, 0.06]} />
      <meshStandardMaterial color="#8b959e" metalness={0.7} roughness={0.4} />
    </mesh>
  )
  const trees = (at: Spot[]) => (
    <Repeat at={at}>
      <coneGeometry args={[1, 1, 6]} />
      <meshStandardMaterial color="#16302d" roughness={1} flatShading />
    </Repeat>
  )
  const posts = (at: Spot[]) => (
    <Repeat at={at}>
      <boxGeometry args={[0.12, 0.7, 0.12]} />
      <meshStandardMaterial color="#6a747c" />
    </Repeat>
  )
  return (
    <group ref={group}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]}>
        <planeGeometry args={[3000, 3000]} />
        <meshStandardMaterial color="#1b1a2a" roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[ROAD_LENGTH, EDGE * 2]} />
        <meshStandardMaterial color="#2b2c3a" roughness={0.85} />
      </mesh>
      <Repeat at={DASHES}>
        <boxGeometry args={[3, 0.01, 0.15]} />
        <meshBasicMaterial color="#c7d0d6" />
      </Repeat>
      {[-ROAD_WIDTH / 2, ROAD_WIDTH / 2].map((z) => (
        <mesh key={z} position={[0, 0.01, z]}>
          <boxGeometry args={[ROAD_LENGTH, 0.01, 0.15]} />
          <meshBasicMaterial color={z < 0 ? '#d9b44a' : '#c7d0d6'} />
        </mesh>
      ))}
      {rail(-EDGE)}
      {posts(FAR_POSTS)}
      {/* 카메라 쪽 가드레일과 나무는 옆에서 볼 때 화면을 가리므로 그때만 숨긴다 */}
      <group ref={nearRail}>
        {rail(EDGE)}
        {posts(NEAR_POSTS)}
        {trees(NEAR_TREES)}
      </group>
      {trees(FAR_TREES)}
      {/* 건물은 노을을 등진 그림자로 보이게 어둡게 둔다 */}
      <Repeat at={BUILDINGS}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#1a1530" roughness={1} />
      </Repeat>
      <Repeat at={WINDOWS}>
        <boxGeometry args={[0.9, 1.3, 0.05]} />
        <meshBasicMaterial color="#ffd08a" />
      </Repeat>
      <Repeat at={POLES}>
        <boxGeometry args={[0.16, 7, 0.16]} />
        <meshStandardMaterial color="#3d464e" />
      </Repeat>
      <Repeat at={LAMPS}>
        <boxGeometry args={[0.5, 0.12, 1.6]} />
        <meshStandardMaterial color="#ffe2a8" emissive="#ffcf80" emissiveIntensity={2} />
      </Repeat>
    </group>
  )
}

type Props = { tracks: Tracks; side: 'real' | 'acc'; view: View; getTime: () => number }
// 3D 위에 겹쳐 그리는 것: 거리 숫자와 충돌 표시
type Overlay = { flash: number; crashed: boolean; shown: boolean; left: number; top: number; color: string; gap: number }

function World({ tracks, side, view, getTime, paint }: Props & { paint: (overlay: Overlay) => void }) {
  const me = useRef<CarApi>(null)
  const lead = useRef<CarApi>(null)
  const road = useRef<Group>(null)
  const nearRail = useRef<Group>(null)
  const ruler = useRef<Mesh>(null)
  const rulerColor = useRef<MeshBasicMaterial>(null)
  const point = useMemo(() => new Vector3(), [])

  useFrame(({ camera, gl, scene, size }) => {
    const time = getTime()
    const now = tracks.at(time)
    const car = now[side]

    const myCenter = car.x - HALF
    me.current?.update(myCenter, car.braking)
    lead.current?.update(car.leadX + HALF, car.leadBraking)

    // 이 화면의 두 차가 화면을 채우도록 잡는다. 가까우면 크게, 멀면 넓게 보인다
    const span = Math.min(MAX_SPAN, Math.max(MIN_SPAN, car.gap))
    const width = span + CAR_LENGTH * 2 + MARGIN
    const center = car.x + car.gap / 2
    const lens = camera as PerspectiveCamera
    const halfWidth = Math.tan((lens.fov * Math.PI) / 360) * (size.width / size.height)
    const distance = width / (2 * halfWidth)

    // 멀리서 볼 때는 안개도 뒤로 물려서 차가 묻히지 않게 한다
    const fog = scene.fog as Fog
    fog.near = view === 'behind' ? 45 : Math.max(45, distance * 1.2)
    fog.far = fog.near + 275

    if (view === 'side') {
      // 조금 위에서 비스듬히 내려다본다. 도로가 화면의 아래쪽 절반을 채우고 위에는 길가 풍경이 보인다
      camera.up.set(0, 1, 0)
      camera.position.set(center, 1.8 + distance * 0.13, distance)
      camera.lookAt(center, 0.9, 0)
    } else if (view === 'top') {
      camera.up.set(0, 0, -1)
      camera.position.set(center, distance, 0)
      camera.lookAt(center, 0, 0)
    } else {
      camera.up.set(0, 1, 0)
      camera.position.set(myCenter - 9.5, 3.6, 0)
      camera.lookAt(myCenter + 8, 0.7, 0)
    }

    // 충돌한 화면만 잠깐 흔들리고 붉게 번쩍인다. 시각으로 정하므로 되감아도 똑같이 보인다
    const crashAt = side === 'real' ? tracks.realCrashTime : tracks.accCrashTime
    const since = crashAt === null ? -1 : time - crashAt
    const hit = since >= 0 && since < 0.6 && !calm ? 1 - since / 0.6 : 0
    if (hit > 0) {
      camera.position.x += Math.cos(since * 70) * 0.3 * hit
      camera.position.y += Math.sin(since * 90) * 0.3 * hit
    }

    // 두 차 사이 바닥에 거리를 그리고, 그 옆에 숫자를 띄운다
    const label = gapShown(tracks, side, now) // 숫자는 계기판과 같은 값을 쓴다
    const shown = label > 0.05
    const color = gapColor(car.gap)
    if (ruler.current) {
      ruler.current.visible = shown
      ruler.current.position.set(car.x + car.gap / 2, 0.03, 0)
      ruler.current.scale.x = Math.max(car.gap, 0.001)
      rulerColor.current?.color.set(color)
    }
    point.set(car.x + car.gap / 2, 0, 2).project(camera)
    paint({
      flash: hit * 0.5,
      crashed: since >= 0,
      shown: shown && point.z < 1,
      left: ((point.x + 1) / 2) * size.width,
      top: ((1 - point.y) / 2) * size.height,
      color,
      gap: label,
    })

    // 도로는 카메라를 따라다닌다. 무늬 길이만큼씩 옮겨서 차로선과 가로등이 흐르는 것처럼 보인다
    const focus = view === 'behind' ? myCenter : center
    if (nearRail.current) nearRail.current.visible = view !== 'side'
    road.current?.position.set(Math.round(focus / PERIOD) * PERIOD, 0, 0)

    // 화면에 그린 값. 두 화면이 맞는지 확인할 때 쓴다
    const data = gl.domElement.dataset
    data.time = time.toFixed(3)
    data.me = car.x.toFixed(3)
    data.lead = car.leadX.toFixed(3)
  })

  return (
    <>
      <fog attach="fog" args={[FOG, 45, 320]} />
      {/* 해가 진 직후: 하늘빛은 보라, 낮게 남은 햇빛은 주황 */}
      <hemisphereLight args={['#c4b4ff', '#3a2a30', 2.2]} />
      <directionalLight position={[-40, 12, 30]} intensity={3.2} color="#ffb98a" />
      <Road group={road} nearRail={nearRail} />
      <Car color={COLORS.me} ref={me} />
      <Car color={COLORS.lead} ref={lead} />
      <mesh ref={ruler}>
        <boxGeometry args={[1, 0.01, 0.22]} />
        <meshBasicMaterial ref={rulerColor} transparent opacity={0.9} />
      </mesh>
    </>
  )
}

export const Scene3D = memo(function Scene3D(props: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  const flash = useRef<HTMLDivElement>(null)
  const paint = useCallback((overlay: Overlay) => {
    if (flash.current) flash.current.style.opacity = String(overlay.flash)
    if (stage.current) stage.current.dataset.crashed = String(overlay.crashed)
    if (!label.current) return
    label.current.style.opacity = overlay.shown ? '1' : '0'
    label.current.style.transform = `translate(${overlay.left.toFixed(1)}px, ${overlay.top.toFixed(1)}px) translate(-50%, -50%)`
    label.current.style.color = overlay.color
    label.current.textContent = `${overlay.gap.toFixed(1)}m`
  }, [])
  return (
    <div className="stage" ref={stage}>
      {/* 하늘은 뒤의 배경색이 비쳐 보인다 */}
      <Canvas camera={{ position: [0, 5, 20], fov: 40, near: 0.1, far: 1500 }}>
        <World {...props} paint={paint} />
      </Canvas>
      <span className="gap-label" ref={label} aria-hidden="true" />
      <div className="flash" ref={flash} />
    </div>
  )
})
