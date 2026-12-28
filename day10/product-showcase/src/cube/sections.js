// 화면에 나오는 글은 모두 여기에 있다. 위에서부터 순서대로 스크롤된다.
export const SECTIONS = [
  {
    id: 'name', // 제품 이름
    menu: '제품', // 위쪽 메뉴에 나오는 이름
    title: '블랙 선글라스',
    body: '얼굴을 감싸는 검은 렌즈의 선글라스입니다. 드래그해서 돌려보세요.',
  },
  {
    id: 'feature-1', // 제품 특징 1
    menu: '곡선',
    title: '옆까지 이어지는 곡선',
    body: '앞면이 옆으로 둥글게 이어집니다. 어느 쪽에서 봐도 선이 매끄럽습니다.',
  },
  {
    id: 'feature-2', // 제품 특징 2
    menu: '렌즈',
    title: '빛을 가리는 짙은 렌즈',
    body: '렌즈를 아주 짙은 검정으로 맞췄습니다. 어떤 색상을 골라도 그대로입니다.',
  },
  {
    id: 'color', // 제품 색상
    menu: '색상',
    title: '지금은 {색상}', // {색상} 자리에 고른 색의 이름이 들어간다
    body: '아래 버튼을 누르면 다리와 코 받침의 색이 바뀝니다.',
  },
  {
    id: 'buy', // 구매하기
    menu: '구매',
    title: '구매하기',
    body: '판매가 시작되면 여기에서 주문할 수 있습니다.',
  },
]

// 고른 색상의 이름을 글에 넣는다.
export function getSections(color) {
  return SECTIONS.map((section) =>
    section.title.includes('{색상}')
      ? { ...section, title: section.title.replace('{색상}', color.name) }
      : section,
  )
}
