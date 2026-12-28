// 인증키가 없을 때 보여주는 예시 값. 실제 측정값이 아니며, 화면에 항상 '예시'로 표시된다.

const SIDO = {
  서울: [21, 41], 부산: [14, 29], 대구: [27, 48], 인천: [24, 46], 대전: [29, 52],
  울산: [13, 27], 경기: [31, 55], 강원: [12, 24], 충북: [38, 61], 충남: [33, 57], 전북: [26, 47],
  전남광주: [16, 32], 경북: [22, 40], 경남: [17, 33], 제주: [9, 22], 세종: [36, 59],
}

const DISTRICTS = [
  ['중구', 128.59064, 35.86825, 31, 54], ['동구', 128.68309, 35.94761, 18, 35],
  ['서구', 128.54957, 35.87484, 42, 71], ['남구', 128.58622, 35.83562, 24, 43],
  ['북구', 128.5843, 35.93126, 29, 50], ['수성구', 128.65338, 35.83789, 22, 41],
  ['달서구', 128.52834, 35.83302, 37, 64], ['달성군', 128.48072, 35.74873, 26, 47],
  ['군위군', 128.65497, 36.14068, 12, 25],
]

export const sampleAir = () => ({
  source: 'sample',
  sido: Object.entries(SIDO).map(([name, [pm25, pm10]]) => ({ name, pm25, pm10 })),
  stations: DISTRICTS.map(([name, lon, lat, pm25, pm10]) => ({
    id: name, name: `${name} 예시`, lon, lat, pm25, pm10, o3: null, time: '',
  })),
})

export const sampleIncidents = () => ({
  source: 'sample',
  items: [
    { id: 's1', kind: '사고', title: '예시: 2차로 추돌 사고', place: '반월당네거리 부근', lon: 128.5934, lat: 35.8655 },
    { id: 's2', kind: '공사', title: '예시: 도로 포장 공사', place: '죽전네거리 부근', lon: 128.5385, lat: 35.8505 },
    { id: 's3', kind: '행사', title: '예시: 행사로 일부 통제', place: '대구스타디움 부근', lon: 128.6893, lat: 35.8297 },
    { id: 's4', kind: '공사', title: '예시: 상수도관 공사', place: '동대구역 부근', lon: 128.6286, lat: 35.8794 },
  ].map((item) => ({ ...item, start: '', end: '' })),
})

export const sampleTraffic = () => ({
  source: 'sample',
  roads: [
    ['달구벌대로', 19, 3], ['신천대로', 58, 1], ['동대구로', 24, 2], ['앞산순환로', 47, 1],
    ['국채보상로', 16, 3], ['비슬로', 41, 1], ['팔공로', 44, 1], ['범안로', 52, 1],
    ['태평로', 22, 2], ['중앙대로', 18, 3], ['호국로', 39, 1], ['신천동로', 33, 2],
  ].map(([name, speed, state]) => ({ name, speed, state })),
})

export const sampleWeather = () => ({
  source: 'sample', text: '맑음', falling: null, cloudy: false, temperature: 18, wind: 2,
})

export const sampleDistrictWeather = (names) => ({
  source: 'sample',
  districts: Object.fromEntries(names.map((name, i) => [name, { text: i % 3 ? '맑음' : '구름 많음', temperature: 16 + (i % 4), wind: 1 + (i % 3) }])),
})
