import { useRef } from 'react'
import { Color, MathUtils, Vector3 } from 'three'
import { useFrame } from '@react-three/fiber'
import { SUN_MODES, getSun } from '../lib/sun.js'

const SKY = { day: new Color('#2b414d'), night: new Color('#060b12'), dusk: new Color('#3d3238') }
const LIGHT = { day: new Color('#fff1da'), dusk: new Color('#ff9a55'), night: new Color('#8fb0e6') }
const spot = new Vector3()
const color = new Color()

// 대구 지도의 햇빛과 하늘색. 해의 높이에 따라 낮, 노을, 밤으로 바뀐다.
//   night : 밤의 정도(0~1)를 건물 재질에 알려주는 값 { value }
export default function Sky({ mode, active, night, cloudy }) {
  const light = useRef()
  const dome = useRef()
  const now = useRef({ time: 0, sun: getSun(), day: null })

  useFrame(({ scene }, delta) => {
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

    // 해가 낮거나 졌을 때도 건물 모양이 보이도록 빛은 18도보다 낮아지지 않는다.
    const height = MathUtils.degToRad(Math.max(18, sun.height))
    const azimuth = MathUtils.degToRad(sun.azimuth)
    spot.set(Math.sin(azimuth) * Math.cos(height), Math.sin(height), -Math.cos(azimuth) * Math.cos(height))
    light.current.position.lerp(spot, 0.08)
    light.current.intensity = MathUtils.lerp(0.5, cloudy ? 1.7 : 2.9, day)
    light.current.color.lerpColors(LIGHT.night, LIGHT.day, day).lerp(LIGHT.dusk, dusk * 0.7)
    dome.current.intensity = MathUtils.lerp(0.75, cloudy ? 2 : 1.75, day)
    scene.background?.copy(color.lerpColors(SKY.night, SKY.day, day).lerp(SKY.dusk, dusk))
  })

  return (
    <>
      <hemisphereLight ref={dome} args={['#dfe9ee', '#2a3338', 1.5]} />
      <directionalLight ref={light} position={[-0.6, 0.7, -0.4]} />
    </>
  )
}
