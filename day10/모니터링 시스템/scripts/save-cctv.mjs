// ITS에서 대구 CCTV 목록을 받아 public/data/daegu-cctv.json에 저장한다. 실행: npm run cctv
import fs from 'node:fs/promises'
import { getCctv } from '../server/live.js'
import { findDistrict } from '../src/lib/geo.js'

try {
  process.loadEnvFile('.env')
} catch {
  // .env가 없으면 아래에서 안내한다.
}
if (!process.env.ITS_KEY) {
  console.error('.env에 ITS_KEY를 넣은 뒤 다시 실행해 주세요.')
  process.exit(1)
}
const { items } = await getCctv(process.env)
if (!items.length) {
  console.error('받은 CCTV가 없어서 파일을 바꾸지 않았습니다.')
  process.exit(1)
}
// ITS는 네모난 범위로 주므로 대구 밖(구미, 경산 등)을 뺀다.
const districts = JSON.parse(await fs.readFile('public/data/daegu-districts.geojson'))
const inDaegu = items.filter((item) => findDistrict(districts, item.lon, item.lat) >= 0)
// 영상 주소는 곧 만료되므로 이름과 위치만 저장한다.
const list = inDaegu.map(({ id, name, lon, lat }) => ({ id, name, lon, lat }))
await fs.writeFile('public/data/daegu-cctv.json', JSON.stringify({ source: 'its', items: list }))
console.log(`CCTV ${list.length}개를 저장했습니다.`)
