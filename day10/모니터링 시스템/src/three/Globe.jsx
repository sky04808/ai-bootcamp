import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AdditiveBlending, BackSide, BufferGeometry, Color, Float32BufferAttribute, MathUtils, SRGBColorSpace, ShapeUtils, Vector2,
} from 'three'
import { useFrame } from '@react-three/fiber'
import { useCursor, useTexture } from '@react-three/drei'
import { EARTH_RADIUS, toGlobe } from '../lib/geo.js'
import KoreaModel from './KoreaModel.jsx'
import Stars from './Stars.jsx'

// 대한민국 영역을 지구 표면에 붙는 면으로 만든다.
function makeArea(feature, height) {
  const positions = []
  const indices = []
  for (const [ring] of feature.geometry.coordinates) {
    const start = positions.length / 3
    const outline = ring.slice(0, -1).map(([x, y]) => new Vector2(x, y))
    // 바깥 고리는 반시계 방향이어야 면이 앞을 본다.
    if (ShapeUtils.isClockWise(outline)) outline.reverse()
    outline.forEach((p) => positions.push(...toGlobe(p.x, p.y, height)))
    ShapeUtils.triangulateShape(outline, []).forEach((t) => indices.push(...t.map((i) => i + start)))
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  return geometry
}

// 카메라를 따라다니며 항상 화면의 왼쪽 위에서 비추는 햇빛
function Sun() {
  const light = useRef()
  useFrame(({ camera }) => light.current.position.set(-0.8, 0.8, 1.2).applyQuaternion(camera.quaternion))
  return <directionalLight ref={light} intensity={2.7} color="#fff6e6" />
}

function Earth({ stage }) {
  const mesh = useRef()
  // NASA Blue Marble 2004년 7월
  const texture = useTexture('/textures/earth-july.jpg', (loaded) => {
    loaded.colorSpace = SRGBColorSpace
    loaded.anisotropy = 16
  })
  useFrame(() => {
    mesh.current.material.opacity = 1 - MathUtils.smoothstep(stage.current.mix, 0.35, 0.95)
    mesh.current.visible = mesh.current.material.opacity > 0
  })
  return (
    <mesh ref={mesh} renderOrder={-2}>
      <sphereGeometry args={[EARTH_RADIUS, 256, 160]} />
      <meshLambertMaterial map={texture} transparent />
    </mesh>
  )
}

const HAZE = {
  uniforms: { fade: { value: 1 } },
  vertexShader: `
    varying float vEdge;
    void main() {
      vec4 view = modelViewMatrix * vec4(position, 1.0);
      vEdge = abs(dot(normalize(normalMatrix * normal), normalize(view.xyz)));
      gl_Position = projectionMatrix * view;
    }`,
  fragmentShader: `
    uniform float fade;
    varying float vEdge;
    void main() {
      // 지구 테두리에서 가장 밝고 바깥으로 갈수록 옅다.
      gl_FragColor = vec4(0.45, 0.68, 0.85, 1.0) * pow(min(vEdge / 0.3, 1.0), 2.5) * 0.6 * fade;
    }`,
}

const SPACE = new Color('#000000')
const ROOM = new Color('#101a21')

// 지구본과 한반도 모형.
//   stage.current.mix : 0이면 지구본, 1이면 한반도 모형. 카메라(CameraRig)가 이동하면서 바꾼다
export default function Globe({ data, stage, view, onEnterKorea, onEnterDaegu, onReady }) {
  const { korea, provinces } = data
  const land = useMemo(() => korea && makeArea(korea.features[0], 4), [korea])
  const haze = useRef()
  const landMaterial = useRef()
  const [hovered, setHovered] = useState(false)
  useCursor(hovered && view === 'globe')
  // 지구 사진을 다 받은 뒤에야 이 컴포넌트가 화면에 나온다. (App의 Suspense)
  useEffect(() => onReady(), [onReady])

  useFrame(({ scene }) => {
    const { mix } = stage.current
    scene.background?.lerpColors(SPACE, ROOM, mix)
    haze.current.uniforms.fade.value = 1 - MathUtils.smoothstep(mix, 0, 0.6)
    if (landMaterial.current) landMaterial.current.opacity = 0.35 * (1 - MathUtils.smoothstep(mix, 0, 0.3))
  })

  return (
    <>
      <ambientLight intensity={2.6} />
      <Sun />
      <Stars stage={stage} />
      <Earth stage={stage} />
      {/* 지구 가장자리의 옅은 대기 */}
      <mesh scale={1.045} renderOrder={-1} raycast={() => null}>
        <sphereGeometry args={[EARTH_RADIUS, 96, 64]} />
        <shaderMaterial ref={haze} args={[HAZE]} side={BackSide} blending={AdditiveBlending} transparent depthWrite={false} />
      </mesh>
      {land && (
        <mesh
          geometry={land}
          onClick={(event) => view === 'globe' && event.delta < 6 && onEnterKorea()}
          onPointerOver={() => setHovered(true)}
          onPointerOut={() => setHovered(false)}
        >
          <meshBasicMaterial ref={landMaterial} color="#87ceeb" transparent opacity={0.35} depthWrite={false} />
        </mesh>
      )}
      {provinces && <KoreaModel provinces={provinces} stage={stage} active={view === 'korea'} entering={view === 'daegu'} onEnterDaegu={onEnterDaegu} />}
    </>
  )
}
