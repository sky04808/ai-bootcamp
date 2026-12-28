import { Environment, Lightformer } from '@react-three/drei'

// 제품 사진 스튜디오처럼 꾸민 조명.
// 좌표는 [좌우, 위아래, 앞뒤]이고, 평행하게 비추는 빛이라 전시장 어느 자리에서나 똑같이 비친다.
export default function StudioLights() {
  return (
    <>
      {/* 1. 주 조명: 왼쪽 앞 위에서 가장 밝게 비춘다. */}
      <directionalLight position={[-4, 5, 5]} intensity={3.2} color="#fff6ea" />

      {/* 2. 보조 조명: 반대쪽에서 약하게 비춰 그늘진 곳을 풀어준다. */}
      <directionalLight position={[5, 1.5, 4]} intensity={1.1} color="#e8f0ff" />

      {/* 3. 윤곽 조명: 뒤쪽 위에서 비춰 가장자리를 밝게 살린다. */}
      <directionalLight position={[2, 4, -6]} intensity={4.5} color="#ffffff" />

      {/* 환경 조명: 검고 반짝이는 표면에 은은하게 비치는 조명판들.
          화면에는 직접 보이지 않고, 제품에 비친 모습으로만 나타난다. */}
      <Environment resolution={512}>
        <color attach="background" args={['#6f737b']} />
        {/* 앞쪽 넓은 판: 렌즈 전체에 은은한 회색빛을 준다. */}
        <Lightformer position={[0, 3.5, 7]} scale={[12, 3, 1]} intensity={1.6} target={[0, 0, 0]} />
        {/* 주 조명과 보조 조명 쪽의 세로로 긴 판 */}
        <Lightformer position={[-6, 1.5, 3.5]} scale={[2.2, 6, 1]} intensity={5} target={[0, 0, 0]} />
        <Lightformer position={[6.5, 1, 2.5]} scale={[1.2, 5, 1]} intensity={3} target={[0, 0, 0]} />
        {/* 양옆의 넓은 판: 새까만 다리 부분에 은은한 회색빛을 준다. */}
        <Lightformer position={[8, 2, -1.5]} scale={[6, 5, 1]} intensity={1.6} target={[0, 0, 0]} />
        <Lightformer position={[-8, 2, -1.5]} scale={[6, 5, 1]} intensity={1.6} target={[0, 0, 0]} />
        {/* 천장과 뒤쪽 판: 윗선과 뒷모습의 윤곽을 살린다. */}
        <Lightformer position={[0, 7, 0]} scale={[8, 5, 1]} intensity={3} target={[0, 0, 0]} />
        <Lightformer position={[0, 2.5, -7]} scale={[9, 1.5, 1]} intensity={4} target={[0, 0, 0]} />
      </Environment>
    </>
  )
}
