// 미션 (기획서 10장). 화면과 분리된 계산이다

import { basicAcc, DEFAULT_TARGET_GAP } from './acc.ts'
import { accOutcome, isNarrow, SAFE_GAP, shown } from './outcome.ts'
import { canTakeOver, simulate, TAKEOVERS, type SimResult, type Takeover } from './simulate.ts'
import type { Scenario } from './types.ts'

// 사용자가 지금 고른 설정과 그 결과
export type Attempt = { scenario: Scenario; targetGap: number; takeover: Takeover; result: SimResult }

// 목표를 이루는 조건 하나. value는 지금 값이다
export type Check = { label: string; value: string; ok: boolean }

export type Mission = {
  id: number
  name: string // 탭에 쓰는 짧은 이름
  title: string
  scenarioId: string
  goal: string
  learn: string // 달성했을 때 보여 주는, 이 미션에서 배운 것
  hint: string // 두 번 해 보고도 못 풀면 보여준다
  start: { targetGap: number; takeover: Takeover } // 미션을 열었을 때의 설정. 이 설정으로는 통과하지 못한다
  code: boolean // true면 계산식을 고쳐서 푼다
  use: 'takeover' | 'targetGap' | 'code' // 이 미션에서 쓰는 조작부. 화면에서 강조한다
  // start의 값으로 고정해 바꿀 수 없게 할 설정. 다른 설정으로 쉽게 통과하는 길을 막는다
  lock: { targetGap: boolean; takeover: boolean }
  checks: (attempt: Attempt) => Check[]
}

const avoided = ({ result }: Attempt): Check => ({ label: '충돌 피하기', value: accOutcome(result), ok: !result.collided })

const minGapAtLeast = (limit: number, { result }: Attempt): Check => ({
  label: `최소 거리 ${limit}m 이상`,
  value: `${result.minGap.toFixed(1)}m`,
  ok: shown(result.minGap) >= limit,
})

// 충돌을 피하고, 안전 거리보다 가까이 다가가지도 않았다
const safe = (result: SimResult) => !result.collided && !isNarrow(result)

// 지금보다 늦게 넘겨받아도 안전하게 피하는 시점 중 가장 늦은 것. 없으면 undefined.
// 미션 1~4는 기본 ACC로 풀기 때문에 기본 ACC로 계산한다
function laterEscape({ scenario, targetGap, takeover }: Attempt): Takeover | undefined {
  return TAKEOVERS.slice(TAKEOVERS.indexOf(takeover) + 1)
    .filter((later) => canTakeOver(scenario, later))
    .findLast((later) => safe(simulate(scenario, { targetGap, takeover: later, controller: basicAcc })))
}

