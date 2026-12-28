import { useEffect, useMemo } from 'react'
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { MeshReflectorMaterial } from '@react-three/drei'
import { FLOOR_Y, SPACING, WALL_Z } from './room.js'
import { SECTIONS } from './sections.js'

const WALL_HEIGHT = 16
const REPEAT = SECTIONS.length + 4 // 양 끝에 벽이 끊겨 보이지 않도록 넉넉하게 잇는다
const LENGTH = SPACING * REPEAT
const CENTER_X = (SPACING * (SECTIONS.length - 1)) / 2

// 캔버스에 그린 그림을 3D 표면에 붙일 수 있게 만든다.
function makeTexture(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.anisotropy = 8
  return texture
}

// 벽 한 칸: 천장 조명이 자리마다 하얗게 떨어지고, 그 사이는 아주 옅은 회색
function drawWall(context, width, height) {
  context.fillStyle = '#f0f1f3'
  context.fillRect(0, 0, width, height)
  context.save()
  context.translate(width / 2, height * 0.62)
  context.scale(1, 1.5)
  const light = context.createRadialGradient(0, 0, 0, 0, 0, width * 0.5)
  light.addColorStop(0, '#ffffff')
  light.addColorStop(0.62, '#ffffff')
  light.addColorStop(1, 'rgb(255 255 255 / 0)')
  context.fillStyle = light
  context.fillRect(-width, -height, width * 2, height * 2)
  context.restore()

  // 옅은 그러데이션에 줄무늬가 생기지 않도록 아주 작은 얼룩을 섞는다.
  const image = context.getImageData(0, 0, width, height)
  for (let i = 0; i < image.data.length; i += 4) {
    const noise = Math.random() * 3 - 1.5
    for (let c = 0; c < 3; c += 1) image.data[i + c] += noise
  }
  context.putImageData(image, 0, 0)
}

// 바닥 한 칸: 흰 마루의 옅은 이음선
function drawFloor(context, width, height) {
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#d3d7dd'
  const rows = 4
  for (let row = 0; row < rows; row += 1) {
    const y = (row * height) / rows
    context.fillRect(0, y, width, 2)
    context.fillRect(((row * 0.37) % 1) * width, y, 2, height / rows)
  }
}

// 물체 아래의 부드러운 그림자
function drawShadow(context, width) {
  const half = width / 2
  const shade = context.createRadialGradient(half, half, 0, half, half, half)
  shade.addColorStop(0, 'rgb(20 23 31 / 0.34)')
  shade.addColorStop(0.45, 'rgb(20 23 31 / 0.12)')
  shade.addColorStop(1, 'rgb(20 23 31 / 0)')
  context.fillStyle = shade
  context.fillRect(0, 0, width, width)
}

// 조명이 반짝이는 부분은 흰색보다 훨씬 밝게 계산되어, 바닥에 비치면 하얗게 타 보인다.
// 바닥에 비친 밝기가 흰색을 넘지 않도록 재질의 계산식을 한 군데 바꾼다.
function softenReflection(material) {
  if (!material) return
  const original = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    original.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      'newMerge.rgb * mixStrength',
      'min(newMerge.rgb, vec3(1.0)) * mixStrength',
    )
  }
}

function SoftShadow({ texture, x, z, size }) {
  return (
    <mesh position={[x, FLOOR_Y + 0.008, z]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

// 흰 벽과 반짝이는 흰 바닥, 자리 사이에 놓인 조형물
export default function Gallery() {
  const textures = useMemo(() => {
    const wall = makeTexture(768, 1024, drawWall)
    wall.repeat.set(REPEAT, 1)
    const floor = makeTexture(1024, 512, drawFloor)
    floor.repeat.set(REPEAT * 2, 5)
    return { wall, floor, shadow: makeTexture(256, 256, drawShadow) }
  }, [])
  useEffect(() => () => Object.values(textures).forEach((texture) => texture.dispose()), [textures])

  return (
    <>
      <mesh position={[CENTER_X, FLOOR_Y + WALL_HEIGHT / 2, WALL_Z]}>
        <planeGeometry args={[LENGTH, WALL_HEIGHT]} />
        <meshBasicMaterial map={textures.wall} toneMapped={false} />
      </mesh>

      {/* 벽과 바닥이 만나는 곳의 옅은 선 */}
      <mesh position={[CENTER_X, FLOOR_Y + 0.0125, WALL_Z + 0.0125]}>
        <boxGeometry args={[LENGTH, 0.025, 0.025]} />
        <meshBasicMaterial color="#cdd1d7" toneMapped={false} />
      </mesh>

      {/* 바닥: 위에 있는 글자와 제품이 옅게 비친다. */}
      <mesh position={[CENTER_X, FLOOR_Y, WALL_Z + 10]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[LENGTH, 20]} />
        <MeshReflectorMaterial
          map={textures.floor}
          color="#b6b6b6" // 조명을 받으면 거의 흰색이 되는 값
          ref={softenReflection}
          resolution={1024}
          mixStrength={0.32}
          mirror={0.65}
          roughness={1}
          envMapIntensity={0}
          toneMapped={false}
        />
      </mesh>

      {/* 첫 번째와 두 번째 자리 사이: 반짝이는 흰 도자기 공 */}
      <mesh position={[SPACING * 0.5 - 0.3, FLOOR_Y + 0.75, -0.7]}>
        <sphereGeometry args={[0.75, 64, 48]} />
        <meshStandardMaterial color="#ffffff" metalness={0} roughness={0.22} />
      </mesh>
      <SoftShadow texture={textures.shadow} x={SPACING * 0.5 - 0.3} z={-0.7} size={2.4} />
      <mesh position={[SPACING * 0.5 + 1, FLOOR_Y + 0.42, -0.2]}>
        <sphereGeometry args={[0.42, 48, 32]} />
        <meshStandardMaterial color="#ffffff" metalness={0} roughness={0.22} />
      </mesh>
      <SoftShadow texture={textures.shadow} x={SPACING * 0.5 + 1} z={-0.2} size={1.4} />

      {/* 세 번째와 네 번째 자리 사이: 모서리로 선 검은 상자 */}
      <mesh position={[SPACING * 2.5, FLOOR_Y + 1.02, -0.8]} rotation={[0.62, 0.5, 0.5]}>
        <boxGeometry args={[1.2, 1.2, 1.2]} />
        <meshStandardMaterial color="#15171c" metalness={0.6} roughness={0.12} />
      </mesh>
      <SoftShadow texture={textures.shadow} x={SPACING * 2.5} z={-0.8} size={2.2} />
    </>
  )
}
