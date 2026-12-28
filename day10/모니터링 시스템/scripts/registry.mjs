// 국토교통부 'GIS건물통합정보'(SHP)에서 실제 층수와 용도를 읽는다.
// 받는 곳: 브이월드(vworld.kr) → GIS건물통합정보 → 대구광역시 전체데이터. 압축을 풀어 공공데이터 폴더에 넣는다.
import fs from 'node:fs/promises'

const FOLDER = '공공데이터'
const CELL = 0.001 // 가까운 건물을 빨리 찾으려고 지도를 나누는 칸의 크기 (도, 약 100m)

// 평면 좌표(EPSG:5186, 미터)를 경도, 위도로 바꾼다. 횡단 메르카토르 투영의 역산
const RAD = Math.PI / 180
const A = 6378137 // GRS80 타원체의 긴반지름
const F = 1 / 298.257222101
const E2 = F * (2 - F)
const EP2 = E2 / (1 - E2)
const getArc = (lat) =>
  A * ((1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256) * lat
    - ((3 * E2) / 8 + (3 * E2 ** 2) / 32 + (45 * E2 ** 3) / 1024) * Math.sin(2 * lat)
    + ((15 * E2 ** 2) / 256 + (45 * E2 ** 3) / 1024) * Math.sin(4 * lat)
    - ((35 * E2 ** 3) / 3072) * Math.sin(6 * lat))
const ARC_START = getArc(38 * RAD)

export function toLonLat(x, y) {
  const mu = (ARC_START + y - 600000) / (A * (1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256))
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2))
  const lat = mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu)
    + ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu)
  const sin = Math.sin(lat)
  const t = Math.tan(lat) ** 2
  const c = EP2 * Math.cos(lat) ** 2
  const n = A / Math.sqrt(1 - E2 * sin ** 2)
  const r = (A * (1 - E2)) / (1 - E2 * sin ** 2) ** 1.5
  const d = (x - 200000) / n
  return [
    127 + (d - ((1 + 2 * t + c) * d ** 3) / 6 + ((5 - 2 * c + 28 * t - 3 * c ** 2 + 8 * EP2 + 24 * t ** 2) * d ** 5) / 120) / Math.cos(lat) / RAD,
    (lat - ((n * Math.tan(lat)) / r) * (d ** 2 / 2 - ((5 + 3 * t + 10 * c - 4 * c ** 2 - 9 * EP2) * d ** 4) / 24)) / RAD,
  ]
}

export function isInside([x, y], ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [[ax, ay], [bx, by]] = [ring[i], ring[j]]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}

export const getCell = (lon, lat) => `${Math.floor(lon / CELL)},${Math.floor(lat / CELL)}`

// 도형이 걸쳐 있는 모든 칸에 item을 넣는다.
export function addToCells(cells, ring, item) {
  const lons = ring.map((p) => p[0])
  const lats = ring.map((p) => p[1])
  for (let x = Math.floor(Math.min(...lons) / CELL); x <= Math.floor(Math.max(...lons) / CELL); x += 1) {
    for (let y = Math.floor(Math.min(...lats) / CELL); y <= Math.floor(Math.max(...lats) / CELL); y += 1) {
      const key = `${x},${y}`
      if (!cells.has(key)) cells.set(key, [])
      cells.get(key).push(item)
    }
  }
}

// 건물마다 { ring, floors, height, use }를 읽어 칸별로 묶는다. 파일이 없으면 null
export async function loadRegistry() {
  const name = (await fs.readdir(FOLDER).catch(() => [])).find((file) => /^AL_D010_27_\d+\.dbf$/.test(file))
  if (!name) return null
  const table = await fs.readFile(`${FOLDER}/${name}`)
  const shapes = await fs.readFile(`${FOLDER}/${name.replace('.dbf', '.shp')}`)

  // 표(DBF): 머리말에 항목 이름과 길이가 있고, 그 뒤로 같은 길이의 줄이 이어진다.
  const decoder = new TextDecoder('euc-kr')
  const headerSize = table.readUInt16LE(8)
  const rowSize = table.readUInt16LE(10)
  const fields = {}
  let offset = 1
  for (let at = 32; table[at] !== 13; at += 32) {
    const field = table.toString('latin1', at, at + 11).split('\0')[0]
    fields[field] = [offset, table[at + 16]]
    offset += table[at + 16]
  }
  const read = (row, field) => {
    const start = headerSize + row * rowSize + fields[field][0]
    return decoder.decode(table.subarray(start, start + fields[field][1])).replaceAll('\0', '').trim()
  }

  const cells = new Map()
  const all = []
  let row = 0
  // 도형(SHP): 표와 같은 순서로 건물의 모서리 좌표가 들어 있다.
  for (let at = 100; at < shapes.length; row += 1) {
    const size = shapes.readInt32BE(at + 4) * 2
    const start = at + 8
    at = start + size
    if (shapes.readInt32LE(start) !== 5) continue // 5: 다각형
    const parts = shapes.readInt32LE(start + 36)
    const end = parts > 1 ? shapes.readInt32LE(start + 48) : shapes.readInt32LE(start + 40) // 바깥 테두리만 쓴다
    const points = start + 44 + parts * 4
    const ring = Array.from({ length: end }, (_, i) => toLonLat(shapes.readDoubleLE(points + i * 16), shapes.readDoubleLE(points + i * 16 + 8)))
    const item = { ring, floors: Number(read(row, 'A26')) || 0, height: Number(read(row, 'A16')) || 0, use: read(row, 'A9') }
    all.push(item)
    addToCells(cells, ring, item)
  }
  return { cells, all }
}

// 지도 건물 안에 점을 고르게 찍어, 점이 가장 많이 들어가는 대장의 건물을 찾는다.
export function findRecord({ cells }, ring, isUseful = () => true) {
  const lons = ring.map((p) => p[0])
  const lats = ring.map((p) => p[1])
  const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)]
  const votes = new Map()
  let count = 0
  for (let i = 0; i < 8; i += 1) {
    for (let j = 0; j < 8; j += 1) {
      const point = [west + ((east - west) * (i + 0.5)) / 8, south + ((north - south) * (j + 0.5)) / 8]
      if (!isInside(point, ring)) continue
      count += 1
      for (const item of cells.get(getCell(...point)) ?? []) {
        if (isUseful(item) && isInside(point, item.ring)) votes.set(item, (votes.get(item) ?? 0) + 1)
      }
    }
  }
  const [best, score] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? []
  return best && score >= count * 0.3 ? best : null
}
