import { Link } from 'react-router-dom'
import HeroBands from '../components/HeroBands.jsx'
import Logo from '../components/Logo.jsx'
import OrganizeDemo from '../components/OrganizeDemo.jsx'

const PLANS = [
  {
    name: '무료',
    price: '0원',
    who: '플래너를 가볍게 시작할 때',
    features: ['할 일 하루 10개', '공부 시간 기록', '일주일 기록 보기'],
    button: '무료로 시작하기',
  },
  {
    name: '플러스',
    price: '4,900원',
    who: '매일 쓰고, 돌아보고 싶을 때',
    features: ['할 일 자동 정리 무제한', 'AI 하루 회고', '지난 기록 모두 보기', '물결 색상 바꾸기'],
    button: '플러스 둘러보기',
    main: true,
  },
  {
    name: '스터디그룹',
    price: '12,900원',
    who: '친구들과 함께 공부할 때',
    features: ['최대 6명이 함께', '그룹 공부 시간 비교', '같이 쓰는 할 일', '플러스 기능 모두 포함'],
    button: '그룹 둘러보기',
  },
]

const primaryButton =
  'inline-flex min-h-13 items-center justify-center rounded-full bg-cherry px-7 text-lg font-semibold text-white transition-colors hover:bg-cherry-deep'

function Hero() {
  return (
    <section className="overflow-hidden">
      <div className="mx-auto max-w-6xl px-6 pt-14 pb-6 md:pt-20">
        <h1 className="font-display text-[clamp(2.5rem,7vw,5.25rem)] leading-[1.18] tracking-[-0.05em]">
          흩어진 할 일이
          <br />
          하루의 결이 돼요
        </h1>
        <div className="mt-7 flex flex-wrap items-center gap-x-12 gap-y-6">
          <p className="max-w-md text-lg leading-relaxed text-soft">
            할 일은 적기만 하세요. 하루결이 순서를 잡고, 공부한 시간을 모아 하루 끝에 한 줄로 돌려드려요.
          </p>
          <Link to="/app" className={primaryButton}>
            시작하기
          </Link>
        </div>
      </div>
      <HeroBands />
    </section>
  )
}

function Features() {
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-24 md:py-32">
      <h2 className="font-display text-4xl tracking-tight md:text-5xl">할 일 자동 정리</h2>
      <p className="mt-4 mb-10 max-w-xl text-lg leading-relaxed text-soft">
        시간도 순서도 뒤죽박죽이어도 괜찮아요. 겹치지 않게 시간을 잡고 종류별로 나눠요.
      </p>
      <OrganizeDemo />

      <div className="mt-24 grid gap-6 md:mt-32 md:grid-cols-[3fr_2fr]">
        <article className="flex flex-col justify-between gap-12 rounded-3xl bg-sky p-8 md:p-12">
          <div>
            <h2 className="font-display text-4xl tracking-tight">공부 시간 기록</h2>
            <p className="mt-4 max-w-sm text-lg leading-relaxed">
              시작을 누르고 공부하면 끝. 오늘 앉아 있던 시간이 일주일 그래프에 쌓여요.
            </p>
          </div>
          <p className="font-display text-[clamp(3.5rem,10vw,7.5rem)] leading-none tracking-[-0.06em] tabular-nums">
            01:24:07
          </p>
        </article>
        <article className="flex flex-col justify-between gap-12 rounded-3xl bg-butter p-8 md:p-12">
          <div>
            <h2 className="font-display text-4xl tracking-tight">AI 하루 회고</h2>
            <p className="mt-4 text-lg leading-relaxed">일기 쓸 힘이 없는 날에도 하루가 한 줄로 남아요.</p>
          </div>
          <p className="-rotate-2 font-hand text-4xl leading-snug">
            통계 과제까지 해냈네요. 어제보다 40분 더 공부했어요!
          </p>
        </article>
      </div>
    </section>
  )
}

function Pricing() {
  return (
    <section id="pricing" className="scroll-mt-16 bg-[#fdf1f4] py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-6">
        <h2 className="font-display text-4xl tracking-tight md:text-5xl">나한테 맞는 만큼만</h2>
        <div className="mt-12 grid gap-5 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <article
              key={plan.name}
              className={`flex flex-col rounded-3xl p-8 ${plan.main ? 'bg-cherry text-white' : 'bg-white'}`}
            >
              <h3 className="text-xl font-semibold">{plan.name}</h3>
              <p className={`mt-1 ${plan.main ? '' : 'text-soft'}`}>{plan.who}</p>
              <p className="mt-8 font-display text-5xl tracking-tight">
                {plan.price}
                <span className="ml-1.5 text-lg tracking-normal">/ 월</span>
              </p>
              <ul className="mt-8 mb-10 space-y-3">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-3">
                    <svg viewBox="0 0 20 20" className="mt-1 size-4 shrink-0" aria-hidden="true">
                      <path d="M3 10.5l4.5 4.5L17 5" fill="none" stroke="currentColor" strokeWidth="2.5" />
                    </svg>
                    {feature}
                  </li>
                ))}
              </ul>
              <Link
                to="/app"
                className={`mt-auto inline-flex min-h-12 items-center justify-center rounded-full font-semibold transition-colors ${
                  plan.main
                    ? 'bg-white text-cherry-deep hover:bg-butter hover:text-ink'
                    : 'bg-ink text-white hover:bg-cherry'
                }`}
              >
                {plan.button}
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

export default function Landing() {
  return (
    <>
      <header className="sticky top-0 z-20 bg-white/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Logo />
          <nav className="flex items-center gap-7" aria-label="주요 메뉴">
            <a href="#features" className="hidden py-2 hover:text-cherry sm:block">
              기능
            </a>
            <a href="#pricing" className="hidden py-2 hover:text-cherry sm:block">
              요금제
            </a>
            <Link to="/app" className="py-2 font-semibold hover:text-cherry">
              내 하루 열기
            </Link>
          </nav>
        </div>
      </header>
      <main>
        <Hero />
        <Features />
        <Pricing />
      </main>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-8 px-6 py-14">
        <div>
          <Logo />
          <p className="mt-4 max-w-md text-sm leading-relaxed text-soft">
            학습용으로 만든 예시 서비스예요. 실제로 결제되거나 가입되지 않고, 자동 정리와 회고는 AI 대신 정해진
            규칙으로 동작해요.
          </p>
        </div>
        <nav className="flex gap-6 text-sm" aria-label="아래쪽 메뉴">
          <a href="#features" className="py-2 hover:text-cherry">
            기능
          </a>
          <a href="#pricing" className="py-2 hover:text-cherry">
            요금제
          </a>
          <Link to="/app" className="py-2 hover:text-cherry">
            대시보드
          </Link>
        </nav>
      </footer>
    </>
  )
}
