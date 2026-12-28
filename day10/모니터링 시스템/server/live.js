import { sampleAir, sampleIncidents, sampleDistrictWeather, sampleTraffic, sampleWeather } from './sample.js'
import stations from './stations.js'

// 공공데이터 API를 부르는 곳. 브라우저가 아니라 서버에서 실행되므로 인증키가 드러나지 않는다.
//
// 모든 결과에는 source가 들어 있다.
//   live   : 실제 API에서 받은 값
//   sample : 인증키가 없어서 보여주는 예시 값
//   error  : 인증키는 있지만 불러오지 못함. 예시로 몰래 바꾸지 않고 오류를 알린다

const MINUTE = 60 * 1000
const DATA_GO = 'https://apis.data.go.kr'
const DAEGU_BOX = { minX: 128.3, maxX: 128.95, minY: 35.57, maxY: 36.36 }

const toNumber = (value) => {
  const number = Number.parseFloat(value)
  return Number.isFinite(number) ? number : null // 측정소 점검 중이면 '-'가 온다
}

// 공공 API는 가끔 한 번씩 실패한다. 잠깐 쉬었다가 두 번까지 더 해 본다.
async function getJson(url) {
  for (const wait of [600, 1500]) {
    try {
      return await getJsonOnce(url)
    } catch {
      await new Promise((done) => setTimeout(done, wait))
    }
  }
  return getJsonOnce(url)
}

async function getJsonOnce(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  const text = await response.text()
  try {
    return JSON.parse(text)
  } catch {
    // 오류일 때는 JSON을 요청해도 XML로 답하는 API가 있다.
    const reason = text.match(/<(?:returnAuthMsg|errMsg|resultMsg)>([^<]+)/)?.[1]
    throw new Error(reason ?? `응답을 읽을 수 없습니다 (${response.status})`)
  }
}

// 공공데이터포털 API 한 번 부르기
async function callDataGo(path, key, params) {
  // 포털은 키를 두 가지로 준다. 이미 인코딩된 키(%가 있음)는 그대로 쓴다.
  const serviceKey = key.includes('%') ? key : encodeURIComponent(key)
  const data = await getJson(`${DATA_GO}${path}?serviceKey=${serviceKey}&${new URLSearchParams(params)}`)
  const fault = data.OpenAPI_ServiceResponse?.cmmMsgHeader
  if (fault) throw new Error(fault.returnAuthMsg ?? fault.errMsg)
  const { header, body } = data.response ?? data
  if (header && !/^0+$/.test(String(header.resultCode))) throw new Error(header.resultMsg)
  const items = body?.items?.item ?? body?.items ?? []
  return { items: Array.isArray(items) ? items : [items], total: Number(body?.totalCount) || 0 }
}

async function callAllPages(path, key) {
  const size = 1000
  const first = await callDataGo(path, key, { pageNo: 1, numOfRows: size })
  const pages = Math.min(10, Math.ceil(first.total / size))
  const items = [...first.items]
  // 한꺼번에 부르면 거절당할 때가 있어서 한 쪽씩 차례로 받는다.
  for (let pageNo = 2; pageNo <= pages; pageNo += 1) {
    items.push(...(await callDataGo(path, key, { pageNo, numOfRows: size })).items)
  }
  return items
}

const average = (values) => {
  const known = values.filter((value) => value !== null)
  return known.length ? Math.round(known.reduce((sum, value) => sum + value, 0) / known.length) : null
}

const SPOTS = new Map(stations.map(([name, lon, lat]) => [name, { lon, lat }]))

// 대기질: 에어코리아
async function getAir({ DATA_GO_KR_KEY: key }) {
  if (!key) return sampleAir()
  const measured = await callDataGo('/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty', key, {
    sidoName: '전국', returnType: 'json', numOfRows: 1000, pageNo: 1, ver: '1.0',
  })
  const groups = Object.groupBy(measured.items, (item) => item.sidoName)
  return {
    source: 'live',
    sido: Object.entries(groups).map(([name, items]) => ({
      name,
      pm10: average(items.map((item) => toNumber(item.pm10Value))),
      pm25: average(items.map((item) => toNumber(item.pm25Value))),
    })),
    stations: (groups['대구'] ?? []).map((item) => ({
      id: item.stationName,
      name: item.stationName,
      pm10: toNumber(item.pm10Value),
      pm25: toNumber(item.pm25Value),
      o3: toNumber(item.o3Value),
      time: item.dataTime,
      ...SPOTS.get(item.stationName),
    })),
  }
}

// 돌발 상황: 대구광역시
async function getIncidents({ DATA_GO_KR_KEY: key }) {
  if (!key) return sampleIncidents()
  const items = await callAllPages('/6270000/service/rest/dgincident', key)
  const KIND = { 1: '사고', 2: '공사', 3: '행사', 4: '기상', 5: '통제' }
  return {
    source: 'live',
    items: items.map((item, index) => ({
      id: String(item.INCIDENTID ?? index),
      kind: KIND[Number(item.INCIDENTCODE)] ?? '기타',
      title: (item.INCIDENTTITLE ?? '').replace(/^<[^>]*>\s*/, ''), // 앞에 붙는 <공사> 같은 말은 kind와 겹친다
      place: item.LOCATION ?? '',
      start: item.STARTDATE ?? '',
      end: item.ENDDATE ?? '',
      lon: Number(item.COORDX),
      lat: Number(item.COORDY),
    })),
  }
}

