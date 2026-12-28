import { useEffect, useRef } from 'react'
import { MathUtils, Vector3 } from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { MapControls } from '@react-three/drei'
import { EARTH_KM, KOREA, toGlobe, toMap } from '../lib/geo.js'

// 지구본에서의 카메라 위치. height는 땅까지의 거리(km), tilt는 비스듬히 내려다보는 각도
const GLOBE_POSES = {
  globe: { lon: 127.8, lat: 36.2, height: 15500, tilt: 0 }, // 대한민국이 정면 가운데
  korea: { ...KOREA, height: 850, tilt: 32 }, // 판의 두께가 보이도록 남쪽에서 본다
}
// 휠로 다가가고 물러날 수 있는 범위
const ZOOM = { globe: { min: 700, max: 26000 }, korea: { min: 350, max: 1500 } }
// 한반도 모형을 돌릴 수 있는 각도. 뒤집히지 않는 범위에서만 돌아간다
const SPIN = { yaw: 50, up: 26, down: -24, speed: 0.22 }
const TURN_SPEED = 0.14 // 확대하지 않았을 때 1픽셀을 끌면 도는 각도

// 지구본과 대구 지도를 바꾸는 지점. 두 화면 모두 같은 곳을 같은 높이에서 내려다본다.
const SWAP = { lon: 128.625, lat: 35.965, height: 150, tilt: 0 }
const [SWAP_X, SWAP_Z] = toMap(SWAP.lon, SWAP.lat)

// 대구에 도착하는 자리. 도심을 10km 떨어진 곳에서 45도로 내려다본다.
const [HOME_X, HOME_Z] = toMap(128.588, 35.843)
const HOME_SIDE = 10 * Math.SQRT1_2
const HOME = { position: new Vector3(HOME_X, HOME_SIDE, HOME_Z + HOME_SIDE), target: new Vector3(HOME_X, 0, HOME_Z) }
// CCTV를 켰을 때 대구 전체를 보는 자리. 평소보다 20km 넘게 더 높다.
const [WIDE_X, WIDE_Z] = toMap(128.6, 35.95)
const WIDE = { position: new Vector3(WIDE_X, 34, WIDE_Z + 27), target: new Vector3(WIDE_X, 0, WIDE_Z) }
const TOP = { position: new Vector3(SWAP_X, SWAP.height, SWAP_Z + 0.4), target: new Vector3(SWAP_X, 0, SWAP_Z) }

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
// 두 화면을 이어서 날아갈 때 쓴다. 앞은 점점 빠르게, 뒤는 점점 느리게 움직여 중간에 멈칫하지 않는다.
const speedUp = (t) => t ** 2
const slowDown = (t) => 1 - (1 - t) ** 3
const direction = new Vector3()
const ground = new Vector3()
const sky = new Vector3()
const north = new Vector3()

