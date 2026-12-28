import { useEffect, useRef } from 'react'
import { Color, MathUtils, Vector3 } from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { SUN_MODES, getSun } from '../lib/sun.js'

const SKY = { day: new Color('#2b414d'), night: new Color('#060b12'), dusk: new Color('#3d3238') }
const LIGHT = { day: new Color('#fff1da'), dusk: new Color('#ff9a55'), night: new Color('#8fb0e6') }
const spot = new Vector3()
const view = new Vector3()
const center = new Vector3()
const SHADOW_SIZE = window.innerWidth > 760 ? [4096, 4096] : [2048, 2048]
const SUN_DISTANCE = 30 // 그림자를 계산할 때 해를 놓는 거리(km)

// 그림자는 지금 보고 있는 곳 둘레만 계산한다. 넓이를 좁힐수록 가까이서 또렷하다.
function placeShadow(light, camera, sunSpot, day, memory) {
  camera.getWorldDirection(view)
  // 화면 가운데가 닿는 땅까지의 거리. 거의 수평으로 볼 때는 너무 멀어지지 않게 막는다.
  const distance = Math.min(camera.position.y / Math.max(0.12, -view.y), camera.position.y * 4 + 2)
  const { shadow } = light
  shadow.intensity = day * (1 - MathUtils.smoothstep(distance, 22, 34)) // 밤과 아주 먼 곳에서는 사라진다
  const reach = 1.4 ** Math.ceil(Math.log(MathUtils.clamp(distance * 0.9, 1.2, 14)) / Math.log(1.4))
  const cell = (reach * 2) / shadow.mapSize.x // 그림자 점 하나의 크기(km)
  // 움직일 때 가장자리가 떨리지 않도록 중심을 점 크기의 배수로 옮긴다.
  center.copy(camera.position).addScaledVector(view, distance).setY(0)
  center.set(Math.round(center.x / cell / 16) * cell * 16, 0, Math.round(center.z / cell / 16) * cell * 16)

  light.target.position.copy(center)
  light.target.updateMatrixWorld()
  light.position.copy(center).addScaledVector(sunSpot, SUN_DISTANCE)
  // 달라진 것이 있을 때만 다시 계산한다. 건물이 늦게 나타날 수 있어 0.5초마다 한 번은 계산한다.
  const key = `${reach} ${center.x} ${center.z} ${sunSpot.toArray().map((v) => v.toFixed(4))}`
  memory.wait -= 1
  if (shadow.intensity === 0 || (key === memory.key && memory.wait > 0)) return false
  memory.key = key
  memory.wait = 30
  if (shadow.camera.right !== reach) {
    Object.assign(shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: SUN_DISTANCE * 2 })
    shadow.camera.updateProjectionMatrix()
    shadow.normalBias = cell * 1.5
  }
  return true
}

// 대구 지도의 햇빛과 하늘색. 해의 높이에 따라 낮, 노을, 밤으로 바뀐다.
//   night : 밤의 정도(0~1)를 건물 재질에 알려주는 값 { value }
export default function Sky({ sky, shade, mode, active, night, cloudy, shadows }) {
  const light = useRef()
  const dome = useRef()
  const now = useRef({ time: 0, sun: getSun(), day: null })

  const sunSpot = useRef(new Vector3(-0.6, 0.7, -0.4).normalize())
  const memory = useRef({ key: '', wait: 0 })
  const gl = useThree((state) => state.gl)
  useEffect(() => {
    gl.shadowMap.autoUpdate = false // 필요할 때만 placeShadow가 다시 계산하게 한다
  }, [gl])

  useFrame(({ scene, camera }, delta) => {
    if (!active) return
    const state = now.current
    state.time -= delta
    if (state.time < 0) {
      state.sun = getSun() // 실제 해는 천천히 움직이므로 20초에 한 번만 계산한다
      state.time = 20
    }
    const sun = SUN_MODES[mode] ?? state.sun
    const target = MathUtils.smoothstep(sun.height, -7, 9)
    state.day = state.day === null ? target : MathUtils.damp(state.day, target, 2.5, Math.min(delta, 0.05))
    const { day } = state
    const dusk = mode === 'now' ? day * (1 - MathUtils.smoothstep(sun.height, 5, 16)) : 0
    night.value = 1 - day

    // 해가 낮거나 졌을 때도 건물 모양이 보이도록 빛은 26도보다 낮아지지 않는다. 그림자가 너무 길어지는 것도 막는다.
    const height = MathUtils.degToRad(Math.max(26, sun.height))
    const azimuth = MathUtils.degToRad(sun.azimuth)
    spot.set(Math.sin(azimuth) * Math.cos(height), Math.sin(height), -Math.cos(azimuth) * Math.cos(height))
    sunSpot.current.lerp(spot, 0.08).normalize()
    if (!shadows) light.current.position.copy(light.current.target.position).add(sunSpot.current)
    else if (placeShadow(light.current, camera, sunSpot.current, day * (cloudy ? 0.85 : 1), memory.current)) gl.shadowMap.needsUpdate = true
    shade.on = shadows && light.current.shadow.intensity > 0.01
    light.current.intensity = MathUtils.lerp(0.5, cloudy ? 2.5 : 3.3, day)
    light.current.color.lerpColors(LIGHT.night, LIGHT.day, day).lerp(LIGHT.dusk, dusk * 0.7)
    dome.current.intensity = MathUtils.lerp(0.75, cloudy ? 1.6 : 1.4, day) // 하늘빛이 약할수록 그림자가 진하다
    sky.value.lerpColors(SKY.night, SKY.day, day).lerp(SKY.dusk, dusk)
    scene.background?.copy(sky.value)
  })

  return (
    <>
      <hemisphereLight ref={dome} args={['#dfe9ee', '#2a3338', 1.5]} />
      <directionalLight key={shadows ? 'shadow' : 'plain'} ref={light} castShadow={shadows} shadow-mapSize={SHADOW_SIZE} />
    </>
  )
}
