import { useEffect, useMemo, useRef } from 'react'
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, MathUtils, Raycaster, Vector2, Vector3 } from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import { RAISE, findDistrict, toLonLat, toMap } from '../lib/geo.js'
import { getGlow } from '../lib/zones.js'

// 구 하나를 덮는 막. 땅과 같은 모양의 그물에 구 모양을 그린 투명도 그림을 입힌다.
function makeCover({ geometry }, { bounds, columns, rows, heights }) {
  const points = geometry.coordinates.flatMap(([ring]) => ring)
  const lons = points.map(([lon]) => lon)
  const lats = points.map(([, lat]) => lat)
  const toColumn = (lon) => ((lon - bounds.west) / (bounds.east - bounds.west)) * (columns - 1)
  const toRow = (lat) => ((bounds.north - lat) / (bounds.north - bounds.south)) * (rows - 1)
  const left = Math.max(0, Math.floor(toColumn(Math.min(...lons))))
  const right = Math.min(columns - 1, Math.ceil(toColumn(Math.max(...lons))))
  const top = Math.max(0, Math.floor(toRow(Math.max(...lats))))
  const bottom = Math.min(rows - 1, Math.ceil(toRow(Math.min(...lats))))
  const [wide, tall] = [right - left, bottom - top]

  const positions = []
  const uvs = []
  const indices = []
  for (let row = top; row <= bottom; row += 1) {
    const lat = bounds.north - ((bounds.north - bounds.south) * row) / (rows - 1)
    for (let column = left; column <= right; column += 1) {
      const lon = bounds.west + ((bounds.east - bounds.west) * column) / (columns - 1)
      const [x, z] = toMap(lon, lat)
      positions.push(x, (heights[row * columns + column] / 1000) * RAISE, z)
      uvs.push((column - left) / wide, 1 - (row - top) / tall)
      if (row === bottom || column === right) continue
      const i = (row - top) * (wide + 1) + column - left
      indices.push(i, i + wide + 1, i + 1, i + 1, i + wide + 1, i + wide + 2)
    }
  }

  const canvas = document.createElement('canvas')
  const scale = 1024 / Math.max(wide, tall)
  canvas.width = Math.round(wide * scale)
  canvas.height = Math.round(tall * scale)
  const context = canvas.getContext('2d')
  context.fillStyle = '#000000'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#ffffff'
  for (const [ring] of geometry.coordinates) {
    context.beginPath()
    ring.forEach(([lon, lat]) => context.lineTo((toColumn(lon) - left) * scale, (toRow(lat) - top) * scale))
    context.fill()
  }
  const mask = new CanvasTexture(canvas)
  mask.anisotropy = 4
  const cover = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    .setIndex(indices)
  return { cover, mask }
}

// 땅의 굴곡을 따라가는 테두리. 두 점씩 짝지어 선분이 된다.
function makeEdge({ geometry }, ground) {
  const points = []
  for (const [ring] of geometry.coordinates) {
    let before = null
    ring.forEach(([lon, lat], i) => {
      const [fromLon, fromLat] = ring[Math.max(0, i - 1)]
      const parts = Math.max(1, Math.ceil(Math.hypot(lon - fromLon, lat - fromLat) / 0.0006))
      for (let k = i ? 1 : parts; k <= parts; k += 1) {
        const spot = [fromLon + ((lon - fromLon) * k) / parts, fromLat + ((lat - fromLat) * k) / parts]
        const [x, z] = toMap(...spot)
        const now = [x, ground(...spot) + 0.035, z]
        if (before) points.push(before, now)
        before = now
      }
    })
  }
  return points
}

const raycaster = new Raycaster()
const pointer = new Vector2()
const spot = new Vector3()

// 구 영역: 노란 테두리와, 구마다 다른 빠르기로 어두워졌다 밝아지는 덮개
//   selected: 고른 구의 순서 (없으면 -1)
//   pickRef : 지도를 눌렀을 때 부를 함수를 담아 두는 곳
export default function Zones({ districts, terrain, selected, onPick, pickRef }) {
  const { camera, gl } = useThree()
  const materials = useRef([])
  const calm = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const zones = useMemo(
    () => districts.features.map((f) => ({ name: f.properties.name, ...makeCover(f, terrain), edge: makeEdge(f, terrain.ground) })),
    [districts, terrain],
  )
  useEffect(
    () => () =>
      zones.forEach(({ cover, mask }) => {
        cover.dispose()
        mask.dispose()
      }),
    [zones],
  )

  // 마우스가 가리키는 방향으로 나아가다가 땅에 닿은 곳이 어느 구인지 찾는다.
  useEffect(() => {
    pickRef.current = ({ clientX, clientY }) => {
      const box = gl.domElement.getBoundingClientRect()
      pointer.set(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2)
      raycaster.setFromCamera(pointer, camera)
      const { origin, direction } = raycaster.ray
      for (let distance = 0, i = 0; distance < 150 && i < 600; i += 1) {
        spot.copy(origin).addScaledVector(direction, distance)
        const [lon, lat] = toLonLat(spot.x, spot.z)
        const above = spot.y - terrain.ground(lon, lat)
        if (above < 0.01) {
          const found = districts.features[findDistrict(districts, lon, lat)]
          if (found) onPick(found.properties.name)
          return
        }
        distance += Math.max(0.02, above * 0.5)
      }
    }
    return () => {
      pickRef.current = null
    }
  }, [camera, gl, districts, terrain, onPick, pickRef])

  useFrame(({ clock }, delta) => {
    materials.current.forEach((material, i) => {
      if (!material) return
      const dark = (1 - getGlow(i, clock.elapsedTime, selected, calm)) * 0.72
      material.opacity = MathUtils.damp(material.opacity, dark, 8, Math.min(delta, 0.05))
    })
  })

  return zones.map(({ name, cover, mask, edge }, i) => (
    <group key={name}>
      <mesh geometry={cover} raycast={() => null}>
        <meshBasicMaterial
          ref={(material) => {
            materials.current[i] = material
          }}
          color="#03070b"
          alphaMap={mask}
          transparent
          opacity={0}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>
      <Line points={edge} segments color="#ffd23f" lineWidth={i === selected ? 4 : 2.5} raycast={() => null} />
    </group>
  ))
}
