import { useMemo, useRef } from 'react'
import { BufferGeometry, Float32BufferAttribute, MathUtils, Vector3 } from 'three'
import { useFrame } from '@react-three/fiber'

const forward = new Vector3()

const RAIN = {
  uniforms: { time: { value: 0 }, wind: { value: 0 } },
  vertexShader: `
    attribute vec4 drop; // 상자 안의 자리(xyz)와 빠르기
    attribute float end; // 빗줄기의 위(1)와 아래(0)
    uniform float time;
    uniform float wind;
    varying float vEnd;
    void main() {
      vEnd = end;
      float y = fract(drop.y - time * drop.w) - 0.5 + end * 0.035;
      vec3 spot = vec3(drop.x - 0.5 - y * wind, y, drop.z - 0.5);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(spot, 1.0);
    }`,
  fragmentShader: `
    varying float vEnd;
    void main() { gl_FragColor = vec4(0.72, 0.83, 0.92, 0.42 * (1.0 - vEnd)); }`,
}

const SNOW = {
  uniforms: { time: { value: 0 }, wind: { value: 0 } },
  vertexShader: `
    attribute vec4 drop;
    uniform float time;
    uniform float wind;
    void main() {
      float y = fract(drop.y - time * drop.w * 0.09) - 0.5;
      float sway = sin(time * 0.8 + drop.x * 40.0) * 0.012;
      vec3 spot = vec3(fract(drop.x + sway - y * wind) - 0.5, y, drop.z - 0.5);
      gl_PointSize = 2.0 + drop.w * 2.5;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(spot, 1.0);
    }`,
  fragmentShader: `
    void main() {
      gl_FragColor = vec4(1.0, 1.0, 1.0, 0.8 * (1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5))));
    }`,
}

function makeDrops(count, ends) {
  const drops = []
  const tips = []
  for (let i = 0; i < count; i += 1) {
    const drop = [Math.random(), Math.random(), Math.random(), 0.9 + Math.random() * 0.6]
    for (let k = 0; k < ends; k += 1) {
      drops.push(...drop)
      tips.push(k)
    }
  }
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(new Float32Array(tips.length * 3), 3))
    .setAttribute('drop', new Float32BufferAttribute(drops, 4))
    .setAttribute('end', new Float32BufferAttribute(tips, 1))
}

// 실제로 비나 눈이 올 때 카메라 앞에 내리는 비와 눈. kind는 'rain', 'snow', 'both'
export default function Weather({ kind, wind }) {
  const box = useRef()
  const calm = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const rain = useMemo(() => makeDrops(1300, 2), [])
  const snow = useMemo(() => makeDrops(1500, 1), [])

  useFrame(({ camera }, delta) => {
    // 가까이서도 멀리서도 화면 가득 내리도록 상자의 크기를 카메라 높이에 맞춘다.
    const size = MathUtils.clamp(camera.position.y * 1.6, 1.5, 60)
    box.current.scale.setScalar(size)
    camera.getWorldDirection(forward)
    box.current.position.copy(camera.position).addScaledVector(forward, size * 0.55)
    for (const { material } of box.current.children) {
      if (!calm) material.uniforms.time.value += Math.min(delta, 0.05)
      material.uniforms.wind.value = Math.min(0.6, (wind ?? 0) * 0.05)
    }
  })

  return (
    <group ref={box}>
      {kind !== 'snow' && (
        <lineSegments geometry={rain} frustumCulled={false} raycast={() => null}>
          <shaderMaterial args={[RAIN]} transparent depthWrite={false} />
        </lineSegments>
      )}
      {kind !== 'rain' && (
        <points geometry={snow} frustumCulled={false} raycast={() => null}>
          <shaderMaterial args={[SNOW]} transparent depthWrite={false} />
        </points>
      )}
    </group>
  )
}
