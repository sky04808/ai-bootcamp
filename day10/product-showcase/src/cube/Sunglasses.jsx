import { useEffect, useMemo } from 'react'
import { Box3, Color, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { useFrame, useLoader } from '@react-three/fiber'

const MODEL_URL = '/models/sunglasses.glb'
const MODEL_SIZE = 3.9 // 3D 공간에서의 크기. 화면에 보이는 크기는 views.js의 position(앞뒤)으로 조절한다

const COLOR_SPEED = 5 // 색이 바뀌는 빠르기. 작을수록 천천히 물든다

// 색을 바꿀 부분의 재질을 모은다. 이름은 모델 파일에 들어 있는 부품 이름이다.
function getColorParts(scene) {
  // 렌즈와 다리가 재질 하나를 같이 쓰고 있어서, 복사해 따로 나눈다. (한 번만)
  if (!scene.userData.colorParts) {
    const separate = (name) => {
      const materials = []
      scene.getObjectByName(name)?.traverse((part) => {
        if (!part.isMesh) return
        part.material = part.material.clone()
        // 다리 안쪽의 검은 면이 비쳐 색이 탁해지지 않도록 불투명하게 한다.
        part.material.transparent = false
        part.material.opacity = 1
        materials.push(part.material)
      })
      return materials
    }
    scene.userData.colorParts = {
      frame: [...separate('back005_0'), ...separate('nose005_5')], // 다리, 코 받침
      logo: separate('logo005_2'),
    }
  }
  return scene.userData.colorParts
}

export default function Sunglasses({ color, onProgress, onReady }) {
  // 다 받을 때까지 이 컴포넌트는 그려지지 않고 기다린다. (App.jsx의 Suspense)
  const { scene } = useLoader(
    GLTFLoader,
    MODEL_URL,
    (loader) => loader.setMeshoptDecoder(MeshoptDecoder), // 압축한 모델을 푸는 도구
    (event) => onProgress(Math.min(1, event.loaded / __MODEL_BYTES__)),
  )

  // 고른 색으로 조금씩 다가가며 부드럽게 바뀐다.
  const parts = useMemo(() => getColorParts(scene), [scene])
  const goal = useMemo(
    () => ({ frame: new Color(color.frame), logo: new Color(color.logo) }),
    [color],
  )
  useFrame((_, delta) => {
    const amount = 1 - Math.exp(-COLOR_SPEED * Math.min(delta, 0.1))
    for (const material of parts.frame) material.color.lerp(goal.frame, amount)
    for (const material of parts.logo) material.color.lerp(goal.logo, amount)
  })

  useEffect(() => {
    onReady()
  }, [onReady])

  // 모델마다 원래 크기와 위치가 달라서, 실제 크기를 재어 맞춘다.
  const { center, scale } = useMemo(() => {
    const box = new Box3().setFromObject(scene)
    const size = box.getSize(new Vector3())
    return {
      center: box.getCenter(new Vector3()),
      // 위에서 본 대각선 길이를 기준으로 한다. 가로세로 비율은 그대로다.
      scale: MODEL_SIZE / Math.hypot(size.x, size.z),
    }
  }, [scene])

  return (
    // 이 모델은 뒤쪽을 보고 만들어져 있어서 반 바퀴 돌려 정면을 앞으로 둔다.
    <group scale={scale} rotation-y={Math.PI}>
      {/* 모델의 한가운데가 3D 공간의 중앙에 오도록 옮긴다. */}
      <primitive object={scene} position={[-center.x, -center.y, -center.z]} />
    </group>
  )
}
