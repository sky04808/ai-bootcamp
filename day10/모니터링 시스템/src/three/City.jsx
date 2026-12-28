import { useMemo } from 'react'
import { Color } from 'three'
import Buildings from './Buildings.jsx'
import Land from './Land.jsx'
import Pins from './Pins.jsx'
import Roads from './Roads.jsx'
import Sky from './Sky.jsx'
import Subway from './Subway.jsx'
import Weather from './Weather.jsx'
import Zones from './Zones.jsx'

const night = { value: 0 } // 밤의 정도. Sky가 정하고 땅, 도로, 건물이 쓴다
const shade = { on: false } // 지금 그림자가 보이는지. 밤이나 아주 먼 곳에서는 계산을 건너뛴다
const sky = { value: new Color() } // 하늘색. Sky가 정하고, 땅의 가장자리를 하늘에 녹일 때 쓴다

// 대구 3D 지도: 하늘, 날씨, 땅, 도로, 지하철, 건물, 핀
export default function City({ data, active, layers, traffic, road, pins, tab, selectedId, onSelect, onBuildings, sunMode, weather, zones, district, onPickDistrict, pickRef }) {
  const { terrain, districts, subway } = data
  // 대구 지도와 주변 지역을 하나로 합친다.
  const map = useMemo(
    () => data.map && data.around && { features: [...data.around.features, ...data.map.features] },
    [data.map, data.around],
  )
  if (!terrain || !districts) return null

  const chosen = districts.features.findIndex((f) => f.properties.name === district)

  return (
    <group visible={active}>
      <Sky sky={sky} shade={shade} mode={sunMode} active={active} night={night} cloudy={weather?.cloudy} shadows={layers.shadows && layers.buildings} />
      {active && weather?.falling && <Weather kind={weather.falling} wind={weather.wind} />}
      <Land shade={shade} night={night} sky={sky} terrain={terrain} map={map} districts={districts} showBorder={!zones} />
      {active && zones && <Zones districts={districts} terrain={terrain} selected={chosen} onPick={onPickDistrict} pickRef={pickRef} />}
      {map && <Roads shade={shade} night={night} map={map} ground={terrain.ground} traffic={traffic} showTraffic={layers.traffic} selected={road} />}
      {subway && layers.subway && <Subway subway={subway} ground={terrain.ground} />}
      <group visible={layers.buildings}>
        <Buildings shade={shade} night={night} onState={onBuildings} zones={zones} selected={chosen} />
      </group>
      {active && <Pins pins={pins} tab={tab} selectedId={selectedId} onSelect={onSelect} />}
    </group>
  )
}
