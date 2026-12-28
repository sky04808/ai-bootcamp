import { useEffect, useMemo, useState } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import { useThree } from '@react-three/fiber'
import { EYE_Y, getLayout, SPACING, WALL_Z } from './room.js'
import { VIEWS } from './views.js'

const TITLE_FONT = '800 100px "Pretendard ExtraBold", "Malgun Gothic", sans-serif'
const BODY_FONT = '500 100px Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
const MAX_CANVAS = 4096

// 너비를 넘지 않도록 띄어쓰기에서 줄을 바꾼다.
function wrap(context, text, maxWidth) {
  const lines = []
  let line = ''
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word
    if (line && context.measureText(longer).width > maxWidth) {
      lines.push(line)
      line = word
    } else {
      line = longer
    }
  }
  return [...lines, line]
}

// 글자를 캔버스에 그려서 벽에 붙일 그림으로 만든다. size와 maxWidth는 3D 공간의 길이다.
function drawText({ text, font, size, maxWidth, lineHeight, spacing, color, sharpness }) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  const unit = 100 / size // 100px 글자를 기준으로 재면 3D 길이 1이 몇 px인지
  const setFont = () => {
    context.font = font
    context.letterSpacing = `${spacing * 100}px`
    context.textBaseline = 'middle'
    context.fillStyle = color
  }
  setFont()
  const lines = wrap(context, text, maxWidth * unit)
  const textWidth = Math.max(...lines.map((line) => context.measureText(line).width))
  const boxWidth = textWidth + 20
  const boxHeight = lines.length * lineHeight * 100

  const scale = Math.min(sharpness / unit, MAX_CANVAS / boxWidth, MAX_CANVAS / boxHeight)
  canvas.width = Math.ceil(boxWidth * scale)
  canvas.height = Math.ceil(boxHeight * scale)
  context.scale(scale, scale)
  setFont() // 캔버스 크기를 바꾸면 설정이 지워져서 다시 정한다
  lines.forEach((line, i) => context.fillText(line, 0, (i + 0.5) * lineHeight * 100))

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 16
  return { texture, width: boxWidth / unit, height: boxHeight / unit }
}

// 글자 그림 한 장. x, y는 왼쪽 위 모서리의 위치
function Label({ label, x, y }) {
  return (
    <mesh position={[x + label.width / 2, y - label.height / 2, WALL_Z + 0.02]}>
      <planeGeometry args={[label.width, label.height]} />
      <meshBasicMaterial map={label.texture} transparent toneMapped={false} />
    </mesh>
  )
}

function StationText({ section, placement, startX, layout, dpr }) {
  const { isWide, visibleWidth, visibleHeight, pixelsPerUnit } = layout
  const isTop = placement === 'top'

  const { title, body } = useMemo(() => {
    const narrowWidth = Math.min(visibleWidth * 0.88, 8)
    const sharpness = pixelsPerUnit * dpr * 1.5
    let titleSize = isTop ? 1.58 : 0.9
    let titleWidth = isTop ? 11 : 4.9
    let bodyWidth = isTop ? 2.5 : 3.7
    if (!isWide) {
      titleSize = Math.min(narrowWidth * (isTop ? 0.2 : 0.15), isTop ? 1.1 : 0.8)
      titleWidth = narrowWidth
      bodyWidth = narrowWidth
    }
    return {
      title: drawText({
        text: section.title, font: TITLE_FONT, size: titleSize, maxWidth: titleWidth,
        lineHeight: 1.14, spacing: -0.025, color: '#0b0c0f', sharpness,
      }),
      body: drawText({
        // 화면이 작아도 글자가 13px보다 작아지지 않게 한다.
        text: section.body, font: BODY_FONT, size: Math.max(0.19, 13 / pixelsPerUnit),
        maxWidth: bodyWidth, lineHeight: 1.6, spacing: -0.01, color: '#454b58', sharpness,
      }),
    }
  }, [section, isTop, isWide, visibleWidth, pixelsPerUnit, dpr])

  useEffect(
    () => () => {
      title.texture.dispose()
      body.texture.dispose()
    },
    [title, body],
  )

  let x
  let top
  if (!isWide) {
    // 좁은 화면: 제품 위에 쌓는다. 아래쪽 끝을 맞춘다.
    x = -Math.min(visibleWidth * 0.88, 8) / 2
    top = 1.35 + body.height + 0.15 + title.height
  } else if (isTop) {
    x = startX ?? -title.width / 2
    // 화면이 낮아도 위쪽 메뉴(약 66px)와 겹치지 않게 한다.
    top = Math.min(3.45, EYE_Y + visibleHeight / 2 - 66 / pixelsPerUnit)
  } else {
    x = -5.2
    top = 1.1 + (title.height + body.height) / 2
  }

  return (
    <>
      <Label label={title} x={x} y={top} />
      <Label label={body} x={x + 0.04} y={top - title.height - 0.15} />
    </>
  )
}

// 섹션마다 벽에 붙는 큰 글자
export default function WallText({ sections }) {
  const size = useThree((state) => state.size)
  const dpr = useThree((state) => state.viewport.dpr)
  const layout = useMemo(() => getLayout(size), [size])
  const [isFontReady, setIsFontReady] = useState(false)

  // 글꼴을 받은 다음에 그린다. 받지 못하면 기본 글꼴로 그린다.
  useEffect(() => {
    let isActive = true
    document.fonts
      .load(TITLE_FONT, '가')
      .catch(() => {})
      .then(() => isActive && setIsFontReady(true))
    return () => {
      isActive = false
    }
  }, [])

  if (!isFontReady) return null
  return sections.map((section, index) => (
    <group key={section.id} position-x={index * SPACING}>
      <StationText
        section={section}
        placement={VIEWS[index].text}
        startX={VIEWS[index].textX}
        layout={layout}
        dpr={dpr}
      />
    </group>
  ))
}
