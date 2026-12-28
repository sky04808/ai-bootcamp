import { Link } from 'react-router-dom'
import CategoryIcon from '../components/CategoryIcon.jsx'
import Icon from '../components/Icon.jsx'
import Logo from '../components/Logo.jsx'
import OrganizeDemo from '../components/OrganizeDemo.jsx'
import Progress from '../components/Progress.jsx'

const PREVIEW = [
  { title: '토익 단어 50개', time: '09:00', category: 'study', done: true },
  { title: '통계학 과제 3번까지', time: '13:00', category: 'assignment', done: true },
  { title: '한국사 인강 12강', time: '20:00', category: 'study', done: false },
]

function Header() {
  return (
    // 유리(블러) 효과는 이 메뉴 한 곳에만 쓴다.
    <header className="sticky top-3 z-20 mx-auto flex max-w-6xl items-center justify-between rounded-full border border-line bg-white/70 py-2.5 pr-2.5 pl-5 backdrop-blur-md">
      <Logo />
      <nav className="flex items-center gap-6" aria-label="주요 메뉴">
        <a href="#features" className="hidden py-2 hover:underline sm:block">
          기능
        </a>
        <a href="#pricing" className="hidden py-2 hover:underline sm:block">
          요금제
        </a>
        <Link to="/app" className="pill bg-pink text-green">
          내 하루 보기
        </Link>
      </nav>
    </header>
  )
}

