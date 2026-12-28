// 하얀 전시장을 옆으로 걸으며 제품을 본다. 섹션 하나가 전시 자리 하나다. 순서는 sections.js와 같다.
//
//   angle   : 제품이 돌아선 각도. 0 = 정면, 90 = 옆, 360 = 한 바퀴 돌아 다시 정면
//   tilt    : 제품을 앞으로 숙인 각도. 클수록 윗면이 보인다
//   position: 전시 자리에서의 위치 [좌우, 위아래, 앞뒤]. 앞뒤 값이 클수록 클로즈업
//   text    : 벽 글자의 배치. top = 제품 위에 크게, left = 제품 왼쪽
//   textX   : 글자가 시작하는 위치. 없으면 가운데. 색상 이름의 길이가 달라져도 제목이 움직이지 않게 한다
//
//   move    : 바로 앞 섹션에서 이 섹션으로 올 때의 움직임
//     turn  : 회전하는 구간. [0.1, 0.6]이면 이동 시간의 10~60% 사이에 빠르게 끝난다
//     roll, pitch, lift : 이동 중에 제품이 옆으로 기울고, 앞뒤로 숙이고, 떠오르는 정도
export const VIEWS = [
  {
    id: 'name', // 정면
    angle: 0, tilt: 5, position: [0, 0, 0], text: 'top',
  },
  {
    id: 'feature-1', // 오른쪽에서 옆면
    angle: 82, tilt: 8, position: [1.7, 0.35, 0.9], text: 'left',
    move: { turn: [0.1, 0.7], roll: -16, pitch: 8, lift: 0.25 },
  },
  {
    id: 'feature-2', // 빠르게 돌아 나와 렌즈 클로즈업
    angle: 325, tilt: 6, position: [1.2, 0.4, 2], text: 'left',
    move: { turn: [0.05, 0.75], roll: 22, pitch: -10, lift: 0.3 },
  },
  {
    id: 'color', // 조금 물러나, 다리까지 제품 전체가 보이는 비스듬한 각도
    angle: 408, tilt: 18, position: [0, 0.1, -0.3], text: 'top', textX: -4.3,
    move: { turn: [0.15, 0.75], roll: -12, pitch: 14, lift: 0.35 },
  },
  {
    id: 'buy', // 첫 섹션과 같은 구도 (360도 = 0도)
    angle: 360, tilt: 5, position: [0, 0, 0], text: 'top',
    move: { turn: [0.1, 0.65], roll: 8, pitch: 0, lift: 0.15 },
  },
]
