import { useMemo } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from 'three'
import { toMap } from '../lib/geo.js'

const HEIGHT = 0.05 // 땅에서 띄우는 높이(km). 1·2호선은 실제로 땅속에 있지만 보이도록 위에 그린다
const HALF = 0.022 // 노선 색 띠의 반폭(km)
const EDGE = 0.036 // 흰 테두리까지의 반폭(km)

// 선을 따라가는 띠를 만든다. 꺾이는 곳이 벌어지지 않도록 앞뒤 방향의 가운데로 폭을 준다.
function makeRibbon(points, half, lift) {
  const positions = []
  const indices = []
  points.forEach(([x, y, z], i) => {
    const a = points[Math.max(0, i - 1)]
    const b = points[Math.min(points.length - 1, i + 1)]
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1
    const sx = (-(b[2] - a[2]) / length) * half
    const sz = ((b[0] - a[0]) / length) * half
    positions.push(x + sx, y + lift, z + sz, x - sx, y + lift, z - sz)
    const n = i * 2
    if (i) indices.push(n - 2, n - 1, n, n, n - 1, n + 1)
  })
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)).setIndex(indices)
}

// 도시철도 1·2·3호선과 역. 도로의 소통 색과 헷갈리지 않게 흰 테두리를 두른다.
export default function Subway({ subway, ground }) {
  const { lines, stations } = useMemo(() => {
    const lines = []
    const stations = []
    for (const { properties, geometry } of subway.features) {
      if (geometry.type === 'Point') {
        const [x, z] = toMap(...geometry.coordinates)
        stations.push({ name: properties.name, spot: [x, ground(...geometry.coordinates) + HEIGHT + 0.012, z] })
        continue
      }
      // 땅의 굴곡을 따라가도록 60m마다 나눈다.
      const points = []
      geometry.coordinates.forEach((b, i, all) => {
        const a = all[Math.max(0, i - 1)]
        const parts = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.0006))
        for (let k = i ? 1 : parts; k <= parts; k += 1) {
          const spot = [a[0] + ((b[0] - a[0]) * k) / parts, a[1] + ((b[1] - a[1]) * k) / parts]
          const [x, z] = toMap(...spot)
          points.push([x, ground(...spot) + HEIGHT, z])
        }
      })
      lines.push({
        line: properties.line,
        color: properties.color,
        band: makeRibbon(points, HALF, 0.001),
        edge: makeRibbon(points, EDGE, 0),
      })
    }
    return { lines, stations }
  }, [subway, ground])

  return (
    <>
      {lines.map(({ line, color, band, edge }) => (
        <group key={line}>
          <mesh geometry={edge} raycast={() => null}>
            <meshBasicMaterial color="#f6f3ea" side={DoubleSide} />
          </mesh>
          <mesh geometry={band} raycast={() => null}>
            <meshBasicMaterial color={color} side={DoubleSide} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} />
          </mesh>
        </group>
      ))}
      {stations.map(({ name, spot }) => (
        <mesh key={name} position={spot} raycast={() => null}>
          <cylinderGeometry args={[0.042, 0.042, 0.02, 24]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      ))}
    </>
  )
}
