import Buildings from './Buildings.jsx'
import Land from './Land.jsx'
import Pins from './Pins.jsx'
import Roads from './Roads.jsx'
import Sky from './Sky.jsx'
import Weather from './Weather.jsx'

const night = { value: 0 } // 밤의 정도. Sky가 정하고 Buildings가 창문 불빛에 쓴다

// 대구 3D 지도: 하늘, 날씨, 땅, 도로, 건물, 핀
export default function City({ data, active, layers, traffic, road, pins, tab, selectedId, onSelect, onBuildings, sunMode, weather }) {
  const { terrain, map, districts } = data
  if (!terrain || !districts) return null

  return (
    <group visible={active}>
      <Sky mode={sunMode} active={active} night={night} cloudy={weather?.cloudy} />
      {active && weather?.falling && <Weather kind={weather.falling} wind={weather.wind} />}
      <Land terrain={terrain} map={map} districts={districts} />
      {map && <Roads map={map} ground={terrain.ground} traffic={traffic} showTraffic={layers.traffic} selected={road} />}
      <group visible={layers.buildings}>
        <Buildings night={night} onState={onBuildings} />
      </group>
      {active && <Pins pins={pins} tab={tab} selectedId={selectedId} onSelect={onSelect} />}
    </group>
  )
}
