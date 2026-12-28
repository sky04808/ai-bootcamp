import { MathUtils, Vector3 } from 'three'
import { useFrame } from '@react-three/fiber'
import { EARTH_RADIUS } from '../lib/geo.js'

const point = new Vector3()
const sizes = new WeakMap() // 이름표마다 한 번만 잰 [가로, 세로] 크기

// 화면에 놓인 이름표를 3D 위치에 맞춰 옮긴다.
//   box   : 이름표들을 담은 화면 요소의 ref
//   labels: 이름표와 같은 순서의 { spot, reach }. spot은 3D 위치(대한민국 화면에서는 한반도 모형 안의 위치),
//           reach는 이보다 멀면 숨기는 거리(km)
export default function LabelTracker({ box, labels, scene, view, stage }) {
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld()
    const isGlobe = scene === 'globe' && view === 'globe'
    const model = scene === 'globe' && view !== 'globe' ? stage.current.frame : null
    model?.updateWorldMatrix(true, false)
    // 지구본의 이름표는 모형이 나오면 사라지고, 시도 이름표는 모형이 다 올라올 때 나타난다.
    const { mix } = stage.current
    let opacity = 1
    if (isGlobe) opacity = 1 - MathUtils.smoothstep(mix, 0, 0.4)
    else if (model) opacity = MathUtils.smoothstep(mix, 0.7, 1)
    if (box.current) box.current.style.opacity = opacity
    const placed = [] // 대구 지도에서 이미 놓인 이름표의 자리
    labels.forEach(({ spot, reach }, i) => {
      const label = box.current?.children[i]
      if (!label) return
      // 지구 뒤쪽이나 카메라 뒤에 있으면 숨긴다.
      const isBehindEarth = isGlobe && spot.dot(camera.position) < EARTH_RADIUS ** 2 * 1.05
      const isFar = reach && camera.position.distanceTo(spot) > reach
      point.copy(spot)
      if (model) point.applyMatrix4(model.matrixWorld)
      point.project(camera)
      let isHidden = isFar || isBehindEarth || point.z > 1 || Math.abs(point.x) > 1.1 || Math.abs(point.y) > 1.1
      const x = ((point.x + 1) / 2) * size.width
      const y = ((1 - point.y) / 2) * size.height
      if (scene === 'city' && size.width <= 760 && y < 72) isHidden = true // 휴대폰에서는 위쪽 메뉴와 겹치지 않게 한다
      if (scene === 'city' && !isHidden) {
        if (!sizes.has(label)) sizes.set(label, [label.offsetWidth, label.offsetHeight])
        const [width, height] = sizes.get(label)
        isHidden = placed.some((other) => Math.abs(other.x - x) < (other.width + width) / 2 && Math.abs(other.y - y) < (other.height + height) / 2)
        if (!isHidden) placed.push({ x, y, width, height })
      }
      label.style.visibility = isHidden ? 'hidden' : 'visible'
      if (isHidden) return
      label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
    })
  })
  return null
}
