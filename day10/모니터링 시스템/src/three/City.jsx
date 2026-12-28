import Buildings from './Buildings.jsx'
import Land from './Land.jsx'
import Pins from './Pins.jsx'
import Roads from './Roads.jsx'
import Sky from './Sky.jsx'
import Subway from './Subway.jsx'
import Weather from './Weather.jsx'
import Zones from './Zones.jsx'

const night = { value: 0 } // 밤의 정도. Sky가 정하고 Roads와 Buildings가 쓴다

// 대구 3D 지도: 하늘, 날씨, 땅, 도로, 지하철, 건물, 핀
export default function City({ data, active, layers, traffic, road, pins, tab, selectedId, onSelect, onBuildings, sunMode, weather, zones, district, onPickDistrict, pickRef }) {
  const { terrain, map, districts, subway } = data
  if (!terrain || !districts) return null

  const chosen = districts.features.findIndex((f) => f.properties.name === district)

  return (
    <group visible={active}>
      <Sky mode={sunMode} active={active} night={night} cloudy={weather?.cloudy} shadows={layers.shadows && layers.buildings} />
      {active && weather?.falling && <Weather kind={weather.falling} wind={weather.wind} />}
      <Land night={night} terrain={terrain} map={map} districts={districts} showBorder={!zones} />
      {active && zones && <Zones districts={districts} terrain={terrain} selected={chosen} onPick={onPickDistrict} pickRef={pickRef} />}
      {map && <Roads night={night} map={map} ground={terrain.ground} traffic={traffic} showTraffic={layers.traffic} selected={road} />}
      {subway && layers.subway && <Subway subway={subway} ground={terrain.ground} />}
      <group visible={layers.buildings}>
        <Buildings night={night} onState={onBuildings} zones={zones} selected={chosen} />
      </group>
      {active && <Pins pins={pins} tab={tab} selectedId={selectedId} onSelect={onSelect} />}
    </group>
  )
}
