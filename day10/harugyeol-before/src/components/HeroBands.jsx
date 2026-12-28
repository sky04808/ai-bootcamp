// 첫 화면의 물결. 하루의 할 일이 한 겹씩 포개져 '결'이 되는 모습이다.
// far: 넓은 화면에서 글자가 시작하는 위치, near: 휴대폰에서의 위치
const BANDS = [
  { text: '07:30  스트레칭하고 물 한 컵', color: '#d3e8a3', far: 90, near: 24, from: '-90px', tilt: '-5deg' },
  { text: '09:00  토익 단어 50개', color: '#ffe588', far: 880, near: 120, from: '60px', tilt: '4deg' },
  { text: '13:00  통계학 과제 3번까지', color: '#bcdcfb', far: 260, near: 40, from: '-70px', tilt: '3deg' },
  { text: '16:00  카페 알바', color: '#ffc9d7', far: 640, near: 170, from: '80px', tilt: '-4deg' },
  { text: '23:00  일기 세 줄 쓰고 잘 자기', color: '#cf2347', far: 110, near: 30, from: '110px', tilt: '2deg', light: true },
]
const WIDTH = 1600
const GAP = 74

// 부드러운 물결 선. 겹마다 조금씩 다르게 일렁인다.
function wave(index, offset = 0) {
  const base = 52 + index * GAP + offset
  const height = 26 - index * 2
  const shift = index * 0.75
  const points = Array.from({ length: 41 }, (_, i) => {
    const x = (WIDTH / 40) * i
    const y = base + Math.sin(x / 175 + shift) * height + Math.sin(x / 410 + shift * 2) * 9
    return `${x},${y.toFixed(1)}`
  })
  return `M${points.join('L')}`
}

export default function HeroBands() {
  return (
    <svg
      viewBox={`0 0 ${WIDTH} 420`}
      preserveAspectRatio="xMinYMax slice"
      className="block h-[420px] w-full"
      role="img"
      aria-label="아침 스트레칭부터 밤 일기까지, 하루의 할 일이 색색의 물결로 포개진 그림"
    >
      {BANDS.map((band, index) => (
        <g
          key={band.text}
          className="band"
          style={{ '--from': band.from, '--tilt': band.tilt, '--delay': `${index * 90}ms` }}
        >
          <path d={`${wave(index)}V600H0Z`} fill={band.color} />
          <path id={`band-${index}`} d={wave(index, 47)} fill="none" />
          {[
            ['near', 'md:hidden', 20],
            ['far', 'hidden md:block', 25],
          ].map(([key, className, size]) => (
            <text key={key} className={`font-display ${className}`} fontSize={size} fill={band.light ? '#fff' : '#2a1820'}>
              <textPath href={`#band-${index}`} startOffset={band[key]}>
                {band.text}
              </textPath>
            </text>
          ))}
        </g>
      ))}
    </svg>
  )
}