// '북비산로태평로'처럼 두 도로에 걸친 구간은 이름이 붙어서 온다. 두 도로로 나눈다.
function splitRoads(text) {
  const name = text.replace(/\s/g, '')
  const parts = name.match(/.+?로/g) ?? []
  return parts.join('') === name ? parts : [name]
}

// 도로 소통: 대구광역시. 구간별 값을 도로 이름별로 묶는다.
async function getTraffic({ DATA_GO_KR_KEY: key }) {
  if (!key) return sampleTraffic()
  const items = await callAllPages('/6270000/service/rest1/linkspeed', key)
  // 한 구간이 여러 줄로 나뉘어 같은 값으로 오므로 구간마다 하나만 남긴다.
  const sections = new Map(
    items
      .filter((item) => item.ROAD_NM && Number(item.LINK_SPEED) > 0)
      .map((item) => [item.DSRC_LINK_SN ?? item.STD_LINK_ID, item]),
  )
  const groups = Object.groupBy(
    [...sections.values()].flatMap((item) => splitRoads(item.ROAD_NM).map((road) => ({ ...item, road }))),
    (item) => item.road,
  )
  return {
    source: 'live',
    roads: Object.entries(groups).map(([name, sections]) => {
      const length = sections.reduce((sum, s) => sum + (Number(s.DIST) || 1), 0)
      // 긴 구간일수록 크게 반영한 평균
      const mean = (pick) => sections.reduce((sum, s) => sum + pick(s) * (Number(s.DIST) || 1), 0) / length
      return {
        name,
        speed: Math.round(mean((s) => Number(s.LINK_SPEED))),
        state: Math.min(3, Math.max(1, Math.round(mean((s) => Number(s.SECTION_INFO_CD) || 1)))),
      }
    }),
  }
}

// CCTV 영상 주소: 국가교통정보센터 (고속도로와 국도만 제공)
export async function getCctv({ ITS_KEY: key }) {
  if (!key) return { source: 'sample', items: [] } // 위치는 public/data/daegu-cctv.json을 쓴다
  // 한 달에 100번까지만 부를 수 있어서, 다른 API와 달리 실패해도 저절로 다시 부르지 않는다.
  const call = async (type) => {
    const params = new URLSearchParams({ apiKey: key, type, cctvType: 4, ...DAEGU_BOX, getType: 'json' })
    const { header, response } = await getJsonOnce(`https://openapi.its.go.kr:9443/cctvInfo?${params}`)
    if (!response) throw new Error(header?.resultMsg ?? 'CCTV 목록을 받지 못했습니다.')
    return [response.data ?? []].flat()
  }
  // type=all은 이름과 달리 국도를 빼고 준다. 그래서 고속도로(ex)와 국도(its)를 한 번씩 부른다.
  const results = await Promise.allSettled([call('ex'), call('its')])
  const fault = results.find((result) => result.status === 'rejected')?.reason
  const items = results.flatMap((result) => result.value ?? [])
  if (!items.length && fault) throw fault
  return {
    source: 'live',
    items: items.map((item) => ({
      id: `${item.cctvname}-${item.coordx}`,
      name: item.cctvname,
      lon: Number(item.coordx),
      lat: Number(item.coordy),
      url: item.cctvurl, // 시간이 지나면 만료되는 주소라서 파일에 저장하지 않는다
    })),
    ...(fault && { message: '고속도로와 국도 가운데 한쪽 목록을 받지 못했습니다.' }),
  }
}

// 구·군마다의 기상청 격자 번호 [nx, ny]. 시가지의 경도·위도를 기상청 격자 공식으로 바꾼 값이다.
const CITY_GRID = [89, 90]
const GRIDS = {
  중구: [89, 90], 동구: [89, 91], 서구: [88, 90], 남구: [89, 90], 북구: [89, 91],
  수성구: [90, 90], 달서구: [88, 90], 달성군: [87, 89], 군위군: [88, 99],
}

