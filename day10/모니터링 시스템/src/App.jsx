import { Suspense, useCallback, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import { Canvas } from '@react-three/fiber'
import { GRADES, INCIDENT_COLORS, getGrade } from './lib/air.js'
import { findDistrict, toGlobe, toKorea, toMap } from './lib/geo.js'
import LANDMARKS from './lib/landmarks.js'
import useCctv from './lib/useCctv.js'
import useLive from './lib/useLive.js'
import useMapData from './lib/useMapData.js'
import { getCloseUp } from './lib/zones.js'
import CameraRig from './three/CameraRig.jsx'
import City from './three/City.jsx'
import Globe from './three/Globe.jsx'
import LabelTracker from './three/LabelTracker.jsx'
import CctvWindow from './ui/CctvWindow.jsx'
import DistrictPanel from './ui/DistrictPanel.jsx'
import Panel from './ui/Panel.jsx'
import Source from './ui/Source.jsx'
import Summary from './ui/Summary.jsx'

const VIEWS = [
  ['globe', '지구'],
  ['korea', '대한민국'],
  ['daegu', '대구'],
]

// 시도 이름표가 서로 겹치지 않는 위치 [경도, 위도]
const SIDO_SPOTS = {
  서울: [126.98, 37.62], 인천: [126.2, 37.45], 경기: [127.45, 37.1], 강원: [128.4, 37.75], 충북: [127.95, 36.85],
  충남: [126.6, 36.6], 세종: [127.2, 36.62], 대전: [127.45, 36.22], 전북: [127.15, 35.75], 전남광주: [126.95, 34.98],
  경북: [128.85, 36.75], 대구: [128.55, 35.92], 경남: [128.1, 35.35], 울산: [129.45, 35.58],
  부산: [129.2, 35.1], 제주: [126.55, 33.38], 독도: [131.865, 37.36],
}

const hasSpot = (item) => Number.isFinite(item.lon) && Number.isFinite(item.lat)

export default function App() {
  const { data, failed } = useMapData()
  const live = useLive()
  const { list: cctvList, loading: cctvLoading, load: loadCctv } = useCctv()
  const [view, setView] = useState('globe') // 가려는 곳
  const [trip, setTrip] = useState(0) // 위치 버튼을 누른 횟수
  const [scene, setScene] = useState('globe') // 지금 보이는 3D 화면
  const [earthReady, setEarthReady] = useState(false)
  const [moving, setMoving] = useState(false)
  const [tab, setTab] = useState('air')
  const [selectedId, setSelectedId] = useState(null)
  const [focus, setFocus] = useState(null)
  const [layers, setLayers] = useState({ air: true, traffic: true, incidents: true, cctv: false, buildings: true, shadows: window.innerWidth > 760, subway: true, landmarks: true })
  const [infoOpen, setInfoOpen] = useState(true) // 정보 창을 펼쳤는지
  const [mapOnly, setMapOnly] = useState(false) // 지도만 보기
  const [sunMode, setSunMode] = useState('now') // 지도의 시간. 'now', 'day', 'night'
  const [zones, setZones] = useState(false) // 구 영역 보기
  const [district, setDistrict] = useState(null) // 정보 창을 연 구의 이름
  const [videoId, setVideoId] = useState(null) // 영상 창을 연 CCTV
  const pickDistrict = useRef(null) // 지도에서 누른 곳의 구를 찾는 함수. Zones가 넣어 준다
  const [buildings, setBuildings] = useState('loading')
  const stage = useRef({ mix: 0, yaw: 0, pitch: 0 }) // 지구본(0) ↔ 한반도 모형(1), 모형을 돌린 각도
  const veil = useRef()
  const labelBox = useRef()
  const isBare = mapOnly && view !== 'globe' // 정보 창, 핀, 이름표를 모두 숨긴다
  const showInfo = infoOpen && !isBare
  const showDistrict = Boolean(district) && !isBare
  const canEnter = Boolean(data.terrain && data.districts)

  // ITS 인증키가 있으면 영상 주소가 있는 실시간 목록을, 없으면 파일에 저장된 위치를 쓴다.
  const cctv = useMemo(() => {
    const isLive = cctvList?.items?.length > 0
    const items = (isLive ? cctvList.items : (data.cctv?.items ?? [])).map((item) => {
      const index = data.districts ? findDistrict(data.districts, item.lon, item.lat) : -1
      return { ...item, district: data.districts?.features[index]?.properties.name ?? '' }
    })
    return { items: items.filter((item) => item.district), isOsm: !isLive && data.cctv?.source === 'osm' }
  }, [cctvList, data.cctv, data.districts])
  const video = cctv.items.find((item) => item.id === videoId)

  // 대기질 측정소에 어느 구·군인지 붙인다.
  const air = useMemo(() => {
    if (!live.air?.stations || !data.districts) return live.air
    const stations = live.air.stations.map((station) => {
      const index = hasSpot(station) ? findDistrict(data.districts, station.lon, station.lat) : -1
      return { ...station, district: data.districts.features[index]?.properties.name ?? '' }
    })
    return { ...live.air, stations }
  }, [live.air, data.districts])

  const pins = useMemo(() => {
    if (!data.terrain) return []
    const make = (type, items, look) =>
      layers[type]
        ? (items ?? []).filter(hasSpot).map((item) => {
            const [x, z] = toMap(item.lon, item.lat)
            return { id: `${type}:${item.id}`, x, y: data.terrain.ground(item.lon, item.lat), z, ...look(item) }
          })
        : []
    return [
      ...make('cctv', cctv.items, () => ({ text: 'CCTV', color: '#ffd23f' })),
      ...make('air', live.air?.stations, (s) => ({ text: String(s.pm25 ?? '-'), color: getGrade(s).color })),
      ...make('incidents', live.incidents?.items, (i) => ({ text: i.kind, color: INCIDENT_COLORS[i.kind] })),
    ]
  }, [data.terrain, layers, cctv, live.air, live.incidents])

  // 지도 위 이름표. 보고 있는 곳에 따라 대한민국, 시도, 구·군이 나온다.
  const labels = useMemo(() => {
    if (scene === 'city') {
      // 먼저 나온 이름표가 자리를 차지하고, 겹치는 뒤쪽 이름표는 숨는다.
      // reach는 이름표가 보이기 시작하는 카메라와의 거리(km)
      const make = (type, name, center, height, more) => {
        const [x, z] = toMap(...center)
        return { type, name, center, spot: new Vector3(x, data.terrain.ground(...center) + height, z), ...more }
      }
      const stations = data.subway?.features.filter((f) => f.geometry.type === 'Point') ?? []
      return [
        ...(layers.landmarks ? LANDMARKS.map(([name, lon, lat, height]) => make('landmark', name, [lon, lat], height, { reach: 15 })) : []),
        ...data.districts.features.map(({ properties: p }) => make('district', p.name, p.center, 0.1)),
        ...(layers.subway
          ? stations.map(({ properties: p, geometry }) => make('station', p.name, geometry.coordinates, 0.1, { reach: 6, lines: p.lines }))
          : []),
      ]
    }
    if (!earthReady) return []
    if (view === 'globe') return [{ name: '대한민국', spot: toGlobe(127.8, 36.2, 20) }]
    if (view === 'korea') {
      return Object.entries(SIDO_SPOTS).map(([name, spot]) => ({ name, spot: toKorea(...spot, 4) }))
    }
    return []
  }, [scene, view, earthReady, data.districts, data.terrain, data.subway, layers.landmarks, layers.subway])

  const flyTo = ([lon, lat], distance = 3.1, seconds = 1.6) => {
    const [x, z] = toMap(lon, lat)
    setFocus({ x, y: data.terrain.ground(lon, lat), z, distance, seconds })
    setDistrict(null)
  }

  // 구를 고르면 구 크기에 맞춰 1~2.5km까지 2초 동안 다가가고 정보 창을 연다.
  const openDistrict = (name) => {
    const found = data.districts.features.find((f) => f.properties.name === name)
    flyTo(found.properties.center, getCloseUp(found), 2)
    setSelectedId(null)
    setZones(true)
    setDistrict(name)
  }

  // CCTV를 켜면 대구 전체가 보이게 물러나고, 끄면 보던 자리로 돌아간다.
  const toggleCctv = () => {
    const isOn = !layers.cctv
    setLayers((old) => ({ ...old, cctv: isOn }))
    setFocus({ pose: isOn ? 'wide' : 'back', save: isOn, seconds: 1.8 })
    setSelectedId(null)
    setVideoId(null)
    setDistrict(null)
    if (isOn) {
      setMapOnly(false) // '지도만 보기'에서는 아이콘이 숨으므로 푼다
      setTab('cctv')
      loadCctv()
    }
  }
  const closeVideo = useCallback(() => {
    setVideoId(null)
    setSelectedId(null)
  }, [])
  const refreshCctv = useCallback(() => loadCctv(true), [loadCctv])
  // 구 정보 창을 닫으면 도시 전체로 돌아간다. CCTV가 켜져 있으면 대구 전체 화면으로 간다.
  const leaveDistrict = () => {
    if (!layers.cctv) go('daegu')
    else if (district) {
      setDistrict(null)
      setFocus({ pose: 'wide', seconds: 1.8 })
    }
  }

  const select = (type, id) => {
    if (type === 'cctv') {
      // 지도는 그대로 두고 화면 가운데에 영상 창을 연다.
      setTab('cctv')
      setSelectedId(id)
      setVideoId(id)
      loadCctv()
      return
    }
    setTab(type)
    setDistrict(null)
    if (type === tab && id === selectedId) {
      setSelectedId(null) // 다시 누르면 닫는다
      return
    }
    setSelectedId(id)
    if (type === 'traffic') {
      // 그 도로의 점들 가운데 도심에 가까운 곳으로 간다.
      const points = (data.map?.features ?? [])
        .filter((f) => f.properties.kind === 'road' && f.properties.name.replace(/\s/g, '') === id)
        .flatMap((f) => f.geometry.coordinates)
      const distance = (point) => Math.hypot(...toMap(...point))
      if (points.length) flyTo(points.reduce((a, b) => (distance(b) < distance(a) ? b : a)))
      return
    }
    const items = { air: live.air?.stations, incidents: live.incidents?.items }[type]
    const item = items?.find((one) => one.id === id)
    if (item && hasSpot(item)) flyTo([item.lon, item.lat])
  }

  const go = (next) => {
    setView(next)
    setTrip((count) => count + 1)
    setSelectedId(null)
    setFocus(null)
    setDistrict(null)
    setVideoId(null)
    setLayers((old) => ({ ...old, cctv: false }))
    if (next !== 'daegu') setZones(false)
  }
  const enterKorea = () => go('korea')
  const enterDaegu = () => canEnter && go('daegu')
  const onReady = useCallback(() => setEarthReady(true), [])
  const onScene = useCallback((name) => setScene(name), [])

  return (
    <div className="app">
      <Canvas
        flat
        shadows="percentage"
        onPointerMissed={(event) => {
          if (event.type === 'click' && !isBare) pickDistrict.current?.(event)
        }}
        dpr={[1, 1.75]} camera={{ fov: 42, near: 0.001, far: 120, position: [0, 0, 3.4] }} fallback={<p className="error">이 브라우저에서는 3D 화면을 볼 수 없습니다.</p>}>
        {/* 배경색은 지구본 화면에서는 Globe가, 대구 화면에서는 Sky가 바꾼다 */}
        <color key={scene} attach="background" args={[scene === 'globe' ? '#000000' : '#101a21']} />
        {scene === 'globe' && (
          <Suspense fallback={null}>
            <Globe data={data} stage={stage} view={view} onEnterKorea={enterKorea} onEnterDaegu={enterDaegu} onReady={onReady} />
          </Suspense>
        )}
        <City
          data={data}
          active={scene === 'city'}
          layers={layers}
          traffic={live.traffic}
          road={tab === 'traffic' ? selectedId : null}
          pins={isBare ? [] : pins}
          tab={tab}
          selectedId={`${tab}:${selectedId}`}
          onSelect={(key) => {
            const cut = key.indexOf(':')
            const type = key.slice(0, cut)
            if (type !== 'cctv') setInfoOpen(true) // 접어 둔 상태에서 핀을 누르면 내용을 보여준다
            select(type, key.slice(cut + 1))
          }}
          onBuildings={setBuildings}
          sunMode={sunMode}
          weather={live.weather}
          zones={zones}
          district={district}
          onPickDistrict={openDistrict}
          pickRef={pickDistrict}
        />
        <CameraRig showInfo={showInfo || showDistrict} view={view} trip={trip} scene={scene} onScene={onScene} focus={focus} onMoving={setMoving} stage={stage} veil={veil} />
        <LabelTracker box={labelBox} labels={labels} scene={scene} view={view} stage={stage} />
      </Canvas>
      <div ref={labelBox} className="labels" hidden={isBare}>
        {labels.map(({ type, name, center, lines }) => {
          if (scene === 'city') {
            return (
              <button key={`${type} ${name}`} type="button" className={type} onClick={() => (type === 'district' ? openDistrict(name) : flyTo(center))}>
                {lines?.map((line) => <i key={line} className={`line-${line}`}>{line}</i>)}
                {name}
              </button>
            )
          }
          if (name === '대한민국') {
            return <button key={name} type="button" className="place country" onClick={enterKorea}>{name}</button>
          }
          if (name === '독도') return <span key={name} className="sido">{name}</span>
          const air = live.air?.sido?.find((item) => item.name === name)
          const value = <><i style={{ background: getGrade(air ?? {}).color }} /><b>{air?.pm25 ?? '-'}</b></>
          return name === '대구' ? (
            <button key={name} type="button" className="sido is-daegu" disabled={!canEnter} onClick={enterDaegu}>{name} {value}</button>
          ) : (
            <span key={name} className="sido">{name} {value}</span>
          )
        })}
      </div>
      <div ref={veil} className="veil" />

      <header>
        <h1>대구 실시간 관제</h1>
        <nav aria-label="보는 위치">
          {VIEWS.map(([id, name]) => (
            <button key={id} type="button" aria-current={view === id ? 'location' : undefined} disabled={id === 'daegu' && !canEnter} onClick={() => go(id)}>
              {name}
            </button>
          ))}
        </nav>
        {view !== 'globe' && (
          <button type="button" className="map-only" aria-pressed={mapOnly} onClick={() => setMapOnly(!mapOnly)}>
            {mapOnly ? '정보 다시 보기' : '지도만 보기'}
          </button>
        )}
      </header>

      {!earthReady && <p className="hint">지구 사진을 불러오는 중입니다.</p>}
      {earthReady && view === 'globe' && !moving && <p className="hint">끌어서 돌리고 휠로 확대합니다. 대한민국을 누르면 다가갑니다.</p>}
      {view === 'korea' && (
        <button type="button" className="back" onClick={() => go('globe')}>← 지구본으로</button>
      )}
      {view === 'daegu' && scene === 'city' && (
        <button type="button" className="back" onClick={() => go('korea')}>← 한반도로</button>
      )}
      {!infoOpen && !isBare && !showDistrict && (view === 'korea' || (view === 'daegu' && scene === 'city')) && (
        <button type="button" className={view === 'korea' ? 'open-info is-left' : 'open-info'} onClick={() => setInfoOpen(true)}>
          정보 펼치기
        </button>
      )}
      {view === 'korea' && showInfo && (
        <section className="korea-card" aria-label="전국 대기질">
          <div className="card-head">
            <Source live={live.air} />
            <button type="button" className="fold" onClick={() => setInfoOpen(false)}>접기</button>
          </div>
          {live.air?.message && <p className="note is-error">{live.air.message}</p>}
          <p>
            숫자는 시도별 초미세먼지 평균(㎍/㎥), 네모 색은 미세먼지와 초미세먼지 중 더 나쁜 쪽의 등급입니다.
          </p>
          <p className="legend">
            {GRADES.map(({ name, color }) => (
              <span key={name}><i style={{ background: color }} />{name}</span>
            ))}
          </p>
          <button type="button" className="enter" disabled={!canEnter} onClick={enterDaegu}>대구로 들어가기</button>
        </section>
      )}
      {view === 'daegu' && scene === 'city' && !isBare && (
        <Summary
          live={live}
          onOpen={(next) => {
            setTab(next)
            setSelectedId(null)
            setDistrict(null)
            setInfoOpen(true)
          }}
        />
      )}
      {view === 'daegu' && scene === 'city' && (
        <div className={`map-toggles${showInfo || showDistrict ? ' is-beside' : ''}`}>
          <button
            type="button"
            className="map-only"
            aria-pressed={zones}
            onClick={() => {
              setZones(!zones)
              if (zones) leaveDistrict() // 끄면 도시 전체 화면으로 돌아간다
            }}
          >
            구 영역
          </button>
          <button type="button" className="map-only" aria-pressed={layers.cctv} onClick={toggleCctv}>CCTV</button>
        </div>
      )}
      {zones && !showDistrict && !isBare && view === 'daegu' && scene === 'city' && <p className="hint zone-hint">구를 누르면 다가가서 정보를 보여줍니다.</p>}
      {view === 'daegu' && scene === 'city' && showDistrict && (
        <DistrictPanel name={district} weather={live.districts} air={air} population={data.population} onClose={leaveDistrict} />
      )}
      {view === 'daegu' && scene === 'city' && showInfo && !showDistrict && (
        <Panel
          sunMode={sunMode}
          onSunMode={setSunMode}
          onFold={() => setInfoOpen(false)}
          live={{ ...live, air, cctv: cctvList }}
          cctv={{ ...cctv, loading: cctvLoading }}
          onCctv={toggleCctv}
          tab={tab}
          onTab={(next) => {
            setTab(next)
            setSelectedId(null)
          }}
          selectedId={selectedId}
          onSelect={select}
          layers={layers}
          onLayer={(name) => setLayers((old) => ({ ...old, [name]: !old[name] }))}
          buildings={buildings}
        />
      )}
      {video && view === 'daegu' && scene === 'city' && !isBare && (
        <CctvWindow key={video.id} item={video} loading={cctvLoading} message={cctvList?.message} onRefresh={refreshCctv} onClose={closeVideo} />
      )}
      {failed && <p className="error" role="alert">지도 파일을 불러오지 못했습니다. 새로고침해 주세요.</p>}
      <footer>
        {scene === 'globe'
          ? '지구 NASA Blue Marble · 경계 Natural Earth · 대기질 한국환경공단 에어코리아(확정 전 실시간 자료)'
          : <>지도 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> 기여자 · 지형 AWS Terrain Tiles · 대기질 에어코리아(확정 전 실시간 자료) · 교통 대구광역시 · CCTV 국가교통정보센터 · 날씨 기상청 · 인구 행정안전부 · 층수 국토교통부 · 높이 2배 강조</>}
      </footer>
    </div>
  )
}