// 카메라를 맡는다. view가 바뀌면 지구본 ↔ 대한민국 ↔ 대구로 이동한다.
//   showInfo: 정보 창이 펼쳐져 있는지. 창이 가리는 만큼 지도의 중심을 옮긴다
//   trip    : 위치 버튼을 누른 횟수. 같은 곳을 다시 눌러도 그 자리로 돌아가게 한다
//   scene   : 지금 보이는 3D 화면. 'globe' 또는 'city'
//   focus   : 대구 지도에서 다가갈 위치와 거리(km), 걸리는 시간(초) { x, y, z, distance, seconds }
//             또는 { pose }. 'wide'는 대구 전체, 'back'은 wide로 가기 전에 보던 자리
//   stage   : 지구본과 한반도 모형이 함께 보는 값 { mix, yaw, pitch }
//   veil    : 두 화면이 바뀌는 순간을 가리는 옅은 막 (화면 요소의 ref)
export default function CameraRig({ showInfo, view, trip, scene, onScene, focus, onMoving, stage, veil }) {
  const controls = useRef()
  const gl = useThree((state) => state.gl)
  const pose = useRef({ ...GLOBE_POSES.globe })
  const city = useRef({ position: TOP.position.clone(), target: TOP.target.clone() })
  const move = useRef(null) // 진행 중인 이동. { time, seconds, step, done }
  const zoomTo = useRef(GLOBE_POSES.globe.height) // 휠로 정한 높이. 카메라가 부드럽게 따라간다
  const shift = useRef({ x: 0, y: 0 }) // 정보 창을 피해 화면의 중심을 옮긴 정도
  const sceneRef = useRef(scene)
  const before = useRef(null) // 대구 전체를 보기 전의 자리 { position, target }

  useEffect(() => {
    if (!trip) return // 첫 화면은 이미 제자리다
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const start = (seconds, step, done, curve = ease) => {
      move.current = { time: 0, seconds: calm ? 0.01 : seconds, step, done, curve }
      onMoving(true)
    }
    const finish = () => {
      move.current = null
      onMoving(false)
    }
    const switchTo = (name) => {
      sceneRef.current = name
      onScene(name)
    }
    // mix는 도착했을 때의 모습. 0이면 지구본, 1이면 한반도 모형
    const flyGlobe = (to, seconds, mix, done, curve) => {
      const from = { ...pose.current }
      const before = { ...stage.current }
      // 지구를 반 바퀴 넘게 돌지 않도록 가까운 쪽으로 간다.
      const turn = MathUtils.euclideanModulo(to.lon - from.lon + 180, 360) - 180
      start(
        seconds,
        (t) => {
          pose.current = {
            lon: from.lon + turn * t,
            lat: MathUtils.lerp(from.lat, to.lat, t),
            // 높이는 비율로 줄여야 빠르기가 고르게 느껴진다.
            height: from.height * (to.height / from.height) ** t,
            tilt: MathUtils.lerp(from.tilt, to.tilt, t),
          }
          stage.current.mix = MathUtils.lerp(before.mix, mix, t)
          // 돌려 둔 모형은 먼저 제자리로 돌아와서 지구본과 다시 겹친다.
          const back = 1 - Math.min(1, t * 2.5)
          stage.current.yaw = before.yaw * back
          stage.current.pitch = before.pitch * back
          zoomTo.current = pose.current.height
        },
        done,
        curve,
      )
    }
    const flyCity = (to, seconds, done, curve) => {
      const position = city.current.position.clone()
      const target = city.current.target.clone()
      start(
        seconds,
        (t) => {
          city.current.position.lerpVectors(position, to.position, t)
          city.current.target.lerpVectors(target, to.target, t)
        },
        done,
        curve,
      )
    }

    if (view === 'daegu') {
      if (sceneRef.current === 'city') flyCity(HOME, 2, finish)
      else {
        // 한반도에서는 모두 2초, 멀리 있는 지구본에서는 3초 걸린다.
        const isFar = pose.current.height > ZOOM.korea.max
        flyGlobe(SWAP, isFar ? 1.9 : 0.9, Math.round(stage.current.mix), () => {
          city.current = { position: TOP.position.clone(), target: TOP.target.clone() }
          switchTo('city')
          flyCity(HOME, 1.1, finish, slowDown)
        }, speedUp)
      }
    } else if (sceneRef.current === 'city') {
      flyCity(TOP, 2, () => {
        pose.current = { ...SWAP }
        stage.current.mix = view === 'korea' ? 1 : 0
        switchTo('globe')
        flyGlobe(GLOBE_POSES[view], 2.4, stage.current.mix, finish)
      })
    } else {
      flyGlobe(GLOBE_POSES[view], 2, view === 'korea' ? 1 : 0, finish)
    }
  }, [view, trip, onScene, onMoving, stage])

  // 목록이나 지도에서 고른 곳으로 다가간다. 보고 있던 방향은 유지한다.
  useEffect(() => {
    if (!focus || sceneRef.current !== 'city') return
    const { position, target } = city.current
    let to
    let toPosition
    if (focus.pose) {
      if (focus.save) before.current = { position: position.clone(), target: target.clone() }
      const spot = focus.pose === 'wide' ? WIDE : (before.current ?? HOME)
      to = spot.target.clone()
      toPosition = spot.position.clone()
    } else {
      to = new Vector3(focus.x, focus.y, focus.z)
      const back = position.clone().sub(target).setY(0).normalize().multiplyScalar(focus.distance * 0.84)
      toPosition = to.clone().add(back).setY(focus.y + focus.distance * 0.55)
    }
    const fromPosition = position.clone()
    const fromTarget = target.clone()
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    move.current = {
      time: 0,
      seconds: calm ? 0.01 : focus.seconds,
      curve: ease,
      step: (t) => {
        position.lerpVectors(fromPosition, toPosition, t)
        target.lerpVectors(fromTarget, to, t)
      },
      done: () => {
        move.current = null
        onMoving(false)
      },
    }
    onMoving(true)
  }, [focus, onMoving])

  // 지구본이나 한반도 모형 돌리기(끌기)와 확대(휠, 두 손가락)
  useEffect(() => {
    const canvas = gl.domElement
    const fingers = new Map()
    const canTurn = () => sceneRef.current === 'globe' && view !== 'daegu' && !move.current
    const zoom = (ratio) => {
      zoomTo.current = MathUtils.clamp(zoomTo.current * ratio, ZOOM[view].min, ZOOM[view].max)
    }
    const spread = () => {
      const [a, b] = [...fingers.values()]
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    const down = (event) => {
      if (canTurn()) fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    }
    const slide = (event) => {
      const before = fingers.get(event.pointerId)
      if (!before || !canTurn()) return
      const gap = fingers.size === 2 ? spread() : 0
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (gap) {
        zoom(gap / Math.max(1, spread()))
        return
      }
      const [dx, dy] = [event.clientX - before.x, event.clientY - before.y]
      if (view === 'korea') {
        const now = stage.current
        now.yaw = MathUtils.clamp(now.yaw + dx * SPIN.speed, -SPIN.yaw, SPIN.yaw)
        now.pitch = MathUtils.clamp(now.pitch + dy * SPIN.speed, SPIN.down, SPIN.up)
        return
      }
      // 확대한 배율에 반비례해서 느려진다. 2배로 확대하면 절반만 돈다.
      const scale = GLOBE_POSES.globe.height / pose.current.height
      const speed = TURN_SPEED / scale
      const wide = Math.cos(MathUtils.degToRad(pose.current.lat)) // 극지방에 가까울수록 경도 간격이 좁다
      pose.current.lon -= (dx * speed) / wide
      pose.current.lat = MathUtils.clamp(pose.current.lat + dy * speed, -75, 75)
    }
    const up = (event) => fingers.delete(event.pointerId)
    const wheel = (event) => {
      if (!canTurn()) return
      event.preventDefault()
      const pixels = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY
      zoom(Math.exp(MathUtils.clamp(pixels, -200, 200) * 0.0014))
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('pointermove', slide)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('wheel', wheel)
      window.removeEventListener('pointermove', slide)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [gl, view, stage])

  useFrame(({ camera, size }, delta) => {
    const seconds = Math.min(delta, 0.05)
    if (move.current) {
      const now = move.current
      now.time += seconds
      const t = Math.min(1, now.time / now.seconds)
      now.step(now.curve(t))
      if (t === 1) now.done()
    } else {
      pose.current.height = MathUtils.damp(pose.current.height, zoomTo.current, 9, seconds)
    }

    const isCity = sceneRef.current === 'city'
    // 패널이 가리는 만큼 화면의 중심을 옮긴다. PC는 오른쪽 패널, 휴대폰은 아래쪽 패널
    const isPhone = size.width <= 760
    let [toX, toY] = [0, 0]
    if (showInfo && isCity) [toX, toY] = isPhone ? [0, 0.22] : [180, 0]
    else if (showInfo && isPhone && view === 'korea') toY = 0.12
    shift.current.x = MathUtils.damp(shift.current.x, toX, 5, seconds)
    shift.current.y = MathUtils.damp(shift.current.y, toY, 5, seconds)
    const shiftX = Math.round(shift.current.x)
    const shiftY = Math.round(size.height * shift.current.y)
    const old = camera.view
    if (!old || old.offsetX !== shiftX || old.offsetY !== shiftY || old.fullWidth !== size.width || old.fullHeight !== size.height) {
      camera.setViewOffset(size.width, size.height, shiftX, shiftY, size.width, size.height)
    }
    const cover = isCity
      ? move.current && MathUtils.smoothstep(city.current.position.y, 95, 145)
      : 1 - MathUtils.smoothstep(pose.current.height, 155, 330)
    veil.current.style.opacity = cover || 0
    const near = isCity ? 0.05 : 0.001
    if (camera.near !== near) {
      camera.near = near
      camera.far = isCity ? 500 : 120
      camera.updateProjectionMatrix()
    }

    if (!isCity) {
      const { lon, lat, height, tilt } = pose.current
      // 세로로 긴 화면에서는 지구가 잘리지 않게 물러난다. 한반도는 세로로 길어서 조금만,
      // 대구로 들어갈 때는 대구 지도와 이어지도록 물러나지 않는다.
      const narrow = Math.max(1, 1.05 / (size.width / size.height))
      const korea = GLOBE_POSES.korea.height
      const amount =
        height < korea
          ? 0.45 * MathUtils.smoothstep(height, SWAP.height, korea)
          : MathUtils.lerp(0.45, 1, MathUtils.smoothstep(height, korea, GLOBE_POSES.globe.height))
      // 땅의 한 점(ground)을 보면서, 그 점의 하늘 쪽(sky)에서 남쪽으로 tilt만큼 기운 곳에 선다.
      const angle = MathUtils.degToRad(tilt)
      const distance = (height * narrow ** amount) / EARTH_KM
      toGlobe(lon, lat, 0, ground)
      sky.copy(ground).normalize()
      north.set(0, 1, 0).addScaledVector(sky, -sky.y).normalize()
      camera.position
        .copy(ground)
        .addScaledVector(sky, Math.cos(angle) * distance)
        .addScaledVector(north, -Math.sin(angle) * distance)
      camera.up.set(0, 1, 0)
      camera.lookAt(ground)
      return
    }
    const control = controls.current
    if (move.current) {
      camera.position.copy(city.current.position)
      camera.lookAt(city.current.target)
      if (control) control.target.copy(city.current.target)
    } else if (control) {
      // 대구 밖으로 너무 멀리 나가지 않게 막는다.
      direction.copy(control.target)
      control.target.set(
        MathUtils.clamp(control.target.x, -25, 27),
        MathUtils.clamp(control.target.y, 0, 2.5),
        MathUtils.clamp(control.target.z, -52, 30),
      )
      camera.position.add(direction.subVectors(control.target, direction))
      camera.position.y = Math.max(camera.position.y, 0.35)
      city.current.position.copy(camera.position)
      city.current.target.copy(control.target)
    }
  })

  return (
    scene === 'city' && (
      <MapControls
        ref={controls}
        enabled={view === 'daegu'}
        minDistance={0.8}
        maxDistance={90}
        maxPolarAngle={MathUtils.degToRad(82)}
        zoomToCursor
      />
    )
  )
}
