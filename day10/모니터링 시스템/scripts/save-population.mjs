// 대구 구·군의 연도별 인구(12월 말 주민등록인구)를 받아 public/data에 저장한다. 실행: npm run population
import fs from 'node:fs/promises'

const [FIRST, LAST] = [2015, 2025]
const NAMES = ['중구', '동구', '서구', '남구', '북구', '수성구', '달서구', '달성군', '군위군']
const years = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i)
const districts = Object.fromEntries(NAMES.map((name) => [name, []]))

for (const year of years) {
  const response = await fetch('https://jumin.mois.go.kr/downloadCsv.do?searchYearMonth=month&xlsStats=2', {
    method: 'POST',
    headers: { 'User-Agent': 'Mozilla/5.0' },
    body: new URLSearchParams({
      sltOrgType: 2, sltOrgLvl1: 2700000000, sltOrgLvl2: 'A', gender: 'gender', genderPer: 'genderPer', generation: 'generation',
      sltUndefType: '', searchYearStart: year, searchMonthStart: 12, searchYearEnd: year, searchMonthEnd: 12,
      sltOrderType: 1, sltOrderValue: 'ASC', category: 'month',
    }),
    signal: AbortSignal.timeout(60000),
  })
  const text = new TextDecoder('euc-kr').decode(await response.arrayBuffer())
  for (const name of NAMES) {
    // 군위군은 2023년 7월에 경상북도에서 대구로 옮겨 왔다.
    const row = text.split('\n').find((line) => new RegExp(`^"(대구광역시${name === '군위군' ? '|경상북도' : ''}) ${name} `).test(line))
    const count = Number(row?.split('","')[1].replaceAll(',', ''))
    if (!count) throw new Error(`${year}년 ${name}의 인구를 찾지 못했습니다.`)
    districts[name].push(count)
  }
}
await fs.writeFile('public/data/daegu-population.json', JSON.stringify({ years, districts }))
console.log(districts)
