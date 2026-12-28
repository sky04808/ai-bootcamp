import { useEffect, useRef } from 'react'
import { GRADES, INCIDENT_COLORS, TRAFFIC, getGrade } from '../lib/air.js'
import Source from './Source.jsx'

const TABS = [
  ['air', '대기질'],
  ['traffic', '교통'],
  ['incidents', '돌발'],
  ['cctv', 'CCTV'],
]

// '20261228131900' → '12월 28일 13:19'
function readTime(text) {
  const [, month, day, hour, minute] = String(text).match(/^\d{4}(\d\d)(\d\d)(\d\d)(\d\d)/) ?? []
  return month ? `${Number(month)}월 ${Number(day)}일 ${hour}:${minute}` : text
}

function Row({ selected, color, title, value, onClick, children }) {
  const row = useRef()
  useEffect(() => {
    // 지도에서 핀을 눌렀을 때 목록에서도 보이게 한다.
    if (selected) row.current.scrollIntoView({ block: 'nearest' })
  }, [selected])
  return (
    <li ref={row} className={selected ? 'row is-selected' : 'row'}>
      <button type="button" onClick={onClick} aria-expanded={selected}>
        <i style={{ background: color }} />
        <span>{title}</span>
        <b>{value}</b>
      </button>
      {selected && children && <div className="detail">{children}</div>}
    </li>
  )
}

function Air({ live, selectedId, onSelect }) {
  const stations = [...live.stations].sort((a, b) => (b.pm25 ?? -1) - (a.pm25 ?? -1))
  return (
    <>
      <p className="note">초미세먼지(PM2.5) 농도, 높은 순서. 단위 ㎍/㎥. 색은 미세먼지와 초미세먼지 중 더 나쁜 쪽의 등급입니다.</p>
      <ul>
        {stations.map((s) => (
          <Row key={s.id} selected={s.id === selectedId} color={getGrade(s).color} title={s.district ? `${s.name} (${s.district})` : s.name} value={s.pm25 ?? '점검 중'} onClick={() => onSelect('air', s.id)}>
            <dl>
              <dt>등급</dt>
              <dd>{getGrade(s).name}</dd>
              <dt>미세먼지(PM10)</dt>
              <dd>{s.pm10 ?? '-'} ㎍/㎥</dd>
              {s.o3 !== null && <><dt>오존</dt><dd>{s.o3} ppm</dd></>}
              {s.time && <><dt>측정 시각</dt><dd>{s.time}</dd></>}
            </dl>
            {!s.lon && <p className="note">측정소 위치를 받지 못해 지도에는 표시되지 않습니다.</p>}
          </Row>
        ))}
      </ul>
    </>
  )
}

function Traffic({ live, selectedId, onSelect }) {
  const roads = [...live.roads].sort((a, b) => b.state - a.state || a.speed - b.speed)
  return (
    <>
      <p className="note">도로별 평균 속도, 막히는 순서. 단위 km/h</p>
      <ul>
        {roads.map((r) => (
          <Row key={r.name} selected={r.name === selectedId} color={TRAFFIC[r.state].color} title={r.name} value={`${TRAFFIC[r.state].name} ${r.speed}`} onClick={() => onSelect('traffic', r.name)} />
        ))}
      </ul>
    </>
  )
}

function Incidents({ live, selectedId, onSelect }) {
  if (!live.items.length) return <p className="note">지금은 돌발 상황이 없습니다.</p>
  return (
    <ul>
      {live.items.map((item) => (
        <Row key={item.id} selected={item.id === selectedId} color={INCIDENT_COLORS[item.kind]} title={item.title || item.place} value={item.kind} onClick={() => onSelect('incidents', item.id)}>
          <dl>
            <dt>위치</dt>
            <dd>{item.place || '-'}</dd>
            {item.start && <><dt>시작</dt><dd>{readTime(item.start)}</dd></>}
            {item.end && <><dt>종료</dt><dd>{readTime(item.end)}</dd></>}
          </dl>
        </Row>
      ))}
    </ul>
  )
}

