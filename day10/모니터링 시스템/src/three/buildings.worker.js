import { ShapeUtils, Vector2 } from 'three'
import { RAISE, createGround, findDistrict, loadTerrain, toMap } from '../lib/geo.js'

// 건물 4만여 개를 한 덩어리의 3D 모양으로 만든다.
// 오래 걸리는 계산이라 화면이 멈추지 않도록 별도의 일꾼(Web Worker)에서 한다.

const FLOOR = 0.003 * RAISE // 한 층 3m
const LOW = [118, 134, 141] // 낮은 건물 색
const HIGH = [246, 240, 226] // 높은 건물 색

async function getJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(url)
  return response.json()
}

async function build() {
  const [buildings, districts, { terrain }] = await Promise.all([
    getJson('/data/daegu-buildings.geojson'),
    getJson('/data/daegu-districts.geojson'),
    loadTerrain('/data/daegu-terrain.png'),
  ])
  const ground = createGround(terrain)

  // 구마다 따로 밝기를 바꿀 수 있도록 같은 구의 건물끼리 이어서 만든다. 마지막 묶음은 어느 구에도 들지 않는 건물이다.
  const count = districts.features.length
  const groups = Array.from({ length: count + 1 }, () => ({ buildings: [] }))
  for (const building of buildings.features) {
    const index = findDistrict(districts, ...building.geometry.coordinates[0][0])
    groups[index < 0 ? count : index].buildings.push(building)
  }

  let vertexCount = 0
  let indexCount = 0
  for (const { geometry } of buildings.features) {
    const corners = geometry.coordinates[0].length - 1
    vertexCount += corners * 5 // 벽 4 + 지붕 1
    indexCount += corners * 6 + (corners - 2) * 3
  }
  const position = new Float32Array(vertexCount * 3)
  const normal = new Int8Array(vertexCount * 3)
  const color = new Uint8Array(vertexCount * 3)
  const index = new Uint32Array(indexCount)
  let v = 0
  let n = 0
  const add = (x, y, z, nx, ny, nz, rgb, shade) => {
    position.set([x, y, z], v * 3)
    normal.set([nx * 127, ny * 127, nz * 127], v * 3)
    color.set(rgb.map((c) => c * shade), v * 3)
    v += 1
  }

  const addBuilding = ({ properties, geometry }) => {
    const corners = geometry.coordinates[0].slice(0, -1)
    const outline = corners.map(([lon, lat]) => new Vector2(...toMap(lon, lat)))
    // 벽이 바깥을 보도록 도는 방향을 맞춘다.
    if (!ShapeUtils.isClockWise(outline)) outline.reverse()
    const bottom = Math.min(...corners.map(([lon, lat]) => ground(lon, lat)))
    const top = bottom + properties.levels * FLOOR + 0.004
    const t = Math.min(1, properties.levels / 30)
    const rgb = LOW.map((c, i) => c + (HIGH[i] - c) * t)

    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const nx = -(b.y - a.y) / length
      const nz = (b.x - a.x) / length
      const start = v
      add(a.x, bottom, a.y, nx, 0, nz, rgb, 0.55) // 땅에 닿는 쪽을 어둡게
      add(b.x, bottom, b.y, nx, 0, nz, rgb, 0.55)
      add(b.x, top, b.y, nx, 0, nz, rgb, 1)
      add(a.x, top, a.y, nx, 0, nz, rgb, 1)
      index.set([start, start + 1, start + 2, start, start + 2, start + 3], n)
      n += 6
    })
    const start = v
    outline.forEach((p) => add(p.x, top, p.y, 0, 1, 0, rgb, 1))
    for (const [a, b, c] of ShapeUtils.triangulateShape(outline, [])) {
      index.set([start + c, start + b, start + a], n) // 지붕이 위를 보는 순서
      n += 3
    }
  }
  const ranges = groups.map((group) => {
    const start = n
    group.buildings.forEach(addBuilding)
    return { start, count: n - start }
  })
  const used = index.slice(0, n)
  self.postMessage({ position, normal, color, index: used, ranges }, [
    position.buffer, normal.buffer, color.buffer, used.buffer,
  ])
}

build().catch(() => self.postMessage({ failed: true }))
