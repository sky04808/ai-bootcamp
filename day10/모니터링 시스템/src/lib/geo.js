import { MathUtils, Matrix4, Vector3 } from 'three'

// 지구본은 반지름이 1이고, 대구 지도는 길이 1이 실제 1km다.
export const EARTH_RADIUS = 1
export const EARTH_KM = 6371 // 지구의 실제 반지름
export const CENTER = { lon: 128.6, lat: 35.87 } // 대구 지도의 원점 (도심)
export const RAISE = 2 // 땅과 건물의 높이를 실제보다 2배로 보여준다

// daegu-terrain.png가 담고 있는 범위
export const TERRAIN_BOUNDS = { west: 128.3, east: 128.95, south: 35.57, north: 36.36 }
export const TERRAIN_SIZE = [1921, 2881] // 가로, 세로 칸 수 (약 30m 간격)
const MESH_STEP = 3 // 땅 모양은 3칸마다 한 점(약 90m)으로 만든다

const KM_PER_LAT = 110.95
const KM_PER_LON = 111.32 * Math.cos(MathUtils.degToRad(CENTER.lat))

// 경도, 위도 → 대구 지도의 [x, z]. 북쪽이 -z다.
export const toMap = (lon, lat) => [(lon - CENTER.lon) * KM_PER_LON, (CENTER.lat - lat) * KM_PER_LAT]

export const toLonLat = (x, z) => [CENTER.lon + x / KM_PER_LON, CENTER.lat - z / KM_PER_LAT]

// 경도, 위도, 높이(km) → 지구본 위의 점
export function toGlobe(lon, lat, height = 0, target = new Vector3()) {
  const a = MathUtils.degToRad(lon + 180)
  const b = MathUtils.degToRad(lat)
  const r = EARTH_RADIUS * (1 + height / EARTH_KM)
  return target.set(-r * Math.cos(a) * Math.cos(b), r * Math.sin(b), r * Math.sin(a) * Math.cos(b))
}

// 한반도 모형의 기준점. 모형은 이 점에서 x는 동쪽, y는 북쪽, z는 하늘 쪽인 좌표를 쓴다.
export const KOREA = { lon: 127.8, lat: 35.6 }
const up = toGlobe(KOREA.lon, KOREA.lat).normalize()
const east = new Vector3(0, 1, 0).cross(up).normalize()
export const KOREA_MATRIX = new Matrix4()
  .makeBasis(east, up.clone().cross(east), up)
  .setPosition(toGlobe(KOREA.lon, KOREA.lat))
const TO_KOREA = KOREA_MATRIX.clone().invert()

// 경도, 위도, 높이(km) → 모형 좌표. 지구본 위의 자리와 크기가 그대로 유지된다.
export const toKorea = (lon, lat, height) => toGlobe(lon, lat, height).applyMatrix4(TO_KOREA)

// 지형 자료로 어느 위치의 땅 높이를 구하는 함수를 만든다. 결과는 3D 공간의 y
export function createGround({ bounds, columns, rows, heights }) {
  return (lon, lat) => {
    const x = MathUtils.clamp(((lon - bounds.west) / (bounds.east - bounds.west)) * (columns - 1), 0, columns - 1.001)
    const y = MathUtils.clamp(((bounds.north - lat) / (bounds.north - bounds.south)) * (rows - 1), 0, rows - 1.001)
    const i = Math.floor(y) * columns + Math.floor(x)
    const u = x % 1
    const v = y % 1
    // 땅은 네모 한 칸을 삼각형 둘로 나눠 그리므로 같은 삼각형 위의 높이를 구한다. 도로가 땅에 묻히지 않는다.
    const [a, b, c, d] = [heights[i], heights[i + 1], heights[i + columns], heights[i + columns + 1]]
    const height = u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)
    return (height / 1000) * RAISE
  }
}

// 지형 그림(PNG)을 읽어 칸마다의 높이(m)로 바꾼다. Terrarium 형식이라 색에 높이가 들어 있다.
//   terrain : 땅 모양에 쓰는 성긴 높이,  detail : 음영에 쓰는 촘촘한 높이
export async function loadTerrain(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(url)
  const image = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' })
  const { width: columns, height: rows } = image
  const context = new OffscreenCanvas(columns, rows).getContext('2d', { willReadFrequently: true })
  context.drawImage(image, 0, 0)
  const { data } = context.getImageData(0, 0, columns, rows)
  const heights = new Float32Array(columns * rows)
  for (let i = 0; i < heights.length; i += 1) {
    heights[i] = data[i * 4] * 256 + data[i * 4 + 1] + data[i * 4 + 2] / 256 - 32768
  }
  const terrain = {
    bounds: TERRAIN_BOUNDS,
    columns: (columns - 1) / MESH_STEP + 1,
    rows: (rows - 1) / MESH_STEP + 1,
  }
  terrain.heights = new Float32Array(terrain.columns * terrain.rows).map((_, i) => {
    const row = Math.floor(i / terrain.columns)
    return heights[row * MESH_STEP * columns + (i % terrain.columns) * MESH_STEP]
  })
  return { terrain, detail: { columns, rows, heights } }
}

// 주변 반지름 radius칸의 평균으로 부드럽게 만든다.
export function blur(source, columns, rows, radius) {
  const width = radius * 2 + 1
  const pass = (input, count, lines, step, jump) => {
    const output = new Float32Array(input.length)
    for (let line = 0; line < lines; line += 1) {
      const start = line * jump
      const read = (i) => input[start + Math.min(count - 1, Math.max(0, i)) * step]
      let sum = 0
      for (let i = -radius; i <= radius; i += 1) sum += read(i)
      for (let i = 0; i < count; i += 1) {
        output[start + i * step] = sum / width
        sum += read(i + radius + 1) - read(i - radius)
      }
    }
    return output
  }
  return pass(pass(source, columns, rows, 1, columns), rows, columns, columns, 1)
}

export function isInside([x, y], ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export const findDistrict = (districts, lon, lat) =>
  districts.features.findIndex((f) => f.geometry.coordinates.some((p) => isInside([lon, lat], p[0])))