export const MISSIONS: Mission[] = [
  {
    id: 1,
    name: '켜 보기',
    title: 'ACC가 넘겨받는 시점을 바꿔 충돌 피하기',
    scenarioId: '8676',
    goal: `충돌을 피하고 최소 거리 ${SAFE_GAP}m 이상 두기`,
    learn: '일찍 넘겨받으면 ACC가 졸음운전 추돌을 피합니다. 1초 전처럼 늦으면 피하더라도 0.4m까지 다가갑니다.',
    hint: '아래 "넘겨받는 시점"에서 더 이른 시점을 골라 보세요. 늦게 넘겨받으면 피하더라도 너무 가까이 다가갑니다.',
    start: { targetGap: DEFAULT_TARGET_GAP, takeover: 0.5 },
    code: false,
    use: 'takeover',
    lock: { targetGap: false, takeover: false },
    checks: (attempt) => [avoided(attempt), minGapAtLeast(SAFE_GAP, attempt)],
  },
  {
    id: 2,
    name: '한계 찾기',
    title: '빠르게 달릴 때 ACC가 넘겨받을 수 있는 한계 찾기',
    scenarioId: '8475',
    goal: `최소 거리 ${SAFE_GAP}m 이상으로 피하면서 가장 늦게 넘겨받기`,
    learn: '시속 45km쯤으로 다가가던 이 기록은 3초 전이 한계입니다. 시속 15km쯤이던 미션 1은 1.5초 전까지 됐습니다. 두 기록에서는 빠른 쪽이 더 일찍 넘겨받아야 했습니다.',
    hint: `넘겨받는 시점을 하나씩 늦춰 보세요. 충돌하거나 ${SAFE_GAP}m보다 가까워지기 바로 앞 시점이 답입니다.`,
    start: { targetGap: DEFAULT_TARGET_GAP, takeover: null },
    code: false,
    use: 'takeover',
    lock: { targetGap: false, takeover: false },
    checks: (attempt) => {
      const ok = safe(attempt.result)
      const later = laterEscape(attempt)
      return [
        minGapAtLeast(SAFE_GAP, attempt),
        {
          label: '가장 늦은 시점',
          // 답을 알려 주지 않도록 어느 시점인지는 쓰지 않는다
          value: !ok ? '너무 늦음' : later === undefined ? '맞음' : '더 늦춰도 안전함',
          ok: ok && later === undefined,
        },
      ]
    },
  },
  {
    id: 3,
    name: '부드럽게',
    title: '목표 간격을 바꿔 안전하면서 부드럽게 멈추기',
    scenarioId: '8900',
    goal: '최소 거리 3.5m 이상, 최대 감속은 -2.5m/s²보다 약하게',
    learn: '목표 간격을 넓히면 더 멀리 서지만 더 세게 브레이크를 밟습니다. 안전과 승차감은 한쪽을 얻으면 다른 쪽을 내주는 관계입니다.',
    hint: '목표 간격을 넓히면 최소 거리는 늘지만 감속도 세집니다. 0.1초씩 옮기며 둘 다 만족하는 값을 찾아보세요.',
    // 5초 전에 넘겨받으면 목표 간격과 상관없이 통과하므로 3초 전으로 고정한다
    start: { targetGap: DEFAULT_TARGET_GAP, takeover: 3 },
    code: false,
    use: 'targetGap',
    lock: { targetGap: false, takeover: true },
    checks: (attempt) => [
      minGapAtLeast(3.5, attempt),
      {
        label: '최대 감속 -2.5m/s²보다 약하게',
        value: `${attempt.result.maxDecel.toFixed(1)}m/s²`,
        ok: shown(attempt.result.maxDecel) > -2.5,
      },
    ],
  },
  {
    id: 4,
    name: '여유 있게',
    title: '고속도로에서 목표 간격을 넓혀 여유 두기',
    scenarioId: '8452',
    goal: '최소 거리 10m 이상',
    learn: '목표 간격은 거리가 아니라 시간입니다. 같은 2초가 시속 90km에서는 50m, 시속 18km에서는 10m입니다. 빠를수록 넓게 잡아야 여유가 생깁니다.',
    hint: '목표 간격을 늘려 보세요. 넘겨받는 시점은 "처음부터"가 가장 여유 있습니다.',
    start: { targetGap: DEFAULT_TARGET_GAP, takeover: null },
    code: false,
    use: 'targetGap',
    lock: { targetGap: false, takeover: false },
    checks: (attempt) => [minGapAtLeast(10, attempt)],
  },
  {
    id: 5,
    name: '내 ACC',
    title: '계산식을 고쳐 내 ACC 만들기',
    scenarioId: '8475',
    goal: '최소 거리 3.5m 이상, 끝났을 때 앞차와 10m 이내',
    learn: '숫자 하나로 ACC의 성격이 바뀝니다. 정지간격, 거리반응, 속도반응 가운데 다른 숫자를 바꿔도 통과할 수 있습니다.',
    hint: '"내 계산식" 칸에서 정지간격의 숫자를 키운 뒤 "적용"을 눌러 보세요.',
    // 슬라이더만 움직여 통과하는 것을 막는다
    start: { targetGap: DEFAULT_TARGET_GAP, takeover: null },
    code: true,
    use: 'code',
    lock: { targetGap: true, takeover: true },
    checks: (attempt) => {
      const endGap = attempt.result.steps[attempt.result.steps.length - 1].gap
      return [
        minGapAtLeast(3.5, attempt),
        // 무조건 브레이크만 밟는 식을 막는다
        { label: '끝났을 때 앞차와 10m 이내', value: `${endGap.toFixed(1)}m`, ok: shown(endGap) <= 10 },
      ]
    },
  },
]

export function judge(mission: Mission, attempt: Attempt): { passed: boolean; checks: Check[] } {
  const checks = mission.checks(attempt)
  return { passed: checks.every((check) => check.ok), checks }
}
