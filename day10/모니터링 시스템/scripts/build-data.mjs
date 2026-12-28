// 지도 자료를 내려받아 public/data와 public/textures에 저장한다. 실행: npm run data
// 받은 원본은 .cache에 남겨서 다시 실행할 때는 변환만 한다. 새로 받으려면 .cache를 지운다.
import fs from 'node:fs/promises'
import { PNG } from 'pngjs'
import { addToCells, findRecord, getCell, isInside, loadRegistry } from './registry.mjs'
import { TERRAIN_BOUNDS as BOUNDS, TERRAIN_SIZE, blur, findDistrict } from '../src/lib/geo.js'
import { KIND_NAMES } from '../src/lib/kinds.js'

const OUT = 'public/data'
const CACHE = '.cache'
const NATURAL_EARTH =
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson'
const DAEGU = ';area(3602395674)->.a;' // OSM의 대구광역시(군위군 포함) 관계 번호 2395674

const round = (value, digits = 5) => Number(value.toFixed(digits))
const save = async (name, data) => {
  const text = JSON.stringify(data)
  await fs.writeFile(`${OUT}/${name}`, text)
  console.log(`${name}  ${(text.length / 1e6).toFixed(2)}MB`)
}

async function cached(name, download) {
  const path = `${CACHE}/${name}`
  try {
    return await fs.readFile(path)
  } catch {
    const response = await download()
    if (!response.ok) throw new Error(`${name} 내려받기 실패: ${response.status}`)
    const data = Buffer.from(await response.arrayBuffer())
    await fs.writeFile(path, data)
    return data
  }
}
const getFile = (name, url) => cached(name, () => fetch(url))
const getOsm = async (name, query, area = DAEGU) =>
  JSON.parse(
    await cached(name, () =>
      fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'User-Agent': 'osm-data-script' },
        body: new URLSearchParams({ data: `[out:json][timeout:250]${area}${query}` }),
      }),
    ),
  ).elements

// ---- 도형 도구 ----

// 점이 거의 일직선에 있으면 지운다. (Douglas-Peucker, tolerance 단위는 도)
function simplify(points, tolerance) {
  if (points.length < 5) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, ay] = points[a]
    const [bx, by] = points[b]
    const length = Math.hypot(bx - ax, by - ay)
    let far = 0
    let index = -1
    for (let i = a + 1; i < b; i += 1) {
      const [x, y] = points[i]
      const distance = length
        ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length
        : Math.hypot(x - ax, y - ay)
      if (distance > far) [far, index] = [distance, i]
    }
    if (far > tolerance) {
      keep[index] = 1
      stack.push([a, index], [index, b])
    }
  }
  return points.filter((_, i) => keep[i])
}

const line = (geometry) => geometry.map((p) => [round(p.lon), round(p.lat)])
const isClosed = (points) =>
  points.length > 3 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1]

// 조각난 선들을 이어서 닫힌 고리로 만든다.
function joinRings(pieces) {
  const rest = pieces.map((piece) => [...piece])
  const rings = []
  while (rest.length) {
    let ring = rest.pop()
    let found = true
    while (!isClosed(ring) && found) {
      const end = ring.at(-1).join()
      const index = rest.findIndex((p) => p[0].join() === end || p.at(-1).join() === end)
      found = index >= 0
      if (found) {
        const [next] = rest.splice(index, 1)
        if (next[0].join() !== end) next.reverse()
        ring = ring.concat(next.slice(1))
      }
    }
    if (isClosed(ring)) rings.push(ring)
  }
  return rings
}

function inRing([x, y], ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function area(ring) {
  let sum = 0
  for (let i = 1; i < ring.length; i += 1) {
    sum += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1]
  }
  return (Math.abs(sum) / 2) * 90200 * 111000 // m²
}