// 날씨: 기상청. 지금 값은 관측(초단기실황), 하늘 상태는 예보(초단기예보)에서 가져온다.
async function readWeather(key, [nx, ny]) {
  // 매시 정각 자료가 40분쯤 뒤에 나오므로 45분 전을 기준으로 부른다. 한국 시각은 UTC보다 9시간 빠르다.
  const base = new Date(Date.now() + 9 * 60 * MINUTE - 45 * MINUTE).toISOString()
  const call = (operation, minute) =>
    callDataGo(`/1360000/VilageFcstInfoService_2.0/${operation}`, key, {
      dataType: 'JSON', pageNo: 1, numOfRows: 60, nx, ny,
      base_date: base.slice(0, 10).replaceAll('-', ''), base_time: base.slice(11, 13) + minute,
    })
  const [seen, forecast] = await Promise.all([
    call('getUltraSrtNcst', '00'),
    call('getUltraSrtFcst', '30').catch(() => ({ items: [] })), // 없어도 기온과 비는 보여줄 수 있다
  ])
  // 관측이 없으면 -900 같은 값이 온다.
  const read = (name) => {
    const value = toNumber(seen.items.find((item) => item.category === name)?.obsrValue)
    return value === null || Math.abs(value) >= 900 ? null : value
  }
  const RAIN = {
    1: ['비', 'rain'], 2: ['비와 눈', 'both'], 3: ['눈', 'snow'],
    5: ['빗방울', 'rain'], 6: ['빗방울과 눈날림', 'both'], 7: ['눈날림', 'snow'],
  }
  const SKY = { 1: '맑음', 3: '구름 많음', 4: '흐림' }
  const sky = Number(forecast.items.find((item) => item.category === 'SKY')?.fcstValue)
  const [text, falling] = RAIN[read('PTY')] ?? [SKY[sky] ?? '날씨', null]
  return {
    text,
    falling, // 'rain', 'snow', 'both' 또는 null
    cloudy: Boolean(falling) || sky === 4,
    temperature: read('T1H'),
    wind: read('WSD'),
  }
}

async function getWeather({ DATA_GO_KR_KEY: key }) {
  if (!key) return sampleWeather()
  return { source: 'live', ...(await readWeather(key, CITY_GRID)) }
}

// 구·군별 날씨. 격자가 같은 구는 한 번만 부르고, 받지 못한 구는 빼고 보낸다.
async function getDistrictWeather({ DATA_GO_KR_KEY: key }) {
  if (!key) return sampleDistrictWeather(Object.keys(GRIDS))
  const grids = new Map(Object.values(GRIDS).map((grid) => [grid.join(), grid]))
  const results = new Map()
  await Promise.all(
    [...grids].map(async ([id, grid]) => {
      try {
        results.set(id, await readWeather(key, grid))
      } catch (error) {
        console.warn('[districts]', id, error.message)
      }
    }),
  )
  if (!results.size) throw new Error('구별 날씨를 받지 못했습니다.')
  const districts = Object.entries(GRIDS).flatMap(([name, grid]) => (results.has(grid.join()) ? [[name, results.get(grid.join())]] : []))
  return {
    source: 'live',
    districts: Object.fromEntries(districts),
    ...(results.size < grids.size && { message: '일부 구의 날씨를 받지 못했습니다.' }),
  }
}

// 하루 호출 횟수를 아끼려고 같은 결과를 잠시 다시 쓴다.
const LOADERS = {
  air: [getAir, 10 * MINUTE],
  incidents: [getIncidents, 2 * MINUTE],
  traffic: [getTraffic, 2 * MINUTE],
  cctv: [getCctv, 24 * 60 * MINUTE],
  weather: [getWeather, 10 * MINUTE],
  districts: [getDistrictWeather, 10 * MINUTE],
}
const cache = new Map()

// CCTV는 한 달 호출 한도가 작아, 실패했거나 새 주소를 달라고 해도 한 시간에 한 번까지만 부른다. 실패한 뒤에는 10분을 쉰다.
const CCTV_GAP = 60 * MINUTE
const CCTV_REST = 10 * MINUTE
let cctvCall = { until: 0, result: null } // until: 이 시각까지는 다시 부르지 않는다

// fresh: 저장해 둔 CCTV 목록 대신 새 목록을 받을지
export async function getLive(type, env, fresh = false) {
  if (type !== 'cctv') return load(type, env)
  const old = cache.get('cctv')
  if (old && !fresh && Date.now() - old.updatedAt < LOADERS.cctv[1]) return old
  if (Date.now() > cctvCall.until) {
    cache.delete('cctv')
    // 여러 명이 동시에 눌러도 한 번만 부르도록 진행 중인 요청을 함께 기다린다.
    const call = { until: Date.now() + CCTV_GAP }
    call.result = load('cctv', env).then((result) => {
      if (result.source !== 'error') return result
      call.until = Date.now() + CCTV_REST
      return old ?? result
    })
    cctvCall = call
  }
  return cctvCall.result
}

async function load(type, env) {
  if (!Object.hasOwn(LOADERS, type)) return null
  const [read, life] = LOADERS[type]
  const old = cache.get(type)
  if (old && Date.now() - old.updatedAt < life) return old
  try {
    const result = { ...(await read(env)), updatedAt: Date.now() }
    if (!result.message) cache.set(type, result) // 덜 받은 결과는 기억하지 않고 다음에 다시 받는다
    return result
  } catch (error) {
    // 오류 문구에 인증키가 섞여 나가지 않도록 지운다.
    let message = String(error.message)
    for (const key of [env.DATA_GO_KR_KEY, env.ITS_KEY]) if (key) message = message.replaceAll(key, '***')
    console.error(`[${type}] ${message}`)
    // 전에 받은 값이 있으면 그것을 주되, 새로 받지 못했다는 것과 받은 시각을 함께 알린다.
    return old ? { ...old, message } : { source: 'error', message, updatedAt: Date.now() }
  }
}
