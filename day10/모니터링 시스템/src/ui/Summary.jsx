import { getGrade } from '../lib/air.js'

const count = (live, make) => {
  if (!live) return '…'
  return live.source === 'error' ? '받지 못함' : make()
}

// 지금 대구의 상태를 한 줄로 모아 보여준다. 누르면 그 탭이 열린다.
export default function Summary({ live, onOpen }) {
  const { traffic, incidents, air, weather } = live
  const daegu = air?.sido?.find((item) => item.name === '대구')
  const jams = traffic?.roads?.filter((road) => road.state === 3).length ?? 0
  const grade = getGrade(daegu ?? {})
  const items = [
    { tab: 'traffic', live: traffic, name: '정체', value: count(traffic, () => `${jams}곳`), color: jams ? '#e5534b' : '#4fb87a' },
    { tab: 'incidents', live: incidents, name: '돌발', value: count(incidents, () => `${incidents.items.length}건`), color: incidents?.items?.length ? '#f0a63a' : '#4fb87a' },
    { tab: 'air', live: air, name: '대기질', value: count(air, () => grade.name), color: grade.color },
  ]
  return (
    <section className="summary" aria-label="지금 대구">
      <p>
        {weather?.source === 'sample' && <small>예시 </small>}
        {count(weather, () => `${weather.text} ${weather.temperature ?? '-'}°`)}
        {weather?.wind != null && <span> 바람 {weather.wind}m/s</span>}
      </p>
      {items.map((item) => (
        <button key={item.tab} type="button" onClick={() => onOpen(item.tab)}>
          <i style={{ background: item.color }} />
          {item.live?.source === 'sample' && <small>예시 </small>}
          {item.name} <b>{item.value}</b>
        </button>
      ))}
    </section>
  )
}
