import { useMemo, useRef } from 'react'
import { Float32BufferAttribute, BufferGeometry, MathUtils, Vector3 } from 'three'
import { useFrame } from '@react-three/fiber'

const COUNT = 650

const LOOK = {
  uniforms: { time: { value: 0 }, fade: { value: 1 } },
  vertexShader: `
    attribute vec3 star; // 크기, 반짝임의 시작점, 반짝임의 빠르기
    uniform float time;
    varying float vLight;
    void main() {
      vLight = 0.62 + 0.38 * sin(star.y + time * star.z);
      gl_PointSize = star.x;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform float fade;
    varying float vLight;
    void main() {
      float edge = 1.0 - smoothstep(0.25, 0.5, length(gl_PointCoord - 0.5));
      gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), edge * vLight * fade);
    }`,
}

// 드문드문 떠서 저마다 다른 박자로 반짝이는 별
export default function Stars({ stage }) {
  const material = useRef()
  const calm = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const geometry = useMemo(() => {
    const random = MathUtils.seededRandom
    random(7) // 항상 같은 자리에 별이 뜨게 한다
    const positions = []
    const stars = []
    const point = new Vector3()
    for (let i = 0; i < COUNT; i += 1) {
      const height = random() * 2 - 1
      const angle = random() * Math.PI * 2
      const flat = Math.sqrt(1 - height * height)
      point.set(Math.cos(angle) * flat, height, Math.sin(angle) * flat).multiplyScalar(50)
      positions.push(...point)
      const isBright = random() < 0.12
      stars.push(isBright ? 4 + random() * 2 : 1.6 + random() * 1.6, random() * 6.3, 0.5 + random() * 1.8)
    }
    return new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(positions, 3))
      .setAttribute('star', new Float32BufferAttribute(stars, 3))
  }, [])

  useFrame((_, delta) => {
    if (!calm) material.current.uniforms.time.value += delta
    material.current.uniforms.fade.value = 1 - MathUtils.smoothstep(stage.current.mix, 0.2, 0.9)
  })

  return (
    <points geometry={geometry} renderOrder={-3} raycast={() => null}>
      <shaderMaterial ref={material} args={[LOOK]} transparent depthWrite={false} />
    </points>
  )
}
