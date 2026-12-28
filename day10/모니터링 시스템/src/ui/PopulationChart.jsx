import { useState } from 'react'

const [WIDTH, HEIGHT] = [304, 168]
const PLOT = { left: 8, right: 296, top: 26, bottom: 140 }

const toShort = (count) => `${(count / 10000).toFixed(1)}만`

// 연도별 인구 선 그래프(SVG). 마우스를 올리면 그 해의 인구가 나온다.
export default function PopulationChart({ name, years, counts }) {
  const [hovered, setHovered] = useState(null)
  const [low, high] = [Math.min(...counts), Math.max(...counts)]
  const x = (i) => PLOT.left + ((PLOT.right - PLOT.left) * i) / (years.length - 1)
  const y = (count) => PLOT.bottom - ((PLOT.bottom - PLOT.top) * (count - low)) / (high - low || 1)
  const line = counts.map((count, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(count).toFixed(1)}`).join('')
  const at = hovered ?? years.length - 1
  const isNearEnd = at > years.length / 2
  const move = (event) => {
    const box = event.currentTarget.getBoundingClientRect()
    const spot = ((event.clientX - box.left) / box.width) * WIDTH
    const i = Math.round(((spot - PLOT.left) / (PLOT.right - PLOT.left)) * (years.length - 1))
    setHovered(Math.min(years.length - 1, Math.max(0, i)))
  }

  return (
    <figure className="chart">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${name} 인구, ${years[0]}년 ${toShort(counts[0])} 명에서 ${years.at(-1)}년 ${toShort(counts.at(-1))} 명`}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setHovered(null)}
      >
        <line x1={PLOT.left} x2={PLOT.right} y1={PLOT.bottom} y2={PLOT.bottom} className="axis" />
        <line x1={x(at)} x2={x(at)} y1={PLOT.top - 6} y2={PLOT.bottom} className="cursor" />
        <path d={line} className="line" />
        <circle cx={x(at)} cy={y(counts[at])} r="5" className="dot" />
        <text x={x(at)} y="13" textAnchor={isNearEnd ? 'end' : 'start'} className="value">
          {years[at]}년 {counts[at].toLocaleString()}명
        </text>
        {[0, (years.length - 1) / 2, years.length - 1].map((i, n) => (
          <text key={i} x={x(i)} y={HEIGHT - 10} textAnchor={['start', 'middle', 'end'][n]}>{years[i]}</text>
        ))}
      </svg>
      <figcaption>변화가 잘 보이도록 세로축은 0이 아니라 가장 적은 해({toShort(low)})부터 시작합니다.</figcaption>
      <details>
        <summary>표로 보기</summary>
        <table>
          <tbody>
            {years.map((year, i) => (
              <tr key={year}><th scope="row">{year}년</th><td>{counts[i].toLocaleString()}명</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