function Hero() {
  return (
    <section className="grid grid-cols-1 gap-4 md:grid-cols-12">
      <div className="card flex flex-col justify-between gap-12 md:col-span-7 md:row-span-2 md:p-12!">
        <h1 className="text-[56px] leading-[1.15] font-extrabold tracking-[-0.04em] lg:text-[76px]">
          할 일은
          <br />
          {/* 라임 강조는 랜딩 페이지에서 여기 한 곳 */}
          <span className="rounded-2xl bg-lime px-2 -mx-2">적기만</span>
          <br className="sm:hidden" /> 하세요
        </h1>
        <div>
          <p className="max-w-md">
            생각나는 대로 적으면 하루결이 시간순으로 정리해 드려요. 공부한 시간도 모아서, 하루 끝에 한 줄로 돌아볼 수
            있어요.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/app" className="pill bg-green text-white">
              무료로 시작하기
            </Link>
            <a href="#features" className="pill border border-line">
              먼저 둘러보기
            </a>
          </div>
        </div>
      </div>

      <div className="card md:col-span-5">
        <h2 className="mb-4 text-xl">오늘 할 일 5개 중 3개 완료</h2>
        <Progress done={3} total={5} />
        <ul className="mt-6 space-y-4">
          {PREVIEW.map((task) => (
            <li key={task.title} className="flex items-center gap-3">
              <CategoryIcon category={task.category} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{task.title}</span>
                <span className="block text-sm text-soft">{task.time}</span>
              </span>
              {task.done && (
                <span className="text-green">
                  <Icon name="check" />
                  <span className="sr-only">완료</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="card flex items-end justify-between gap-4 md:col-span-5">
        <p>
          이번 주에
          <span className="block text-4xl font-bold tracking-tight">12시간</span>
          공부했어요
        </p>
        <div className="flex h-24 items-end gap-2" aria-hidden="true">
          {[42, 62, 28, 88, 54, 38, 70].map((height, index) => (
            <span
              key={index}
              className={`w-4 rounded-t-md md:w-2.5 lg:w-5 ${index === 6 ? 'bg-green' : 'bg-pink'}`}
              style={{ height: `${height}%` }}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

function Features() {
  return (
    <section id="features" className="scroll-mt-24">
      <h2 className="mb-8 text-[32px] md:text-[40px]">하루결이 도와드리는 세 가지</h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <article className="card md:col-span-12 lg:col-span-8 lg:row-span-2">
          <h3 className="text-2xl md:text-[28px]">할 일 자동 정리</h3>
          <p className="mt-2 text-soft">시간이 겹치지 않게 순서를 잡고, 공부와 과제, 루틴을 나눠 드려요.</p>
          <OrganizeDemo />
        </article>

        <article className="card md:col-span-5 lg:col-span-4">
          <h3 className="text-xl">공부 시간 기록</h3>
          <p className="mt-2 text-soft">시작 버튼만 누르면 앉아 있던 시간이 쌓여요.</p>
          <p className="mt-6 rounded-2xl bg-blush py-5 text-center text-4xl font-bold tracking-tight text-green tabular-nums">
            01:24:07
          </p>
        </article>

        <article className="card md:col-span-7 lg:col-span-4">
          <h3 className="text-xl">AI 하루 회고</h3>
          <p className="mt-2 text-soft">일기 쓸 힘이 없는 날에도 한 줄은 남아요.</p>
          <p className="mt-6 rounded-2xl rounded-bl-sm bg-pink p-5 font-semibold">
            통계 과제 3번까지 끝냈네요. 어제보다 40분 더 공부했어요!
          </p>
        </article>
      </div>
    </section>
  )
}

function PlanFeatures({ items, className = '' }) {
  return (
    <ul className={`grid gap-3 ${className}`}>
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2.5">
          <Icon name="check" className="mt-0.5 size-5 text-green" />
          {item}
        </li>
      ))}
    </ul>
  )
}

function SmallPlan({ name, price, who, features, button }) {
  return (
    <article className="card flex flex-col gap-6 sm:flex-row sm:justify-between md:col-span-6 md:flex-col md:justify-start lg:col-span-5 lg:flex-row lg:justify-between">
      <div className="flex flex-col items-start">
        <h3 className="text-xl">{name}</h3>
        <p className="text-soft">{who}</p>
        <p className="mt-4 mb-5 text-3xl font-bold tracking-tight">
          {price}
          <span className="ml-1 text-base font-normal tracking-normal text-soft">한 달</span>
        </p>
        <Link to="/app" className="pill mt-auto border border-green text-green">
          {button}
        </Link>
      </div>
      <PlanFeatures items={features} className="content-start sm:w-44" />
    </article>
  )
}

function Pricing() {
  return (
    <section id="pricing" className="scroll-mt-24">
      <h2 className="mb-8 text-[32px] md:text-[40px]">나에게 맞는 만큼만 쓰세요</h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <article className="card flex flex-col border-2! border-pink! md:col-span-12 md:p-12! lg:col-span-7 lg:row-span-2">
          <h3 className="text-[28px]">플러스</h3>
          <p className="mt-1 text-soft">매일 쓰고, 지난 하루도 돌아보고 싶다면</p>
          <p className="mt-8 text-[56px] leading-tight font-extrabold tracking-[-0.04em]">
            4,900원
            <span className="ml-2 text-base font-normal tracking-normal text-soft">한 달</span>
          </p>
          <PlanFeatures
            className="my-10 sm:grid-cols-2"
            items={['할 일 개수 제한 없음', '할 일 자동 정리', 'AI 하루 회고', '지난 기록 모두 보기']}
          />
          <Link to="/app" className="pill mt-auto bg-green text-white sm:self-start">
            플러스 둘러보기
          </Link>
        </article>
        <SmallPlan
          name="무료"
          price="0원"
          who="가볍게 시작한다면"
          features={['할 일 하루 10개', '공부 시간 기록', '최근 7일 기록 보기']}
          button="무료로 시작하기"
        />
        <SmallPlan
          name="스터디그룹"
          price="12,900원"
          who="친구들과 같이 한다면"
          features={['최대 6명이 함께', '같이 쓰는 할 일', '플러스 기능 포함']}
          button="그룹 둘러보기"
        />
      </div>
    </section>
  )
}

export default function Landing() {
  return (
    <div className="px-4 pt-3 md:px-6">
      <Header />
      <main className="mx-auto mt-6 max-w-6xl space-y-24 md:space-y-32">
        <Hero />
        <Features />
        <Pricing />
      </main>
      <footer className="mx-auto mt-24 flex max-w-6xl flex-wrap items-end justify-between gap-6 border-t border-line py-10">
        <div>
          <Logo />
          <p className="mt-3 max-w-lg text-sm text-soft">
            학습용으로 만든 예시 서비스예요. 실제로 가입되거나 결제되지 않아요. 자동 정리와 회고는 AI 대신 정해진 규칙으로
            동작해요.
          </p>
        </div>
        <nav className="flex gap-6" aria-label="아래쪽 메뉴">
          <a href="#features" className="py-2 hover:underline">
            기능
          </a>
          <a href="#pricing" className="py-2 hover:underline">
            요금제
          </a>
          <Link to="/app" className="py-2 hover:underline">
            대시보드
          </Link>
        </nav>
      </footer>
    </div>
  )
}
