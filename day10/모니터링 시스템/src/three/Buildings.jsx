import { useEffect, useMemo, useRef, useState } from 'react'
import { BufferAttribute, BufferGeometry, MathUtils } from 'three'
import { useFrame } from '@react-three/fiber'
import { getGlow } from '../lib/zones.js'

// 건물 벽에 밤에만 켜지는 창문 불빛을 그린다.
function addWindows(shader, night) {
  shader.uniforms.night = night
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;\nvarying vec3 vFace;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;\nvFace = normal;')
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float night;
      varying vec3 vSpot;
      varying vec3 vFace;
      float pick(vec2 cell) { return fract(sin(dot(mod(cell, 289.0), vec2(12.9898, 78.233))) * 43758.5453); }`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      diffuseColor.rgb *= 1.0 - 0.62 * night; // 불빛이 돋보이게 벽은 어둡게
      if (night > 0.01 && abs(vFace.y) < 0.5) {
        // 벽을 따라 5m마다 창문 한 칸, 위로는 한 층마다 한 칸
        vec2 wall = vec2(dot(vSpot.xz, normalize(vec2(-vFace.z, vFace.x))) / 0.005, vSpot.y / 0.006);
        // 멀리서는 창문이 점보다 작아지므로, 여러 칸을 하나로 합쳐 점 세 개보다 작아지지 않게 한다.
        vec2 size = fwidth(wall);
        wall /= exp2(max(0.0, ceil(log2(max(size.x, size.y) * 3.0))));
        vec2 inner = fract(wall);
        float window = step(0.2, inner.x) * step(inner.x, 0.8) * step(0.25, inner.y) * step(inner.y, 0.78);
        float dice = pick(floor(wall));
        totalEmissiveRadiance += mix(vec3(1.0, 0.7, 0.34), vec3(1.0, 0.9, 0.7), fract(dice * 7.0)) * window * step(0.7, dice) * night;
      }`,
    )
}

// 대구의 건물. 구별로 나뉘어 있어 구 영역을 켜면 구마다 밝기가 따로 바뀐다.
//   zones: 구 영역을 켰는지,  selected: 고른 구의 순서 (없으면 -1)
export default function Buildings({ night, onState, zones, selected }) {
  const [parts, setParts] = useState([])
  const materials = useRef([])
  const calm = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])

  useFrame(({ clock }, delta) => {
    materials.current.forEach((material, i) => {
      if (!material) return
      const isZone = zones && i < parts.length - 1 // 마지막은 어느 구에도 들지 않는 건물
      const light = isZone ? 0.3 + 0.85 * getGlow(i, clock.elapsedTime, selected, calm) : 1
      material.color.setScalar(MathUtils.damp(material.color.r, light, 8, Math.min(delta, 0.05)))
    })
  })

  useEffect(() => {
    const worker = new Worker(new URL('./buildings.worker.js', import.meta.url), { type: 'module' })
    let made = []
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.failed) {
        onState('failed')
        return
      }
      // 점은 모두 함께 쓰고, 그리는 범위만 구별로 다르다.
      const position = new BufferAttribute(data.position, 3)
      const normal = new BufferAttribute(data.normal, 3, true)
      const color = new BufferAttribute(data.color, 3, true)
      const index = new BufferAttribute(data.index, 1)
      made = data.ranges.map(({ start, count }) => {
        const geometry = new BufferGeometry()
        geometry.setAttribute('position', position).setAttribute('normal', normal).setAttribute('color', color)
        geometry.setIndex(index).setDrawRange(start, count)
        return geometry
      })
      setParts(made)
      onState('ready')
    }
    worker.onerror = () => onState('failed')
    return () => {
      worker.terminate()
      made.forEach((geometry) => geometry.dispose())
    }
  }, [onState])

  return parts.map((geometry, i) => (
    // 건물은 누를 일이 없으므로 마우스 검사에서 뺀다. (수가 많아 느려진다)
    <mesh key={geometry.uuid} geometry={geometry} raycast={() => null} frustumCulled={false}>
      <meshLambertMaterial
        ref={(material) => {
          materials.current[i] = material
        }}
        vertexColors
        onBeforeCompile={(shader) => addWindows(shader, night)}
      />
    </mesh>
  ))
}
