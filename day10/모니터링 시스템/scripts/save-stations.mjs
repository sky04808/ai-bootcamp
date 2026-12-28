// 대구 대기질 측정소의 위치를 받아 server/stations.js에 저장한다. 실행: npm run stations
// 위치는 거의 바뀌지 않고 이 API는 자주 느려서, 화면을 열 때마다 부르지 않고 저장해 둔다.
import fs from 'node:fs/promises'

process.loadEnvFile('.env')
const key = process.env.DATA_GO_KR_KEY
const params = new URLSearchParams({ addr: '대구', returnType: 'json', numOfRows: 100, pageNo: 1 })
const serviceKey = key.includes('%') ? key : encodeURIComponent(key)
const response = await fetch(
  `https://apis.data.go.kr/B552584/MsrstnInfoInqireSvc/getMsrstnList?serviceKey=${serviceKey}&${params}`,
  { signal: AbortSignal.timeout(50000) },
)
// '대구'로 찾으면 부산 해운대구도 나오므로 주소가 대구로 시작하는 곳만 남긴다.
const items = ((await response.json()).response?.body?.items ?? []).filter((item) => item.addr?.startsWith('대구'))
if (!items.length) throw new Error('측정소를 받지 못했습니다. 잠시 뒤 다시 실행해 주세요.')
const lines = items.map((item) => {
  // dmX, dmY의 이름과 값이 뒤바뀌어 오는 일이 있어서, 큰 쪽을 경도로 본다.
  const pair = [Number(item.dmX), Number(item.dmY)]
  return `  ['${item.stationName}', ${Math.max(...pair)}, ${Math.min(...pair)}],`
})
await fs.writeFile(
  'server/stations.js',
  `// npm run stations로 만든 파일. 대구 대기질 측정소의 [이름, 경도, 위도] (에어코리아)\nexport default [\n${lines.join('\n')}\n]\n`,
)
console.log(`측정소 ${items.length}곳을 저장했습니다.`)
