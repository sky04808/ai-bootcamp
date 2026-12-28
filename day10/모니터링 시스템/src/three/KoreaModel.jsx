import { useMemo, useRef, useState } from 'react'
import { BufferGeometry, Color, Float32BufferAttribute, MathUtils, ShapeUtils, Vector2 } from 'three'
import { useFrame } from '@react-three/fiber'
import { useCursor } from '@react-three/drei'
import { EARTH_KM, KOREA_MATRIX, toKorea } from '../lib/geo.js'

const THICKNESS = 17 // 판의 두께 (km). 실제 높이가 아니라 잘 보이게 정한 값
const NAVY = new Color('#16264d')
const DARK = new Color('#080d13') // 대구로 들어갈 때 다른 시도의 색
const ORANGE = '#f08a24'

// 시도 하나를 두께 있는 판과 그 위의 경계선으로 만든다.
function makePlate({ geometry: { coordinates } }) {
  const positions = []
  const normals = []
  const indices = []
  const border = []
  const add = (point, normal) => {
    positions.push(...point)
    normals.push(...normal)
    return positions.length / 3 - 1
  }

  for (const polygon of coordinates) {
    // 바깥 고리는 반시계, 구멍은 시계 방향이어야 옆면이 바깥을 본다.
    const rings = polygon.map((ring, i) => {
      const points = ring.slice(0, -1).map(([x, y]) => new Vector2(x, y))
      if (ShapeUtils.isClockWise(points) !== i > 0) points.reverse()
      return points
    })
    // 윗면
    const start = positions.length / 3
    rings.flat().forEach((p) => add(toKorea(p.x, p.y, 0), [0, 0, 1]))
    ShapeUtils.triangulateShape(rings[0], rings.slice(1)).forEach((t) => indices.push(...t.map((i) => i + start)))
    // 옆면과 경계선
    for (const ring of rings) {
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length]
        const [a, b] = [toKorea(p.x, p.y, 0), toKorea(q.x, q.y, 0)]
        const [c, d] = [toKorea(p.x, p.y, -THICKNESS), toKorea(q.x, q.y, -THICKNESS)]
        const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const normal = [(b.y - a.y) / length, -(b.x - a.x) / length, 0]
        const n = add(c, normal)
        add(d, normal)
        add(b, normal)
        add(a, normal)
        indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
        border.push(...toKorea(p.x, p.y, 0.6), ...toKorea(q.x, q.y, 0.6))
      })
    }
  }
  return {
    plate: new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(positions, 3))
      .setAttribute('normal', new Float32BufferAttribute(normals, 3))
      .setIndex(indices),
    border: new BufferGeometry().setAttribute('position', new Float32BufferAttribute(border, 3)),
  }
}

// 지구본의 한반도 자리에서 솟아오르는 17개 시도 모형
export default function KoreaModel({ provinces, stage, active, entering, onEnterDaegu }) {
  const spin = useRef()
  const rise = useRef()
  const fade = useRef(0) // 다른 시도를 어둡게 한 정도 (0~1)
  const others = useRef(new Map()) // 대구가 아닌 시도의 판과 경계선 재질
  const keep = (key) => (material) => {
    if (material) others.current.set(key, material)
    else others.current.delete(key)
  }
  const [hovered, setHovered] = useState(false)
  useCursor(active && hovered)
  const plates = useMemo(
    () => provinces.features.map((f) => ({ name: f.properties.name, ...makePlate(f) })),
    [provinces],
  )

  useFrame((_, delta) => {
    // 대구로 들어가는 동안 다른 시도는 어둡게 묻히고 경계선은 사라진다.
    fade.current = MathUtils.damp(fade.current, entering ? 1 : 0, 6, Math.min(delta, 0.05))
    for (const [key, material] of others.current) {
      if (key.startsWith('plate')) material.color.lerpColors(NAVY, DARK, fade.current)
      else material.opacity = 1 - fade.current
    }

    const { mix, yaw, pitch } = stage.current
    spin.current.visible = mix > 0
    // 먼저 위아래, 그다음 좌우 순서라서 어느 쪽으로 돌려도 옆으로 기울거나 뒤집히지 않는다.
    spin.current.rotation.set(MathUtils.degToRad(pitch), 0, MathUtils.degToRad(yaw))
    // 처음에는 지구 표면 바로 아래에 숨어 있다가 두께만큼 올라온다.
    rise.current.position.z = MathUtils.lerp(-3, THICKNESS, MathUtils.smoothstep(mix, 0.08, 0.75)) / EARTH_KM
    stage.current.frame = rise.current // 이름표가 모형을 따라다니게 한다
  })

  return (
    <group matrix={KOREA_MATRIX} matrixAutoUpdate={false}>
      <group ref={spin}>
        <group ref={rise}>
          {plates.map(({ name, plate, border }) => {
            const isDaegu = name === '대구광역시'
            return (
              <group key={name}>
                <mesh
                  geometry={plate}
                  onClick={(event) => {
                    event.stopPropagation()
                    if (active && isDaegu && event.delta < 6) onEnterDaegu()
                  }}
                  onPointerOver={(event) => {
                    event.stopPropagation()
                    setHovered(isDaegu)
                  }}
                  onPointerOut={() => setHovered(false)}
                >
                  <meshLambertMaterial ref={isDaegu ? undefined : keep(`plate ${name}`)} color={isDaegu ? ORANGE : '#16264d'} />
                </mesh>
                <lineSegments geometry={border} raycast={() => null}>
                  <lineBasicMaterial ref={isDaegu ? undefined : keep(`border ${name}`)} transparent color={isDaegu ? '#ffd9a8' : '#7d9ad6'} />
                </lineSegments>
              </group>
            )
          })}
        </group>
      </group>
    </group>
  )
}
