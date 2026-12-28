import { ShapeUtils, Vector2 } from 'three'
import { RAISE, createGround, findDistrict, isInside, loadTerrain, toMap } from '../lib/geo.js'

// 건물 4만여 개를 한 덩어리의 3D 모양으로 만든다.
// 오래 걸리는 계산이라 화면이 멈추지 않도록 별도의 일꾼(Web Worker)에서 한다.

const FLOOR = 0.003 * RAISE // 한 층 3m
const EDGE = 0.0012 // 옥상 테두리의 폭 (km)

// 외벽의 종류. Buildings.jsx가 이 번호를 보고 창문 모양을 고른다. 0은 창문 없는 벽
const BLANK = 0
const STYLES = { apartment: 1, office: 2, public: 2, industrial: 3, house: 4 }
const COLUMN = { apartment: 0.004, office: 0.0028, public: 0.0035, industrial: 0.006, house: 0.0036 } // 창문 한 칸의 폭 (km)
const WALLS = {
  apartment: [[250, 245, 234], [240, 232, 216], [232, 234, 234], [246, 236, 222]],
  office: [[196, 208, 214], [214, 212, 204], [178, 192, 202]],
  public: [[214, 186, 160], [226, 216, 198]],
  industrial: [[176, 190, 198], [196, 200, 198]],
  house: [[206, 196, 180], [196, 198, 196], [186, 146, 122], [214, 206, 192]],
}
const ROOFS = { industrial: [112, 140, 164] }
const GREEN_ROOF = [104, 146, 124] // 우리나라 낮은 건물에 흔한 초록색 방수 옥상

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

  // 건물마다 벽(모서리마다 4점), 옥상 테두리와 안쪽(2점), 옥탑(4모서리)이 들어갈 만큼 잡아 둔다.
  let vertexCount = 0
  let indexCount = 0
  for (const { geometry } of buildings.features) {
    const corners = geometry.coordinates[0].length - 1
    vertexCount += corners * 6 + 24
    indexCount += corners * 15 + 36
  }
  const position = new Float32Array(vertexCount * 3)
  const normal = new Int8Array(vertexCount * 3)
  const color = new Uint8Array(vertexCount * 3)
  const wall = new Float32Array(vertexCount * 3) // [창문 칸, 층, 외벽 종류 + 건물마다 다른 소수]
  const index = new Uint32Array(indexCount)
  let v = 0
  let n = 0
  const add = (x, y, z, nx, ny, nz, rgb, shade, column = 0, floor = 0, style = BLANK) => {
    position.set([x, y, z], v * 3)
    normal.set([nx * 127, ny * 127, nz * 127], v * 3)
    color.set(rgb.map((c) => Math.min(255, c * shade)), v * 3)
    wall.set([column, floor, style], v * 3)
    v += 1
  }

  // 벽을 두르고, 변마다의 바깥 방향을 돌려준다.
  const addWalls = (outline, bottom, top, rgb, shade, getWindows) =>
    outline.map((a, i) => {
      const b = outline[(i + 1) % outline.length]
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6
      const nx = -(b.y - a.y) / length
      const nz = (b.x - a.x) / length
      const [columns, floors, style] = getWindows(length)
      const start = v
      add(a.x, bottom, a.y, nx, 0, nz, rgb, shade, 0, 0, style) // 땅에 닿는 쪽을 어둡게
      add(b.x, bottom, b.y, nx, 0, nz, rgb, shade, columns, 0, style)
      add(b.x, top, b.y, nx, 0, nz, rgb, 1, columns, floors, style)
      add(a.x, top, a.y, nx, 0, nz, rgb, 1, 0, floors, style)
      index.set([start, start + 1, start + 2, start, start + 2, start + 3], n)
      n += 6
      return [nx, nz]
    })

  const addRoof = (outline, top, rgb, shade) => {
    const start = v
    outline.forEach((p) => add(p.x, top, p.y, 0, 1, 0, rgb, shade))
    for (const [a, b, c] of ShapeUtils.triangulateShape(outline, [])) {
      index.set([start + c, start + b, start + a], n) // 지붕이 위를 보는 순서
      n += 3
    }
  }

  const addBuilding = ({ properties: { levels, kind }, geometry }) => {
    const corners = geometry.coordinates[0].slice(0, -1)
    const outline = corners.map(([lon, lat]) => new Vector2(...toMap(lon, lat)))
    // 벽이 바깥을 보도록 도는 방향을 맞춘다.
    if (!ShapeUtils.isClockWise(outline)) outline.reverse()
    const bottom = Math.min(...corners.map(([lon, lat]) => ground(lon, lat)))
    const top = bottom + levels * FLOOR + 0.004
    const area = Math.abs(ShapeUtils.area(outline)) * 1e6 // m²

    // 건물 위치로 정한 0~1의 값. 다시 만들어도 같은 건물은 늘 같은 색이 된다.
    const seed = Math.abs(Math.sin(corners[0][0] * 91234.5 + corners[0][1] * 47321.7) * 43758.5) % 1
    const colors = WALLS[kind]
    const rgb = colors[Math.floor(seed * colors.length)].map((c) => c * (0.9 + ((seed * 17) % 1) * 0.12))
    const isGreen = kind === 'house' && levels <= 5 && (seed * 7) % 1 < 0.35
    const roof = isGreen ? GREEN_ROOF : (ROOFS[kind] ?? rgb)

    const longest = Math.max(...outline.map((a, i) => a.distanceTo(outline[(i + 1) % outline.length])))
    const normals = addWalls(outline, bottom, top, rgb, 0.6, (length) => {
      // 판처럼 긴 아파트의 좁은 옆면에는 창문이 없다.
      const isSide = kind === 'apartment' && longest > 0.025 && length < 0.016
      const columns = Math.round(length / COLUMN[kind])
      return [Math.max(1, columns), levels, isSide || !columns ? BLANK : STYLES[kind] + 0.02 + seed * 0.95]
    })

    if (area < 120) {
      addRoof(outline, top, roof, 0.95)
      return
    }
    // 옥상: 밝은 테두리를 두르고 안쪽은 조금 어둡게 한다.
    const inner = outline.map((p, i) => {
      const [ax, az] = normals[(i + outline.length - 1) % outline.length]
      const [bx, bz] = normals[i]
      const reach = EDGE / Math.max(0.5, 1 + ax * bx + az * bz)
      return new Vector2(p.x - (ax + bx) * reach, p.y - (az + bz) * reach)
    })
    const start = v
    for (const p of outline) add(p.x, top, p.y, 0, 1, 0, rgb, 1.06)
    for (const p of inner) add(p.x, top, p.y, 0, 1, 0, rgb, 1.06)
    outline.forEach((_, i) => {
      const next = (i + 1) % outline.length
      const [a, b, c, d] = [start + i, start + next, start + outline.length + next, start + outline.length + i]
      index.set([a, b, c, a, c, d], n)
      n += 6
    })
    addRoof(inner, top, roof, isGreen ? 1 : 0.8)

    // 옥탑: 5층이 넘는 건물 가운데에 승강기 탑을 하나 올린다.
    if (levels < 5 || area < 200 || kind === 'industrial') return
    const center = outline.reduce((sum, p) => sum.add(p), new Vector2()).divideScalar(outline.length)
    if (!isInside([center.x, center.y], inner.map((p) => [p.x, p.y]))) return
    const side = outline.findIndex((a, i) => a.distanceTo(outline[(i + 1) % outline.length]) === longest)
    const along = outline[(side + 1) % outline.length].clone().sub(outline[side]).normalize()
    const size = Math.min(0.0045, Math.sqrt(area) / 1000 / 5)
    const box = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(
      ([a, b]) => new Vector2(center.x + (along.x * a - along.y * b * 0.7) * size, center.y + (along.y * a + along.x * b * 0.7) * size),
    )
    if (!ShapeUtils.isClockWise(box)) box.reverse()
    addWalls(box, top, top + FLOOR * 1.1, rgb, 0.8, () => [0, 0, BLANK])
    addRoof(box, top + FLOOR * 1.1, rgb, 0.92)
  }
  const ranges = groups.map((group) => {
    const start = n
    group.buildings.forEach(addBuilding)
    return { start, count: n - start }
  })
  // 넉넉히 잡아 둔 뒤쪽의 빈자리는 잘라 낸다.
  const mesh = {
    position: position.slice(0, v * 3),
    normal: normal.slice(0, v * 3),
    color: color.slice(0, v * 3),
    wall: wall.slice(0, v * 3),
    index: index.slice(0, n),
  }
  self.postMessage({ ...mesh, ranges }, Object.values(mesh).map((array) => array.buffer))
}

build().catch(() => self.postMessage({ failed: true }))