// OSM 관계를 GeoJSON MultiPolygon으로 바꾼다. 구멍은 그것을 감싼 바깥 고리에 넣는다.
function toMultiPolygon(relation, tolerance) {
  const rings = (isInner) =>
    joinRings(
      relation.members
        .filter((m) => m.type === 'way' && m.geometry && (m.role === 'inner') === isInner)
        .map((m) => line(m.geometry)),
    ).map((ring) => simplify(ring, tolerance))
  const polygons = rings(false).map((ring) => [ring])
  for (const hole of rings(true)) {
    polygons.find((polygon) => inRing(hole[0], polygon[0]))?.push(hole)
  }
  return { type: 'MultiPolygon', coordinates: polygons }
}

const feature = (properties, geometry) => ({ type: 'Feature', properties, geometry })
const collection = (features) => ({ type: 'FeatureCollection', features })

// ---- 1. 지구와 대한민국 ----

async function buildWorld() {
  const earth = await getFile(
    'earth.jpg',
    'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x5400x2700.jpg',
  )
  await fs.writeFile('public/textures/earth-july.jpg', earth)

  const shrink = (geometry, tolerance) => ({
    type: 'MultiPolygon',
    coordinates: (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
      .map((polygon) =>
        polygon
          .map((ring) => ring.map(([x, y]) => [round(x, 4), round(y, 4)]))
          // 독도처럼 아주 작은 섬은 줄이면 사라지므로 원본 그대로 둔다.
          .map((ring) => [ring, simplify(ring, tolerance)])
          .map(([ring, small]) => (small.length > 3 ? small : ring)),
      ),
  })

  // 대한민국 관점판: 독도 등이 우리나라 기준으로 표시된 경계
  const countries = JSON.parse(
    await getFile('kor.geojson', `${NATURAL_EARTH}/ne_10m_admin_0_countries_kor.geojson`),
  )
  const korea = countries.features.find((f) => f.properties.ADMIN === 'South Korea')
  await save('korea.geojson', collection([feature({ name: '대한민국' }, shrink(korea.geometry, 0.002))]))

  const states = JSON.parse(
    await getFile('adm1.geojson', `${NATURAL_EARTH}/ne_10m_admin_1_states_provinces.geojson`),
  )
  // 이름이 바뀐 곳은 지금의 이름으로 고친다.
  const RENAMED = { 강원도: '강원특별자치도', 전라북도: '전북특별자치도' }
  const detail = (geometry) => ({
    type: 'MultiPolygon',
    coordinates: (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).map((polygon) =>
      polygon.map((ring) => ring.map(([x, y]) => [round(x, 4), round(y, 4)])),
    ),
  })
  const provinces = states.features
    .filter((f) => f.properties.adm0_a3 === 'KOR')
    .map(({ properties: { name_ko: name }, geometry }) => feature({ name: RENAMED[name] ?? name }, detail(geometry)))
  // 시도 자료에는 독도가 없다. 대한민국 관점판 경계에 있는 독도를 경상북도에 넣는다.
  const dokdo = detail(korea.geometry).coordinates.filter(([ring]) => ring[0][0] > 131.5)
  provinces.find((f) => f.properties.name === '경상북도').geometry.coordinates.push(...dokdo)
  await save('provinces.geojson', collection(provinces))
}

const getBuildings = () => getOsm('buildings.json', 'way["building"](area.a);out tags geom;')

// ---- 2. 대구 구·군 경계 ----

async function buildDistricts() {
  const relations = await getOsm('districts.json', 'rel["admin_level"="6"](area.a);out geom;')
  const spots = (await getBuildings()).map(({ geometry: [p] }) => [round(p.lon), round(p.lat)])
  const features = relations.map((relation) => {
    const geometry = toMultiPolygon(relation, 0.0002)
    // 이름표 위치: 산이 아니라 시가지에 오도록, 건물들의 가운데(중앙값)에서 가장 가까운 건물 자리로 한다.
    const inside = spots.filter((spot) => geometry.coordinates.some((polygon) => inRing(spot, polygon[0])))
    const middle = [0, 1].map((axis) => inside.map((spot) => spot[axis]).sort((a, b) => a - b)[inside.length >> 1])
    const distance = ([x, y]) => Math.hypot(x - middle[0], y - middle[1])
    const center = inside.reduce((a, b) => (distance(b) < distance(a) ? b : a))
    return feature({ name: relation.tags.name, center }, geometry)
  })
  await save('daegu-districts.geojson', collection(features))
}

// ---- 3. 대구 건물 ----

// 층수를 모르는 건물에 쓰는 어림값
const GUESS = { apartments: 12, commercial: 4, industrial: 2, retail: 2, school: 4, university: 5, hospital: 6, office: 6, house: 2, roof: 1, garage: 1, shed: 1 }

// 외벽의 모양과 색을 고를 때 쓰는 건물 종류
const KINDS = {
  apartment: ['apartments', 'dormitory'],
  office: ['commercial', 'retail', 'office', 'hotel', 'hospital', 'train_station'],
  public: ['school', 'university', 'college', 'public', 'civic', 'government', 'church'],
  industrial: ['industrial', 'hangar', 'warehouse', 'roof', 'garage', 'garages', 'shed'],
}
// 건축물대장의 용도 이름으로 고를 때
const USES = {
  apartment: /공동주택/,
  industrial: /공장|창고|동\.식물|자동차|위험물|쓰레기|발전시설/,
  public: /교육|노유자|종교|문화|수련|운동|교정|공공|파출소/,
  office: /근린생활|업무|판매|숙박|의료|위락|운수|방송/,
  house: /단독주택|다가구|다세대/,
}
function getKind(type, use, levels) {
  const isTall = levels >= 6
  const named = Object.keys(KINDS).find((kind) => KINDS[kind].includes(type))
  const kind = named ?? Object.keys(USES).find((key) => USES[key].test(use))
  if (kind === 'apartment' && !isTall) return 'house' // 낮은 빌라와 연립은 주택처럼 그린다
  return kind ?? (isTall ? 'apartment' : 'house') // 종류를 모르면 높은 건물은 아파트, 낮은 건물은 주택으로 본다
}

// 층수는 OSM에 적힌 값, 건축물대장의 값, 어림값 순서로 쓴다.
async function buildBuildings() {
  const registry = await loadRegistry()
  if (!registry) {
    // 대장 파일 없이 다시 만들면 실제 층수가 어림값으로 돌아가므로 지금 있는 결과를 그대로 둔다.
    console.log('  공공데이터 폴더에 GIS건물통합정보가 없어 건물은 다시 만들지 않습니다. (받는 법: scripts/registry.mjs)')
    return
  }
  const ways = await getBuildings()
  const features = []
  const count = { OSM: 0, 건축물대장: 0, 어림: 0 }
  for (const { tags, geometry } of ways) {
    const ring = simplify(line(geometry), 0.000008)
    if (!isClosed(ring) || area(ring) < 40) continue
    const height = Number.parseFloat(tags.height)
    const mapped = Number(tags['building:levels']) || (height ? Math.round(height / 3.2) : 0)
    const record = findRecord(registry, ring, (item) => item.floors > 0)
    // OSM에 아파트로 그려진 자리에 대장이 3층 이하면, 재건축 전 건물이나 상가를 잘못 짚은 것이다.
    const isWrong = tags.building === 'apartments' && record?.floors <= 3
    const listed = isWrong ? 0 : record?.floors
    const levels = mapped || listed || GUESS[tags.building] || 3
    count[mapped ? 'OSM' : listed ? '건축물대장' : '어림'] += 1
    const properties = { levels, kind: getKind(tags.building, isWrong ? '' : (record?.use ?? ''), levels) }
    if (!mapped && !listed) properties.guess = 1
    if (tags.name) properties.name = tags.name
    features.push(feature(properties, { type: 'Polygon', coordinates: [ring] }))
  }
  await save('daegu-buildings.geojson', collection(features))
  console.log(`  건물 ${features.length}개, 층수의 출처`, count)
  await buildMoreBuildings(registry, features)
}

// OSM에 건물이 덜 그려진 동네를 건축물대장의 건물로 채운다. 층수를 아는 60㎡ 이상 건물만 넣는다.
// 수가 많아 숫자만 이어 붙인 파일로 저장한다. (읽는 곳: src/three/buildings.worker.js)
//   건물마다 [모서리 수, 층수, 종류 번호, 구 번호] 1바이트씩, 첫 모서리 위치 4바이트씩, 다음 모서리까지의 차이 2바이트씩
async function buildMoreBuildings(registry, features) {
  const districts = JSON.parse(await fs.readFile(`${OUT}/daegu-districts.geojson`))
  const cells = new Map()
  for (const { geometry } of features) addToCells(cells, geometry.coordinates[0], geometry.coordinates[0])
  const isTaken = (point) => (cells.get(getCell(...point)) ?? []).some((ring) => isInside(point, ring))

  const items = registry.all
    .filter((item) => item.floors > 0)
    .map((item) => ({ ...item, ring: simplify(item.ring, 0.000012), size: area(item.ring) }))
    .filter((item) => item.size >= 60 && item.ring.length > 3 && item.ring.length < 256)
    .sort((a, b) => b.size - a.size)
  const chunks = []
  for (const { ring, floors, use } of items) {
    const corners = ring.slice(0, -1)
    const center = [0, 1].map((k) => corners.reduce((sum, p) => sum + p[k], 0) / corners.length)
    if (isTaken(center) || corners.some(isTaken)) continue
    addToCells(cells, ring, ring)
    const points = corners.map((p) => p.map((v) => Math.round(v * 1e6)))
    const chunk = Buffer.alloc(12 + (points.length - 1) * 4)
    const district = findDistrict(districts, ...center)
    chunk.set([points.length, Math.min(255, floors), KIND_NAMES.indexOf(getKind('', use, floors)), district < 0 ? 255 : district])
    chunk.writeInt32LE(points[0][0], 4)
    chunk.writeInt32LE(points[0][1], 8)
    for (let i = 1; i < points.length; i += 1) {
      chunk.writeInt16LE(points[i][0] - points[i - 1][0], 8 + i * 4)
      chunk.writeInt16LE(points[i][1] - points[i - 1][1], 10 + i * 4)
    }
    chunks.push(chunk)
  }
  const data = Buffer.concat(chunks)
  await fs.writeFile(`${OUT}/daegu-more-buildings.bin`, data)
  console.log(`daegu-more-buildings.bin  ${(data.length / 1e6).toFixed(2)}MB\n  채운 건물 ${chunks.length}개`)
}

// ---- 4. 대구 도로, 숲, 하천 ----

// OSM의 숲, 공원, 물, 강을 지도 도형으로 바꾼다. tolerance가 클수록 모양이 단순해진다.
function makeNature(item, tolerance) {
  const { tags } = item
  if (tags.waterway) {
    const coordinates = simplify(line(item.geometry), tolerance / 5)
    return [feature({ kind: 'river', name: tags.name ?? '' }, { type: 'LineString', coordinates })]
  }
  let kind = 'forest'
  if (tags.natural === 'water') kind = 'water'
  else if (tags.leisure === 'park') kind = 'park'
  if (item.type === 'relation') return [feature({ kind }, toMultiPolygon(item, tolerance))]
  const ring = simplify(line(item.geometry), tolerance)
  return isClosed(ring) ? [feature({ kind }, { type: 'Polygon', coordinates: [ring] })] : []
}

async function buildMap() {
  const roads = await getOsm(
    'roads.json',
    'way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"](area.a);out tags geom;',
  )
  const green = await getOsm(
    'green.json',
    '(way["natural"~"^(wood|water)$"](area.a);way["landuse"="forest"](area.a);way["waterway"="river"](area.a);way["leisure"="park"](area.a);rel["natural"~"^(wood|water)$"](area.a);rel["landuse"="forest"](area.a););out geom;',
  )
  const features = roads.map(({ tags, geometry }) =>
    feature(
      { kind: 'road', level: tags.highway, name: tags.name ?? '' },
      { type: 'LineString', coordinates: simplify(line(geometry), 0.00002) },
    ),
  )
  features.push(...green.flatMap((item) => makeNature(item, 0.00005)))
  await save('daegu-wide-map.geojson', collection(features))
  await buildAround(new Set([...roads, ...green].map((item) => `${item.type}${item.id}`)))
}

// 대구 경계에서 숲과 강, 큰 도로가 뚝 끊기지 않도록 지형이 있는 네모 범위의 주변 지역도 만든다.
//   inside: 대구 지도에 이미 들어 있는 것들의 번호. 두 번 그리지 않는다
async function buildAround(inside) {
  const box = `[bbox:${BOUNDS.south},${BOUNDS.west},${BOUNDS.north},${BOUNDS.east}];`
  const isNew = (item) => !inside.has(`${item.type}${item.id}`)
  const roads = (await getOsm('around-roads.json', 'way["highway"~"^(motorway|trunk|primary|secondary)$"];out tags geom;', box)).filter(isNew)
  const green = (
    await getOsm(
      'around-green.json',
      '(way["natural"~"^(wood|water)$"];way["landuse"="forest"];way["waterway"="river"];rel["natural"~"^(wood|water)$"];rel["landuse"="forest"];);out geom;',
      box,
    )
  ).filter(isNew)
  const features = green
    .flatMap((item) => makeNature(item, 0.0002))
    .filter(({ geometry }) => geometry.type !== 'Polygon' || area(geometry.coordinates[0]) > 10000) // 1만㎡보다 작은 연못은 뺀다
  // 땅이 하늘색으로 흐려지는 가장자리(Land.jsx)에는 도로를 두지 않는다.
  const [padX, padY] = [(BOUNDS.east - BOUNDS.west) * 0.04, (BOUNDS.north - BOUNDS.south) * 0.027]
  const isIn = ([lon, lat]) =>
    lon > BOUNDS.west + padX && lon < BOUNDS.east - padX && lat > BOUNDS.south + padY && lat < BOUNDS.north - padY
  for (const { tags, geometry } of roads) {
    // 가장자리로 나가는 곳에서 도로를 자른다.
    let part = []
    for (const point of [...simplify(line(geometry), 0.00005), null]) {
      if (point && isIn(point)) part.push(point)
      else {
        // 대구 밖은 소통 정보가 없으므로 이름을 넣지 않는다.
        if (part.length > 1) features.push(feature({ kind: 'road', level: tags.highway, name: '' }, { type: 'LineString', coordinates: part }))
        part = []
      }
    }
  }
  await save('daegu-around.geojson', collection(features))
}

// ---- 5. 대구 지형 높이 ----

async function buildTerrain() {
  const ZOOM = 12 // 1픽셀이 약 31m
  const count = 2 ** ZOOM
  const tileX = (lon) => ((lon + 180) / 360) * count
  const tileY = (lat) => {
    const r = (lat * Math.PI) / 180
    return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * count
  }
  const tiles = new Map()
  const jobs = []
  for (let x = Math.floor(tileX(BOUNDS.west)); x <= Math.floor(tileX(BOUNDS.east)); x += 1) {
    for (let y = Math.floor(tileY(BOUNDS.north)); y <= Math.floor(tileY(BOUNDS.south)); y += 1) {
      jobs.push(
        getFile(
          `terrain-${ZOOM}-${x}-${y}.png`,
          `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${x}/${y}.png`,
        ).then((data) => tiles.set(`${x}/${y}`, PNG.sync.read(data))),
      )
    }
  }
  await Promise.all(jobs)

  // Terrarium 형식: 색에 높이(m)가 들어 있다.
  const pixel = (px, py) => {
    const tile = tiles.get(`${Math.floor(px / 256)}/${Math.floor(py / 256)}`)
    if (!tile) return 0
    const i = ((py % 256) * 256 + (px % 256)) * 4
    return tile.data[i] * 256 + tile.data[i + 1] + tile.data[i + 2] / 256 - 32768
  }
  const [COLUMNS, ROWS] = TERRAIN_SIZE // 약 30m 간격
  const raw = new Float32Array(COLUMNS * ROWS)
  for (let row = 0; row < ROWS; row += 1) {
    const lat = BOUNDS.north - ((BOUNDS.north - BOUNDS.south) * row) / (ROWS - 1)
    const fy = tileY(lat) * 256 - 0.5
    const y = Math.floor(fy)
    const v = fy - y
    for (let column = 0; column < COLUMNS; column += 1) {
      const lon = BOUNDS.west + ((BOUNDS.east - BOUNDS.west) * column) / (COLUMNS - 1)
      const fx = tileX(lon) * 256 - 0.5
      const x = Math.floor(fx)
      const u = fx - x
      const top = pixel(x, y) * (1 - u) + pixel(x + 1, y) * u
      const bottom = pixel(x, y + 1) * (1 - u) + pixel(x + 1, y + 1) * u
      raw[row * COLUMNS + column] = top * (1 - v) + bottom * v
    }
  }

  // 갑자기 솟거나 꺼진 칸은 자료 오류이므로, 둘레(약 200m)의 가운데 값으로 메운다.
  const at = (data, column, row) =>
    data[Math.min(ROWS - 1, Math.max(0, row)) * COLUMNS + Math.min(COLUMNS - 1, Math.max(0, column))]
  const RING = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2
    return [Math.round(Math.cos(angle) * 7), Math.round(Math.sin(angle) * 7)]
  })
  let fixed = 0
  const clean = raw.map((height, i) => {
    const column = i % COLUMNS
    const row = Math.floor(i / COLUMNS)
    const middle = RING.map(([x, y]) => at(raw, column + x, row + y)).sort((a, b) => a - b)[6]
    if (height > 5 && Math.abs(height - middle) < 130) return height
    fixed += 1
    return Math.max(5, middle)
  })

  // 이 자료는 건물 지붕 높이가 섞여 있어 도심 바닥이 울퉁불퉁하다. 평평한 곳만 부드럽게 편다.
  const soft = blur(blur(clean, COLUMNS, ROWS, 4), COLUMNS, ROWS, 4)
  const heights = clean.map((height, i) => {
    const column = i % COLUMNS
    const row = Math.floor(i / COLUMNS)
    const slope =
      Math.hypot(
        at(soft, column + 4, row) - at(soft, column - 4, row),
        at(soft, column, row + 4) - at(soft, column, row - 4),
      ) / 240
    const steep = Math.min(1, Math.max(0, (slope - 0.05) / 0.1))
    return soft[i] + (height - soft[i]) * steep
  })
  let [low, high] = [Infinity, -Infinity]
  for (const height of heights) [low, high] = [Math.min(low, height), Math.max(high, height)]

  // 원본과 같은 Terrarium 형식(높이 = R × 256 + G + B ÷ 256 - 32768)의 PNG로 저장한다.
  const STEPS = 2 // 높이를 0.5m 단계로 저장한다
  const image = new PNG({ width: COLUMNS, height: ROWS })
  heights.forEach((height, i) => {
    const value = Math.round((height + 32768) * STEPS) / STEPS
    image.data.set([value >> 8, value & 255, (value % 1) * 256, 255], i * 4)
  })
  await fs.writeFile(`${OUT}/daegu-terrain.png`, PNG.sync.write(image))
  console.log(`  높이 ${low.toFixed(0)}m ~ ${high.toFixed(0)}m, 고친 칸 ${fixed}개`)
}

