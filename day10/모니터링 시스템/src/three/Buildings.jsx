import { useEffect, useMemo, useState } from 'react'
import { BufferAttribute, BufferGeometry, MathUtils, MeshLambertMaterial, Sphere, Vector3 } from 'three'
import { useFrame } from '@react-three/fiber'
import { getGlow } from '../lib/zones.js'

// 벽에 창문과 층 구분선을 그리고, 밤에는 창문에 불을 켠다.
// wall 값은 buildings.worker.js가 벽마다 넣어 둔 [창문 칸, 층, 외벽 종류 + 건물마다 다른 소수]
function addFacade(shader, night) {
  shader.uniforms.night = night
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 wall;\nvarying vec3 vWall;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = wall;')
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float night;
      varying vec3 vWall;
      float pick(vec2 cell) { return fract(sin(dot(mod(cell, 289.0), vec2(12.9898, 78.233))) * 43758.5453); }
      // 한 칸 안에서 창문이 있는 자리면 1. frame은 (왼쪽, 오른쪽, 아래, 위), blur는 가장자리를 부드럽게 하는 폭
      float getPane(vec2 cell, vec4 frame, vec2 blur) {
        vec2 inside = smoothstep(frame.xz - blur, frame.xz + blur, cell) * (1.0 - smoothstep(frame.yw - blur, frame.yw + blur, cell));
        return inside.x * inside.y;
      }`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float style = floor(vWall.z);
      float seed = fract(vWall.z) * 97.0;
      vec2 cellSize = fwidth(vWall.xy); // 화면의 점 하나가 창문 몇 칸인지
      vec4 frame = vec4(0.28, 0.72, 0.32, 0.76);           // 주택: 작은 창
      if (style == 1.0) frame = vec4(0.08, 0.92, 0.3, 0.84);  // 아파트: 넓은 베란다 창
      if (style == 2.0) frame = vec4(0.07, 0.93, 0.2, 0.9);   // 상가·사무실: 벽을 거의 채운 유리
      if (style == 3.0) frame = vec4(0.12, 0.88, 0.55, 0.8);  // 공장: 위쪽의 가로 창
      if (style > 0.5) {
        // 멀어서 창문이 점보다 작아지면, 지글거리지 않게 평균 밝기로 바꾼다.
        float detail = 1.0 - smoothstep(0.3, 0.8, max(cellSize.x, cellSize.y));
        float average = (frame.y - frame.x) * (frame.w - frame.z);
        float pane = mix(average, getPane(fract(vWall.xy), frame, cellSize * 0.5), detail);
        vec3 glass = mix(vec3(0.07, 0.11, 0.15), vec3(0.2, 0.29, 0.36), pick(floor(vWall.xy) + seed) * detail + 0.5 * (1.0 - detail));
        float slab = (1.0 - smoothstep(0.05, 0.05 + cellSize.y, fract(vWall.y))) * detail;
        diffuseColor.rgb *= 1.0 - 0.28 * slab;
        diffuseColor.rgb = mix(diffuseColor.rgb, glass * diffuse, pane * 0.78);
      }`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      diffuseColor.rgb *= 1.0 - 0.62 * night; // 불빛이 돋보이게 벽은 어둡게
      if (night > 0.01 && style > 0.5) {
        // 멀리서도 불빛이 보이도록, 여러 칸을 하나로 합쳐 점 세 개보다 작아지지 않게 한다.
        vec2 lamp = vWall.xy / exp2(max(vec2(0.0), ceil(log2(cellSize * 3.0))));
        float dice = pick(floor(lamp) + seed);
        float dark = style == 3.0 ? 0.92 : 0.66; // 공장은 불 켜진 창이 드물다
        vec3 warm = mix(vec3(1.0, 0.7, 0.34), vec3(1.0, 0.9, 0.7), fract(dice * 7.0));
        totalEmissiveRadiance += warm * getPane(fract(lamp), frame, vec2(0.02)) * step(dark, dice) * night;
      }`,
    )
}

// 휴대폰은 메모리가 적어 빈 동네를 채우는 건물 17만여 개를 넣지 않는다.
const WITH_MORE = Math.min(window.screen.width, window.screen.height) > 700

// 점은 모두 함께 쓰고, 그리는 범위만 묶음마다 다르다.
function makeParts({ position, normal, color, wall, index, ranges, isMore }) {
  const attributes = {
    position: new BufferAttribute(position, 3),
    normal: new BufferAttribute(normal, 3, true),
    color: new BufferAttribute(color, 3, true),
    wall: new BufferAttribute(wall, 3),
  }
  const order = new BufferAttribute(index, 1)
  return ranges.map(({ district, start, count, ends, center, radius }) => {
    const geometry = new BufferGeometry()
    for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute)
    geometry.setIndex(order).setDrawRange(start, count)
    geometry.boundingSphere = new Sphere(new Vector3(...center), radius)
    return { geometry, district, start, ends, isMore }
  })
}

// 멀리 있는 묶음은 작은 건물부터 빼고 그린다. 큰 건물은 늘 남는다. 멀리서는 점 하나보다 작아 거의 티가 나지 않는다.
const FULL = 6 // 이 거리(km)까지는 모두 그린다
const SHADOW = 3 // 이 거리(km)까지만 채운 집의 그림자를 만든다
function thinOut(parts, camera, shade) {
  for (const part of parts) {
    const { center, radius } = part.geometry.boundingSphere
    const distance = Math.max(0.1, camera.position.distanceTo(center) - radius)
    // 가까운 묶음부터, 땅보다 먼저 그린다. 뒤에 가려지는 곳은 색을 계산하지 않아도 되어 빨라진다.
    if (part.mesh) {
      part.mesh.renderOrder = distance - 1000
      part.mesh.receiveShadow = shade.on
    }
    const share = MathUtils.clamp((FULL / distance) ** 1.5, part.isMore ? 0.1 : 0.25, 1)
    part.geometry.setDrawRange(part.start, part.ends[Math.ceil(part.ends.length * share) - 1])
    if (part.mesh) part.mesh.castShadow = !part.isMore || distance < SHADOW
  }
}

// 대구의 건물. 구별로 재질이 달라 구 영역을 켜면 구마다 밝기가 따로 바뀐다.
//   zones: 구 영역을 켰는지,  selected: 고른 구의 순서 (없으면 -1)
export default function Buildings({ shade, night, onState, zones, selected }) {
  const [parts, setParts] = useState([])
  const [none, setNone] = useState(0) // 어느 구에도 들지 않는 건물의 번호. 구 번호는 0부터 none - 1까지
  const calm = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const materials = useMemo(
    () => Array.from({ length: none + 1 }, () => {
      const material = new MeshLambertMaterial({ vertexColors: true })
      material.onBeforeCompile = (shader) => addFacade(shader, night)
      return material
    }),
    [none, night],
  )
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])

  useFrame(({ clock, camera }, delta) => {
    thinOut(parts, camera, shade)
    materials.forEach((material, i) => {
      const light = zones && i < none ? 0.3 + 0.85 * getGlow(i, clock.elapsedTime, selected, calm) : 1
      material.color.setScalar(MathUtils.damp(material.color.r, light, 8, Math.min(delta, 0.05)))
    })
  })

  useEffect(() => {
    const worker = new Worker(new URL('./buildings.worker.js', import.meta.url), { type: 'module' })
    let made = []
    // 원래 지도의 건물이 먼저 오고, 빈 동네를 채우는 건물이 뒤이어 온다.
    worker.onmessage = ({ data }) => {
      if (data.done || data.failed) {
        worker.terminate()
        if (!made.length) onState('failed')
        return
      }
      made = [...made, ...makeParts(data)]
      setNone(data.none)
      setParts(made)
      onState('ready')
    }
    worker.onerror = () => made.length || onState('failed')
    worker.postMessage({ withMore: WITH_MORE })
    return () => {
      worker.terminate()
      made.forEach(({ geometry }) => geometry.dispose())
    }
  }, [onState])

  return parts.map((part) => (
    // 건물은 누를 일이 없으므로 마우스 검사에서 뺀다. (수가 많아 느려진다)
    <mesh
      key={part.geometry.uuid}
      ref={(mesh) => {
        if (mesh) part.mesh = mesh
      }}
      geometry={part.geometry}
      material={materials[part.district]}
      raycast={() => null}
      castShadow
      receiveShadow
    />
  ))
}
