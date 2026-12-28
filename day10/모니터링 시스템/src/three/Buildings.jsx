import { useEffect, useState } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'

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

export default function Buildings({ night, onState }) {
  const [geometry, setGeometry] = useState(null)

  useEffect(() => {
    const worker = new Worker(new URL('./buildings.worker.js', import.meta.url), { type: 'module' })
    let made
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.failed) {
        onState('failed')
        return
      }
      made = new BufferGeometry()
      made.setAttribute('position', new BufferAttribute(data.position, 3))
      made.setAttribute('normal', new BufferAttribute(data.normal, 3, true))
      made.setAttribute('color', new BufferAttribute(data.color, 3, true))
      made.setIndex(new BufferAttribute(data.index, 1))
      setGeometry(made)
      onState('ready')
    }
    worker.onerror = () => onState('failed')
    return () => {
      worker.terminate()
      made?.dispose()
    }
  }, [onState])

  return (
    geometry && (
      // 건물은 누를 일이 없으므로 마우스 검사에서 뺀다. (수가 많아 느려진다)
      <mesh geometry={geometry} raycast={() => null}>
        <meshLambertMaterial vertexColors onBeforeCompile={(shader) => addWindows(shader, night)} />
      </mesh>
    )
  )
}