// ---- 6. CCTV 위치 (OSM) ----

// ITS 인증키가 없을 때 쓰는 목록이다. 키가 있으면 npm run cctv로 바꾼다.
async function buildCctv() {
  try {
    const old = JSON.parse(await fs.readFile(`${OUT}/daegu-cctv.json`))
    if (old.source === 'its') return // 이미 받아 둔 ITS 목록은 덮어쓰지 않는다
  } catch {
    // 아직 파일이 없다.
  }
  const nodes = await getOsm('osmcctv.json', 'nwr["man_made"="surveillance"](area.a);out center tags;')
  const items = nodes.map((node, index) => ({
    id: `osm-${node.id}`,
    name: node.tags.name ?? `CCTV ${index + 1}${node.tags.operator ? ` (${node.tags.operator})` : ''}`,
    lon: round(node.lon ?? node.center.lon),
    lat: round(node.lat ?? node.center.lat),
  }))
  await save('daegu-cctv.json', { source: 'osm', items })
}

// ---- 7. 도시철도 노선과 역 ----

async function buildSubway() {
  const items = await getOsm(
    'subway.json',
    'rel["route"~"^(subway|monorail)$"](area.a)->.r;(.r;node(around.r:200)["railway"="station"]["station"~"^(subway|monorail)$"];);out geom;',
  )
  const lines = [1, 2, 3].map((number) => {
    // 방향마다 관계가 하나씩 있으므로 한쪽만 쓴다.
    const relation = items.find((item) => item.type === 'relation' && item.tags.ref === String(number))
    const gap = ([a, b], [c, d]) => Math.hypot(a - c, b - d)
    const [first, second, ...rest] = relation.members.filter((m) => m.type === 'way').map((m) => line(m.geometry))
    // 첫 조각은 끝이 둘째 조각 쪽을 보게 놓고, 나머지는 방향을 맞춰 차례로 잇는다.
    const toSecond = (point) => Math.min(gap(point, second[0]), gap(point, second.at(-1)))
    const points = toSecond(first[0]) < toSecond(first.at(-1)) ? first.reverse() : first
    for (const part of [second, ...rest]) {
      if (gap(points.at(-1), part.at(-1)) < gap(points.at(-1), part[0])) part.reverse()
      points.push(...part.slice(1))
    }
    return feature(
      { line: number, color: relation.tags.colour },
      { type: 'LineString', coordinates: simplify(points, 0.00002) },
    )
  })

  // 역은 가까운 노선 위로 옮기고, 이름이 같은 환승역은 하나로 합친다.
  const stations = new Map()
  for (const { type, tags, lon, lat } of items) {
    if (type !== 'node' || !tags.name) continue
    const near = lines
      .map(({ properties, geometry }) => ({ line: properties.line, ...snap([lon, lat], geometry.coordinates) }))
      .filter(({ distance }) => distance < 0.0022)
      .sort((a, b) => a.distance - b.distance)
    if (!near.length) continue
    const name = tags.name.endsWith('역') ? tags.name : `${tags.name}역`
    const station = stations.get(name) ?? { lines: new Set(), spot: near[0].spot }
    const isTransfer = ['반월당역', '청라언덕역', '명덕역'].includes(name)
    for (const { line: number } of isTransfer ? near : near.slice(0, 1)) station.lines.add(number)
    stations.set(name, station)
  }
  const points = [...stations].map(([name, { lines: numbers, spot }]) =>
    feature({ name, lines: [...numbers].sort() }, { type: 'Point', coordinates: spot }),
  )
  await save('daegu-subway.geojson', collection([...lines, ...points]))
  for (const { properties, geometry } of lines) {
    const count = points.filter((p) => p.properties.lines.includes(properties.line)).length
    const jump = Math.max(...geometry.coordinates.slice(1).map((p, i) => Math.hypot(p[0] - geometry.coordinates[i][0], p[1] - geometry.coordinates[i][1])))
    console.log(`  ${properties.line}호선 역 ${count}개, 가장 긴 직선 ${(jump * 100).toFixed(1)}km`)
  }
}

// 선 위에서 점과 가장 가까운 자리
function snap([x, y], points) {
  let best = { distance: Infinity }
  for (let i = 1; i < points.length; i += 1) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]]
    const length = (bx - ax) ** 2 + (by - ay) ** 2 || 1
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length))
    const spot = [ax + (bx - ax) * t, ay + (by - ay) * t]
    const distance = Math.hypot(spot[0] - x, spot[1] - y)
    if (distance < best.distance) best = { distance, spot: spot.map((v) => round(v)) }
  }
  return best
}

await fs.mkdir(CACHE, { recursive: true })
await fs.mkdir(OUT, { recursive: true })
await fs.mkdir('public/textures', { recursive: true })
await buildWorld()
await buildDistricts()
await buildTerrain()
await buildBuildings()
await buildMap()
await buildCctv()
await buildSubway()
