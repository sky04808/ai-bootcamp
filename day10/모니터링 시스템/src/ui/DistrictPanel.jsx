import { getGrade } from '../lib/air.js'
import PopulationChart from './PopulationChart.jsx'
import Source from './Source.jsx'

const average = (values) => {
  const known = values.filter(Number.isFinite)
  return known.length ? Math.round(known.reduce((sum, value) => sum + value, 0) / known.length) : null
}

// 고른 구의 날씨, 기온, 미세먼지, 인구
export default function DistrictPanel({ name, weather, air, population, onClose }) {
  const now = weather?.districts?.[name]
  const stations = air?.stations?.filter((station) => station.district === name) ?? []
  const dust = { pm10: average(stations.map((s) => s.pm10)), pm25: average(stations.map((s) => s.pm25)) }
  const counts = population?.districts[name]
  const change = counts && counts.at(-1) - counts[0]

  return (
    <aside className="panel district-panel" aria-label={`${name} 정보`}>
      <div className="district-head">
        <h2>{name}</h2>
        <button type="button" aria-label="닫고 도시 전체 보기" onClick={onClose}>✕</button>
      </div>
      <div className="panel-body">
        <section>
          <div className="section-head"><h3>날씨</h3><Source live={weather} /></div>
          {now ? (
            <p className="big">{now.temperature ?? '-'}° <span>{now.text}{now.wind !== null && `, 바람 ${now.wind}m/s`}</span></p>
          ) : (
            weather && <p className="note">이 구의 날씨를 받지 못했습니다.</p>
          )}
        </section>
        <section>
          <div className="section-head"><h3>미세먼지</h3><Source live={air} /></div>
          {stations.length > 0 && (
            <>
              <dl className="dust">
                {[['미세먼지', 'pm10'], ['초미세먼지', 'pm25']].map(([title, key]) => {
                  const grade = getGrade({ [key]: dust[key] })
                  return (
                    <div key={key}>
                      <dt>{title}</dt>
                      <dd><b>{dust[key] ?? '-'}</b> ㎍/㎥</dd>
                      <dd><i style={{ background: grade.color }} />{grade.name}</dd>
                    </div>
                  )
                })}
              </dl>
              <p className="note">측정소 {stations.length}곳({stations.map((s) => s.name).join(', ')})의 평균</p>
            </>
          )}
        </section>
        <section>
          <div className="section-head"><h3>인구</h3></div>
          {counts ? (
            <>
              <p className="note">
                {population.years[0]}년보다 {Math.abs(change).toLocaleString()}명 {change < 0 ? '줄었습니다' : '늘었습니다'}.
              </p>
              <PopulationChart key={name} name={name} years={population.years} counts={counts} />
              <p className="note">행정안전부 주민등록 인구통계, 매년 12월 말 기준{name === '군위군' && '. 2023년 7월에 경상북도에서 대구로 편입'}</p>
            </>
          ) : (
            <p className="note">인구 자료를 불러오는 중입니다.</p>
          )}
        </section>
      </div>
    </aside>
  )
}
