import { useState } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import { useCursor } from '@react-three/drei'

const cache = new Map()

// 글자가 적힌 핀 그림을 만든다. 같은 핀은 한 번만 그린다.
function getPin(text, color, selected) {
  const key = `${text}|${color}|${selected}`
  if (cache.has(key)) return cache.get(key)
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 112
  const context = canvas.getContext('2d')
  context.fillStyle = selected ? '#ffffff' : '#101a21'
  context.beginPath()
  context.roundRect(6, 4, 116, 78, 20)
  context.moveTo(48, 80)
  context.lineTo(64, 110)
  context.lineTo(80, 80)
  context.fill()
  context.fillStyle = color
  context.beginPath()
  context.roundRect(13, 11, 102, 64, 14)
  context.fill()
  context.fillStyle = '#101a21'
  if (text === 'CCTV') {
    // 노란 테두리 안의 카메라 모양
    context.beginPath()
    context.roundRect(21, 19, 86, 48, 8)
    context.fill()
    context.fillStyle = '#ffffff'
    context.beginPath()
    context.roundRect(34, 27, 40, 32, 6)
    context.moveTo(78, 43)
    context.lineTo(96, 30)
    context.lineTo(96, 56)
    context.fill()
  } else {
    context.font = "700 40px 'Pretendard Variable', sans-serif"
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(text, 64, 45)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  cache.set(key, texture)
  return texture
}

// 지도 위의 핀들. 멀리서도 가까이서도 화면에서 같은 크기로 보인다.
export default function Pins({ pins, tab, selectedId, onSelect }) {
  const [hovered, setHovered] = useState(null)
  useCursor(hovered !== null)

  return pins.map(({ id, x, y, z, text, color }) => {
    const isSelected = id === selectedId
    // 지금 보는 종류의 핀은 크게, 나머지는 작게 보인다.
    const isActive = id.startsWith(`${tab}:`)
    let size = isActive ? 0.046 : 0.026
    if (text === 'CCTV') size = 0.034 // 수가 많아 조금 작게
    if (isSelected || id === hovered) size = 0.058
    return (
      <sprite
        key={id}
        position={[x, y + 0.04, z]}
        center={[0.5, 0]}
        scale={[size, size * 0.875, 1]}
        renderOrder={isSelected ? 4 : isActive ? 3 : 2}
        onClick={(event) => {
          event.stopPropagation()
          if (event.delta < 6) onSelect(id) // 지도를 끌다가 놓은 것은 누른 것으로 보지 않는다
        }}
        onPointerOver={(event) => {
          event.stopPropagation()
          setHovered(id)
        }}
        onPointerOut={() => setHovered(null)}
      >
        <spriteMaterial map={getPin(text, color, isSelected)} sizeAttenuation={false} depthTest={false} transparent />
      </sprite>
    )
  })
}