function Cctv({ cctv, selectedId, onSelect }) {
  return (
    <>
      <p className="note">
        {cctv.isOsm
          ? '위치는 OpenStreetMap에 등록된 실제 CCTV입니다. 도로 영상은 ITS 인증키를 넣으면 볼 수 있습니다.'
          : '누르면 화면 가운데에 실시간 영상이 열립니다. 고속도로와 국도의 CCTV입니다.'}
      </p>
      <ul>
        {cctv.items.map((item) => (
          <Row key={item.id} selected={item.id === selectedId} color="#c5d3da" title={item.name} value={item.district} onClick={() => onSelect('cctv', item.id)} />
        ))}
      </ul>
    </>
  )
}

// CCTV 목록은 하루 동안 저장해 두고 쓰므로 받은 날짜까지 보여준다.
function CctvSource({ list, loading }) {
  if (loading) return <span className="source">불러오는 중</span>
  if (list?.source === 'error') return <span className="source is-error">불러오지 못함</span>
  if (list?.source !== 'live') return <span className="source">위치만 표시</span>
  const time = new Date(list.updatedAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  return <span className="source is-live">목록 · {time} 받음</span>
}

function Legend({ items }) {
  return (
    <p className="legend">
      {items.map(({ name, color }) => (
        <span key={name}>
          <i style={{ background: color }} />
          {name}
        </span>
      ))}
    </p>
  )
}

export default function Panel({ live, cctv, tab, onTab, selectedId, onSelect, layers, onLayer, onCctv, buildings, onFold, sunMode, onSunMode }) {
  const now = live[tab]
  const props = { live: now, selectedId, onSelect }
  // CCTV는 API가 없어도 파일에 저장된 위치를 보여준다.
  const canShow = tab === 'cctv' ? cctv.items.length > 0 : now && now.source !== 'error'

  return (
    <aside className="panel" aria-label="대구 실시간 정보">
      <div className="tabs" role="group" aria-label="정보 종류">
        {TABS.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => onTab(id)}>
            {name}
          </button>
        ))}
        <button type="button" className="fold" onClick={onFold}>접기</button>
      </div>
      <div className="panel-head">
        {tab === 'cctv' ? <CctvSource list={now} loading={cctv.loading} /> : <Source live={now} />}
        <label>
          <input type="checkbox" checked={layers[tab]} onChange={() => (tab === 'cctv' ? onCctv() : onLayer(tab))} />
          지도에 표시
        </label>
      </div>
      <div className="panel-body" key={tab}>
        {now?.message && <p className="note is-error">일부 자료를 받지 못했습니다: {now.message}</p>}
        {canShow && tab === 'air' && <Air {...props} />}
        {canShow && tab === 'traffic' && <Traffic {...props} />}
        {canShow && tab === 'incidents' && <Incidents {...props} />}
        {canShow && tab === 'cctv' && <Cctv cctv={cctv} selectedId={selectedId} onSelect={onSelect} />}
      </div>
      <div className="panel-foot">
        {tab === 'air' && <Legend items={GRADES} />}
        {tab === 'traffic' && <Legend items={Object.values(TRAFFIC)} />}
        <div className="switches" role="group" aria-label="지도에 보일 것">
          {[['buildings', '건물'], ['shadows', '그림자'], ['subway', '지하철'], ['landmarks', '이름표']].map(([id, name]) => (
            <label key={id}>
              <input type="checkbox" checked={layers[id]} onChange={() => onLayer(id)} />
              {name}
            </label>
          ))}
        </div>
        {buildings === 'loading' && <p className="note">건물을 만드는 중입니다.</p>}
        {buildings === 'failed' && <p className="note is-error">건물을 불러오지 못했습니다.</p>}
        <div className="sun" role="group" aria-label="지도의 시간">
          {[['now', '지금 시각'], ['day', '낮'], ['night', '밤']].map(([id, name]) => (
            <button key={id} type="button" aria-pressed={sunMode === id} onClick={() => onSunMode(id)}>{name}</button>
          ))}
        </div>
      </div>
    </aside>
  )
}
