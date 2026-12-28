import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute } from 'three'
import { TRAFFIC } from '../lib/air.js'
import { toMap } from '../lib/geo.js'

const WIDTH = { motorway: 0.05, trunk: 0.045, primary: 0.036, secondary: 0.024, tertiary: 0.014 } // km
const PLAIN = new Color('#94a4ac')

// 도로를 땅 위에 얹은 얇은 띠로 만든다. names에는 점마다 어느 도로인지 적어 둔다.
function makeRoads(map, ground) {
  const positions = []
  const indices = []
  const names = []
  for (const { properties, geometry } of map.features) {
    if (properties.kind !== 'road') continue
    const half = WIDTH[properties.level] / 2
    const name = properties.name.replace(/\s/g, '')
    const line = geometry.coordinates
    for (let i = 1; i < line.length; i += 1) {
      const [a, b] = [line[i - 1], line[i]]
      const [ax, az] = toMap(...a)
      const [bx, bz] = toMap(...b)
      const length = Math.hypot(bx - ax, bz - az)
      if (!length) continue
      const sx = (-(bz - az) / length) * half
      const sz = ((bx - ax) / length) * half
      const parts = Math.ceil(length / (name ? 0.05 : 0.09)) // 이름 없는 도로는 대부분 대구 밖이라 성기게 나눈다
      for (let k = 0; k <= parts; k += 1) {
        const t = k / parts
        const y = ground(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) + 0.012
        const x = ax + (bx - ax) * t
        const z = az + (bz - az) * t
        const n = positions.length / 3
        positions.push(x + sx, y, z + sz, x - sx, y, z - sz)
        names.push(name, name)
        if (k) indices.push(n - 2, n - 1, n, n, n - 1, n + 1)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(positions.length), 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  geometry.setIndex(indices)
  return { geometry, names }
}

// 밤에는 도로도 조금 어둡게 한다. 소통 색은 알아볼 수 있을 만큼 남긴다.
function addNight(shader, night) {
  shader.uniforms.night = night
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float night;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - 0.45 * night;')
}

export default function Roads({ shade, night, map, ground, traffic, showTraffic, selected }) {
  const { geometry, names } = useMemo(() => makeRoads(map, ground), [map, ground])

  const cover = useRef()
  useFrame(() => {
    cover.current.visible = shade.on
  })

  // 소통 상태가 바뀌면 색만 다시 칠한다.
  useEffect(() => {
    const colors = new Map()
    if (showTraffic) traffic?.roads?.forEach((road) => colors.set(road.name, new Color(TRAFFIC[road.state].color)))
    if (selected) colors.set(selected, new Color('#ffffff'))
    const attribute = geometry.getAttribute('color')
    names.forEach((name, i) => {
      const color = colors.get(name) ?? PLAIN
      attribute.setXYZ(i, color.r, color.g, color.b)
    })
    attribute.needsUpdate = true
  }, [geometry, names, traffic, showTraffic, selected])

  return (
    <>
      <mesh geometry={geometry} raycast={() => null}>
        <meshBasicMaterial
          vertexColors
          side={DoubleSide}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
          onBeforeCompile={(shader) => addNight(shader, night)}
        />
      </mesh>
      {/* 도로는 빛을 받지 않는 재질이라, 건물 그림자만 그리는 막을 한 겹 덧댄다 */}
      <mesh ref={cover} geometry={geometry} raycast={() => null} receiveShadow>
        <shadowMaterial side={DoubleSide} opacity={0.5} depthWrite={false} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
      </mesh>
    </>
  )
}
