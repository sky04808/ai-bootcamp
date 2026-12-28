import { useEffect, useState } from 'react'
import { createGround } from './geo.js'

const FILES = {
  korea: 'korea.geojson',
  provinces: 'provinces.geojson',
  districts: 'daegu-districts.geojson',
  map: 'daegu-wide-map.geojson',
  around: 'daegu-around.geojson', // 대구 밖의 숲, 강, 큰 도로
  cctv: 'daegu-cctv.json',
  subway: 'daegu-subway.geojson',
  population: 'daegu-population.json',
}

// 지형은 계산이 많아 terrain.worker.js가 만든다.
function startTerrain(onDone, onFail) {
  const worker = new Worker(new URL('../three/terrain.worker.js', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }) => {
    worker.terminate()
    if (data.failed) onFail()
    else onDone({ ...data.terrain, relief: data.relief, ground: createGround(data.terrain) })
  }
  worker.onerror = onFail
  return worker
}

// 지도 파일을 받는다. 준비되는 대로 화면에 쓴다. 용량이 큰 건물은 buildings.worker.js가 따로 받는다.
export default function useMapData() {
  const [data, setData] = useState({})
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    Object.entries(FILES).forEach(async ([name, file]) => {
      try {
        const response = await fetch(`/data/${file}`, { signal: controller.signal })
        if (!response.ok) throw new Error(file)
        const value = await response.json()
        setData((old) => ({ ...old, [name]: value }))
      } catch (error) {
        if (error.name !== 'AbortError') setFailed(true)
      }
    })
    const worker = startTerrain(
      (terrain) => setData((old) => ({ ...old, terrain })),
      () => setFailed(true),
    )
    return () => {
      controller.abort()
      worker.terminate()
    }
  }, [])

  return { data, failed }
}
