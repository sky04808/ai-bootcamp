import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, Float32BufferAttribute,
  LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace,
} from 'three'
import { RAISE, toMap } from '../lib/geo.js'

const COLORS = {
  city: '#263842', forest: '#335f4c', park: '#548a64', water: '#3d7694',
}

function makeLand({ bounds, columns, rows, heights }) {
  const positions = new Float32Array(columns * rows * 3)
  const uvs = new Float32Array(columns * rows * 2)
  const indices = new Uint32Array((columns - 1) * (rows - 1) * 6)
  let n = 0
  for (let row = 0; row < rows; row += 1) {
    const v = row / (rows - 1)
    const lat = bounds.north - (bounds.north - bounds.south) * v
    for (let column = 0; column < columns; column += 1) {
      const u = column / (columns - 1)
      const lon = bounds.west + (bounds.east - bounds.west) * u
      const [x, z] = toMap(lon, lat)
      const i = row * columns + column
      positions.set([x, (heights[i] / 1000) * RAISE, z], i * 3)
      uvs.set([u, 1 - v], i * 2)
      if (row < rows - 1 && column < columns - 1) {
        indices.set([i, i + columns, i + 1, i + 1, i + columns, i + columns + 1], n)
        n += 6
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  return geometry
}

// 숲, 공원, 하천을 그림 한 장에 그려서 땅에 입힌다. 산의 굴곡을 그대로 따라간다.
function paintLand({ bounds }, map, districts) {
  const canvas = document.createElement('canvas')
  // 큰 화면에서는 가까이 가도 또렷하도록 크게 그린다. 휴대폰은 메모리가 적어 작게 그린다.
  const isBig = Math.min(window.screen.width, window.screen.height) > 700
  canvas.width = isBig ? 4096 : 2730
  canvas.height = isBig ? 6144 : 4096
  const context = canvas.getContext('2d')
  const trace = (points) =>
    points.forEach(([lon, lat], i) => {
      const x = ((lon - bounds.west) / (bounds.east - bounds.west)) * canvas.width
      const y = ((bounds.north - lat) / (bounds.north - bounds.south)) * canvas.height
      if (i) context.lineTo(x, y)
      else context.moveTo(x, y)
    })
  const fill = ({ type, coordinates }, color) => {
    context.fillStyle = color
    for (const polygon of type === 'Polygon' ? [coordinates] : coordinates) {
      context.beginPath()
      polygon.forEach(trace)
      context.fill('evenodd')
    }
  }
  context.fillStyle = COLORS.city
  context.fillRect(0, 0, canvas.width, canvas.height)
  for (const kind of ['forest', 'park', 'water']) {
    map.features.filter((f) => f.properties.kind === kind).forEach((f) => fill(f.geometry, COLORS[kind]))
  }
  context.strokeStyle = COLORS.water
  context.lineWidth = canvas.width / 1820
  for (const { properties, geometry } of map.features) {
    if (properties.kind !== 'river') continue
    context.beginPath()
    trace(geometry.coordinates)
    context.stroke()
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

// 대구 안은 흰색, 밖은 검은색인 작은 그림. 대구 밖을 조금 어둡게 해서 대구가 도드라지게 한다.
function paintInside({ bounds }, districts) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1536
  const context = canvas.getContext('2d')
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = context.strokeStyle = '#ffffff'
  context.beginPath()
  for (const { geometry } of districts.features) {
    for (const polygon of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
      polygon[0].forEach(([lon, lat], i) => {
        const x = ((lon - bounds.west) / (bounds.east - bounds.west)) * canvas.width
        const y = ((bounds.north - lat) / (bounds.north - bounds.south)) * canvas.height
        if (i) context.lineTo(x, y)
        else context.moveTo(x, y)
      })
    }
  }
  context.fill()
  context.stroke() // 구와 구 사이의 가는 틈을 메운다
  return new CanvasTexture(canvas)
}

// 촘촘한 지형에서 구한 빛의 방향(R, G)과 음영(B)을 담은 그림
function makeRelief({ data, width, height }) {
  const texture = new DataTexture(data, width, height)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

// 땅 재질에 산의 굴곡, 골짜기 음영, 숲의 결을 더한다.
function addRelief(shader, relief, night, sky, inside) {
  shader.uniforms.night = night
  shader.uniforms.sky = sky
  shader.uniforms.inside = { value: inside }
  shader.uniforms.forest = { value: new Color(COLORS.forest) }
  shader.uniforms.relief = { value: relief }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;\nvarying vec2 vPlace;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;\nvPlace = vec2(uv.x, 1.0 - uv.y);')
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform sampler2D relief;
      uniform float night;
      uniform vec3 sky;
      uniform vec3 forest;
      uniform sampler2D inside;
      varying vec3 vSpot;
      varying vec2 vPlace;
      float dice(vec2 p) { return fract(sin(dot(mod(p, 289.0), vec2(12.9898, 78.233))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = smoothstep(0.0, 1.0, fract(p));
        return mix(mix(dice(i), dice(i + vec2(1.0, 0.0)), f.x),
                   mix(dice(i + vec2(0.0, 1.0)), dice(i + vec2(1.0, 1.0)), f.x), f.y) - 0.5;
      }
      // 무늬가 점보다 작아지는 먼 곳에서는 지글거리지 않게 무늬를 없앤다.
      float grain(vec2 p) { return noise(p) * (1.0 - smoothstep(0.25, 0.7, max(fwidth(p.x), fwidth(p.y)))); }`,
    )
    .replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      vec3 bump = texture2D(relief, vPlace).rgb * 2.0 - 1.0;
      float isWater = smoothstep(0.1, 0.2, diffuseColor.b - diffuseColor.r);
      // 숲으로 등록되지 않은 산도 비탈이 가파르면 숲으로 칠한다.
      float steep = smoothstep(0.24, 0.42, length(bump.xy)) * (1.0 - isWater);
      diffuseColor.rgb = mix(diffuseColor.rgb, forest, steep * (1.0 - smoothstep(0.0, 0.012, diffuseColor.g - diffuseColor.b)));
      float isGreen = smoothstep(0.0, 0.012, diffuseColor.g - diffuseColor.b);
      // 낮에는 도시 바닥을 밝게 해서 건물 그림자가 보이게 한다.
      diffuseColor.rgb *= 1.0 + 1.1 * (1.0 - night) * (1.0 - isGreen) * (1.0 - isWater);
      vec3 slope = vec3(bump.x, sqrt(max(0.05, 1.0 - dot(bump.xy, bump.xy))), bump.y);
      slope = normalize(mix(slope, vec3(0.0, 1.0, 0.0), isWater)); // 물은 평평하게
      float height = smoothstep(0.3, 2.2, vSpot.y); // 해발 150m ~ 1100m
      float trees = grain(vSpot.xz * 9.0) * 0.35 + grain(vSpot.xz * 38.0) * 0.45 + grain(vSpot.xz * 110.0) * 0.4;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.5, 1.28, 1.05), height * isGreen); // 높은 산은 색이 옅다
      diffuseColor.rgb *= 1.0 + trees * isGreen;
      diffuseColor.rgb *= mix(0.62, 1.0, texture2D(inside, vec2(vPlace.x, 1.0 - vPlace.y)).r); // 대구 밖은 조금 어둡게
      diffuseColor.rgb *= mix(clamp(1.0 + bump.z * 0.75, 0.4, 1.6), 1.0, isWater);`,
    )
    .replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize(mat3(viewMatrix) * slope);',
    )
    .replace(
      '#include <opaque_fragment>',
      `// 지도의 끝이 칼로 자른 듯 보이지 않게 하늘색으로 녹인다.
      vec2 edge = min(vPlace, 1.0 - vPlace) * vec2(1.0, 1.5); // 세로가 1.5배 길다
      outgoingLight = mix(sky, outgoingLight, smoothstep(0.0, 0.07, min(edge.x, edge.y)));
      #include <opaque_fragment>`,
    )
}

// 구·군 경계선. 산을 뚫고 들어가지 않도록 촘촘히 나눠 땅 위에 얹는다.
function makeBorder(districts, ground) {
  const points = []
  for (const { geometry } of districts.features) {
    for (const [ring] of geometry.coordinates) {
      for (let i = 1; i < ring.length; i += 1) {
        const [a, b] = [ring[i - 1], ring[i]]
        const parts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.0006)
        const at = (t) => {
          const lon = a[0] + (b[0] - a[0]) * t
          const lat = a[1] + (b[1] - a[1]) * t
          const [x, z] = toMap(lon, lat)
          return [x, ground(lon, lat) + 0.03, z]
        }
        for (let k = 0; k < parts; k += 1) points.push(...at(k / parts), ...at((k + 1) / parts))
      }
    }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3))
}

export default function Land({ shade, terrain, map, districts, showBorder, night, sky }) {
  const land = useMemo(() => makeLand(terrain), [terrain])
  const border = useMemo(() => makeBorder(districts, terrain.ground), [districts, terrain])
  const texture = useMemo(() => map && paintLand(terrain, map, districts), [terrain, map, districts])
  const inside = useMemo(() => paintInside(terrain, districts), [terrain, districts])
  const relief = useMemo(() => makeRelief(terrain.relief), [terrain])
  const mesh = useRef()
  useEffect(() => () => texture?.dispose(), [texture])
  useFrame(() => {
    mesh.current.receiveShadow = shade.on
  })

  return (
    <>
      <mesh ref={mesh} geometry={land} raycast={() => null}>
        {/* 그림이 준비되면 재질을 새로 만든다 */}
        <meshLambertMaterial
          key={texture ? 'painted' : 'plain'}
          map={texture}
          color={texture ? '#ffffff' : COLORS.city}
          onBeforeCompile={(shader) => addRelief(shader, relief, night, sky, inside)}
        />
      </mesh>
      <lineSegments geometry={border} visible={showBorder} raycast={() => null}>
        <lineBasicMaterial color="#f3efe4" transparent opacity={0.5} />
      </lineSegments>
    </>
  )
}
