import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Editor, type Problem } from "./Editor.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { Graph } from "./Graph.tsx";
import { VIEWS, type View } from "./scene/views.ts";
import { basicAcc, DEFAULT_TARGET_GAP } from "./sim/acc.ts";
import { DEFAULT_CODE } from "./sim/custom.ts";
import { judge, type Mission } from "./sim/missions.ts";
import {
  accOutcome,
  crashText,
  isNarrow,
  kmh,
  outcomeTone,
  realOutcome,
  SAFE_GAP,
  takeoverName,
} from "./sim/outcome.ts";
import { run } from "./sim/runner.ts";
import {
  canTakeOver,
  simulate,
  STEP,
  takeoverIndex,
  TAKEOVERS,
  type SimResult,
  type Takeover,
} from "./sim/simulate.ts";
import { buildTracks, FAST_RATE, gapShown } from "./sim/tracks.ts";
import type { Scenario } from "./sim/types.ts";
import { useClock } from "./useClock.ts";

// 3D 부품은 커서 따로 받는다
const Scene3D = lazy(() =>
  import("./scene/Scene3D.tsx").then((module) => ({ default: module.Scene3D })),
);

const RATES = [0.5, 1];
const LEAD_IN = 2; // 넘겨받는 시점을 고르면 그 몇 초 전부터 다시 보여준다

function Dial({
  label,
  value,
  unit,
  note = "",
}: {
  label: string;
  value: string | number;
  unit: string;
  note?: string;
}) {
  return (
    <span className="dial">
      <span>{label}</span>
      <strong>{value}</strong>
      {unit}
      {note && <em>{note}</em>}
    </span>
  );
}

type ScreenProps = {
  children: React.ReactNode;
  hud: React.ReactNode;
  banner: React.ReactNode;
};

// hud: 화면 위에 띄우는 계기판. banner: 충돌했거나 피했을 때 화면 가운데에 크게 띄우는 결과
function Screen({ children, hud, banner }: ScreenProps) {
  return (
    <div className="canvas">
      {hud}
      {banner}
      <ErrorBoundary
        fallback={
          <p className="canvas-message">
            3D를 표시하지 못했습니다. 숫자와 그래프는 그대로 볼 수 있습니다.
          </p>
        }
      >
        <Suspense fallback={<p className="canvas-message">3D 불러오는 중</p>}>
          {children}
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}

type Props = {
  scenario: Scenario;
  mission: Mission | null; // null이면 자유 시험
  onPass: () => void;
  onNext: () => void;
  draft: string; // 편집 칸의 글
  applied: string | null; // 실제로 쓰는 계산식. null이면 기본 ACC(슬라이더)
  onDraft: (code: string) => void;
  onApply: (code: string | null) => void;
};

export function Player({
  scenario,
  mission,
  onPass,
  onNext,
  draft,
  applied,
  onDraft,
  onApply,
}: Props) {
  const [targetGap, setTargetGap] = useState(
    mission?.start.targetGap ?? DEFAULT_TARGET_GAP,
  );
  const [takeover, setTakeover] = useState<Takeover>(
    mission?.start.takeover ?? null,
  );
  const [tries, setTries] = useState(0); // 미션에서 설정이나 계산식을 바꿔 본 횟수
  const tried = () => setTries((count) => count + 1);
  // 미션이 고정한 설정은 바꿀 수 없다
  const lock = mission?.lock ?? { targetGap: false, takeover: false };
  const [view, setView] = useState<View>("side");
  const [help, setHelp] = useState(false); // 설정의 자세한 설명. 물음표를 눌렀을 때만 보인다
  const [time, setTime] = useState(0);

  const basic = useMemo(
    () => simulate(scenario, { targetGap, takeover, controller: basicAcc }),
    [scenario, targetGap, takeover],
  );
  // 내 계산식은 worker에서 실행하고, 끝나면 결과를 받는다.
  // 오류가 나면 good은 그대로 두므로 화면에는 직전에 성공한 결과가 남는다
  const [good, setGood] = useState<{
    result: SimResult;
    targetGap: number;
    takeover: Takeover;
  } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  useEffect(() => {
    if (applied === null) return;
    let current = true;
    void run({ code: applied, scenario, targetGap, takeover }).then(
      (outcome) => {
        if (!current || outcome.kind === "skipped") return;
        if (outcome.kind === "ok") {
          setGood({ result: outcome.result, targetGap, takeover });
          setProblem(null);
        } else if (outcome.kind === "timeout") {
          setProblem({
            message:
              "계산이 1초 안에 끝나지 않아 멈췄습니다. 반복이 끝나지 않는 코드가 있는지 확인하세요.",
            line: null,
          });
        } else {
          setProblem({ message: outcome.message, line: outcome.line });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [applied, scenario, targetGap, takeover]);
  const editing = applied !== null;
  // 내 계산식으로 성공한 결과가 있으면 그것을, 아직 없으면 기본 ACC를 보여준다
  const mine = editing && good !== null;
  const result = mine ? good.result : basic;
  // 화면의 결과가 지금 설정으로 계산한 것이 아닐 때 그 사실을 알린다
  const stale =
    mine && (good.targetGap !== targetGap || good.takeover !== takeover);
  // 결과 칸에는 짧게, 화면 제목 옆에는 길게 쓴다
  const realShort =
    scenario.kind === "crash" ? realOutcome(scenario) : "충돌 피함";
  let notice = "";
  if (isNarrow(result)) {
    notice += ` 충돌은 피했지만 ${SAFE_GAP}m보다 가까이 다가가 안정적으로 피했다고 보기 어렵습니다.`;
  }
  if (editing && problem) {
    notice = !mine
      ? "계산식에 오류가 있어 기본 ACC의 결과를 보여 주고 있습니다."
      : stale
        ? `계산식에 오류가 있어 직전에 성공한 결과를 보여 주고 있습니다. 목표 간격 ${good.targetGap.toFixed(1)}초, ${takeoverName(good.takeover)}로 계산한 값이라 지금 설정과 다릅니다.`
        : "계산식에 오류가 있어 직전에 성공한 결과를 보여 주고 있습니다.";
  }
  // 계산식을 바꾸거나 기본 ACC로 돌아가면 예전 오류는 지운다
  const applyCode = (code: string | null) => {
    setProblem(null);
    onApply(code);
  };
  // 미션 판정. 계산식에 오류가 있으면 화면의 결과가 지금 식의 것이 아니므로 통과로 보지 않는다
  const blocked = editing && problem !== null;
  const verdict = useMemo(
    () =>
      mission
        ? judge(mission, { scenario, targetGap, takeover, result })
        : null,
    [mission, scenario, targetGap, takeover, result],
  );
  const passed = verdict !== null && verdict.passed && !blocked;
  useEffect(() => {
    if (passed) onPass();
  }, [passed, onPass]);
  const tracks = useMemo(
    () => buildTracks(scenario, result),
    [scenario, result],
  );
  const { getTime, seek, play, toggle, setRate, playing, rate } = useClock(
    tracks.duration,
    tracks.start,
    {
      from: tracks.fastFrom,
      until: tracks.fastUntil,
      rate: FAST_RATE,
    },
  );
  // 재생은 변화가 거의 없어지면 끝내므로, 그 뒤에 조금 더 다가간 경우를 알린다
  if (
    tracks.closestAfterEnd &&
    tracks.at(tracks.duration).acc.gap - result.minGap >= 0.05
  ) {
    notice += " 재생이 끝난 뒤에도 아주 천천히 다가가 최소 거리에 이릅니다.";
  }
  const skipping =
    playing && time >= tracks.fastFrom && time < tracks.fastUntil;

  // 스페이스로 재생하고 멈춘다. 글을 쓰는 칸과, Tab으로 옮겨 간 버튼에서는 원래 동작을 그대로 둔다.
  // 마우스로 누른 버튼에 초점이 남아 있을 때는 스페이스가 그 버튼을 다시 누르지 않게 막는다.
  // (:focus-visible은 키를 누르는 순간 켜져서 이 구분에 쓸 수 없다. 그래서 Tab을 눌렀는지 직접 적어 둔다)
  useEffect(() => {
    let byKeyboard = false;
    const onPointer = () => {
      byKeyboard = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") byKeyboard = true;
      if (
        event.key !== " " ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      const target = event.target as HTMLElement;
      if (
        target.matches(
          "textarea, input:not([type=range]), select, [contenteditable]",
        )
      )
        return;
      if (byKeyboard && target.matches("button, a")) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [toggle]);

  // 숫자와 그래프도 3D와 같은 시계를 읽는다
  useEffect(() => {
    let request = 0;
    const update = () => {
      setTime(getTime());
      request = requestAnimationFrame(update);
    };
    request = requestAnimationFrame(update);
    return () => cancelAnimationFrame(request);
  }, [getTime]);

  const moveTo = (next: number) => {
    seek(next);
    setTime(Math.min(tracks.duration, Math.max(0, next)));
  };

  // 넘겨받는 시점을 고르면 그 조금 앞에서부터 다시 재생한다
  const chooseTakeover = (next: Takeover) => {
    tried();
    setTakeover(next);
    moveTo(Math.max(0, takeoverIndex(scenario, next) * STEP - LEAD_IN));
    play();
  };

  // 목표 간격을 바꾸고 손을 떼면 다시 재생한다. 끝 장면에 멈춘 채 숫자만 바뀌면 무엇이 달라졌는지 볼 수 없다.
  // 끄는 동안에는 재생하지 않고, 값이 바뀌었을 때만 한다
  const committedGap = useRef(targetGap);
  const commitGap = () => {
    if (committedGap.current === targetGap) return;
    committedGap.current = targetGap;
    tried();
    moveTo(
      takeover === null
        ? tracks.start
        : Math.max(0, takeoverIndex(scenario, takeover) * STEP - LEAD_IN),
    );
    play();
  };
  // 미션에서 쓰는 조작부를 달성할 때까지 강조한다
  const focus = mission && !passed ? mission.use : null;

  const now = tracks.at(time);
  const crashed = scenario.kind === "crash" && now.real.ended;
  const limit = scenario.latestTakeover;
  return (
    <section
      className={`player${editing ? " editing" : ""}${mission ? " guided" : ""}`}
    >
      <div className="head">
        <div>
          <h2>
            {mission ? `미션 ${mission.id}. ${mission.title}` : scenario.title}
          </h2>
          <p>{scenario.story}</p>
          {mission && verdict && (
            <div className={passed ? "mission done" : "mission"}>
              <strong className="tag">{passed ? "달성" : "목표"}</strong>
              <span>{mission.goal}</span>
              {/* 아직 아무것도 해 보지 않았으면 실패(✗)로 보이지 않게 회색 점으로 둔다 */}
              <ul>
                {verdict.checks.map((check) => (
                  <li
                    key={check.label}
                    className={
                      check.ok ? "ok" : tries === 0 ? "wait" : undefined
                    }
                  >
                    {check.ok ? "✓" : tries === 0 ? "·" : "✗"} {check.label}{" "}
                    <em>{check.value}</em>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={onNext}>
                {passed ? "다음으로" : "건너뛰기"}
              </button>
            </div>
          )}
        </div>
        <div className="views" role="group" aria-label="3D 시점">
          {(Object.keys(VIEWS) as View[]).map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={view === key}
              onClick={() => setView(key)}
            >
              {VIEWS[key]}
            </button>
          ))}
        </div>
      </div>

      <div className="screens">
        <div className="screen">
          <div className="screen-head">
            <h3>
              실제 운전 <small>기록</small>
            </h3>
            <span
              className={
                scenario.kind === "crash" ? "verdict crash" : "verdict"
              }
            >
              {realOutcome(scenario)}
            </span>
          </div>
          <Screen
            hud={
              <p className="numbers">
                <Dial
                  label="속도"
                  value={kmh(now.real.speed)}
                  unit="km/h"
                  note={scenario.speedEstimated ? "추정" : ""}
                />
                <Dial
                  label="거리"
                  value={gapShown(tracks, "real", now).toFixed(1)}
                  unit="m"
                />
              </p>
            }
            banner={
              crashed ? (
                <strong className="banner crash">
                  {crashText(now.real.speed)}
                </strong>
              ) : (
                now.real.ended && (
                  <strong className="banner">기록 끝 · 충돌 피함</strong>
                )
              )
            }
          >
            <Scene3D
              tracks={tracks}
              side="real"
              view={view}
              getTime={getTime}
            />
          </Screen>
        </div>
        <div className="screen">
          <div className="screen-head">
            <h3>
              ACC 운전 <small>시뮬레이션</small>
            </h3>
            <span className={`verdict ${outcomeTone(result)}`}>
              {accOutcome(result)}
            </span>
          </div>
          <Screen
            hud={
              <p className="numbers">
                <Dial
                  label="속도"
                  value={kmh(now.acc.speed)}
                  unit="km/h"
                  note={scenario.speedEstimated ? "추정" : ""}
                />
                <Dial
                  label="거리"
                  value={gapShown(tracks, "acc", now).toFixed(1)}
                  unit="m"
                />
                {!now.acc.collided && (
                  <span className={now.acc.active ? "chip on" : "chip"}>
                    {now.acc.active ? "ACC 운전 중" : "넘겨받기 전 (기록대로)"}
                  </span>
                )}
                {/* 재생 막대 옆에 두면 나타날 때 막대의 폭이 바뀌므로 화면 안에 둔다 */}
                {skipping && (
                  <span className="chip">느린 구간 빠르게 넘김</span>
                )}
              </p>
            }
            banner={
              now.acc.collided ? (
                <strong className="banner crash">
                  {crashText(now.acc.speed)}
                </strong>
              ) : (
                // 피한 결과는 재생이 끝났을 때 알려 준다
                time >= tracks.duration && (
                  <strong className={`banner ${outcomeTone(result)}`}>
                    {accOutcome(result)}
                  </strong>
                )
              )
            }
          >
            <Scene3D tracks={tracks} side="acc" view={view} getTime={getTime} />
          </Screen>
        </div>
      </div>

      {/* 거리 그래프와 재생 막대는 같은 시간을 보여 주므로 한 면에 둔다 */}
      <div className="timeline">
        <Graph
          tracks={tracks}
          time={time}
          refLabel={
            scenario.kind === "crash"
              ? "실제 충돌"
              : "실제로 가장 가까웠던 순간"
          }
          onSeek={moveTo}
        />

        <div className="controls">
          <button type="button" className="play" onClick={toggle}>
            {playing
              ? "일시정지"
              : time >= tracks.duration
                ? "다시 보기"
                : "재생"}
          </button>
          <input
            type="range"
            aria-label="재생 위치"
            aria-valuetext={`${time.toFixed(1)}초`}
            min={0}
            max={tracks.duration}
            step={0.05}
            value={time}
            onChange={(event) => moveTo(Number(event.target.value))}
          />
          <span className="clock">
            {time.toFixed(1)} / {tracks.duration.toFixed(1)}초
          </span>
          <div className="group" role="group" aria-label="재생 속도">
            {RATES.map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={rate === value}
                onClick={() => setRate(value)}
              >
                {value}x
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="panels">
        <div className="panel">
          <div className="setting">
            <span id="mode-name">ACC 계산식</span>
            {/* 미션은 쓰는 계산식이 정해져 있다. 누를 수 없는 버튼을 두지 않고 이름만 적는다 */}
            {mission ? (
              <strong className="fixed">
                {mission.code ? "내 계산식" : "기본 ACC"}
              </strong>
            ) : (
              <div className="group" role="group" aria-labelledby="mode-name">
                <button
                  type="button"
                  aria-pressed={!editing}
                  onClick={() => applyCode(null)}
                >
                  기본 ACC
                </button>
                <button
                  type="button"
                  aria-pressed={editing}
                  onClick={() => applyCode(draft)}
                >
                  계산식 고치기
                </button>
              </div>
            )}
            <p className="hint">
              {mission
                ? mission.code
                  ? '"내 계산식" 칸의 코드를 고쳐서 풉니다.'
                  : "계산식은 미션 5에서 고칩니다."
                : editing
                  ? '"내 계산식" 칸의 코드를 고칩니다.'
                  : "비교 기준인 단순한 식입니다. 실제 차의 ACC가 아닙니다."}
            </p>
            <button
              type="button"
              className="help-button"
              aria-expanded={help}
              aria-controls="help"
              aria-label="설정 설명"
              onClick={() => setHelp(!help)}
            >
              {help ? "닫기" : "?"}
            </button>
          </div>
          {help && (
            <dl className="help" id="help">
              <dt>기본 ACC</dt>
              <dd>
                비교 기준으로 넣어 둔 단순한 식입니다. 실제 차의 ACC가 아닙니다.
                "계산식 고치기"를 누르면 이 식을 직접 고칠 수 있습니다.
              </dd>
              <dt>목표 간격</dt>
              <dd>
                달릴 때 앞차와 유지하려는 시간 간격입니다. 멈췄을 때의
                간격(2m)은 따로입니다.
              </dd>
              <dt>넘겨받는 시점</dt>
              <dd>
                운전을 사람에게서 ACC로 넘기는 순간입니다.{" "}
                {scenario.kind === "crash"
                  ? "실제 충돌"
                  : "실제로 가장 가까웠던 순간"}
                의 몇 초 전인지 고릅니다.
              </dd>
              <dt>최소 거리, 최대 감속</dt>
              <dd>
                ACC가 넘겨받은 뒤의 값입니다. 최소 거리가 {SAFE_GAP}m보다 짧으면
                아슬아슬하게 피한 것으로 봅니다.
              </dd>
              <dt>단축키</dt>
              <dd>스페이스로 재생하고 멈춥니다.</dd>
            </dl>
          )}
          <div className={focus === "targetGap" ? "setting focus" : "setting"}>
            <span id="gap-name">목표 간격</span>
            <input
              type="range"
              aria-labelledby="gap-name"
              aria-describedby="gap-hint"
              min={1}
              max={2.5}
              step={0.1}
              value={targetGap}
              disabled={lock.targetGap}
              aria-valuetext={`${targetGap.toFixed(1)}초`}
              onChange={(event) => setTargetGap(Number(event.target.value))}
              // 끌다가 놓았을 때 한 번 해 본 것으로 세고, 다시 재생한다
              onPointerUp={commitGap}
              onKeyUp={commitGap}
            />
            <strong>{targetGap.toFixed(1)}초</strong>
            <p className="hint" id="gap-hint">
              달릴 때 앞차와 둘 시간 간격
            </p>
          </div>
          <div className={focus === "takeover" ? "setting focus" : "setting"}>
            <span id="takeover-name">넘겨받는 시점</span>
            <div className="group" role="group" aria-labelledby="takeover-name">
              {TAKEOVERS.map((value) => (
                <button
                  type="button"
                  key={String(value)}
                  aria-pressed={takeover === value}
                  disabled={lock.takeover || !canTakeOver(scenario, value)}
                  onClick={() => chooseTakeover(value)}
                >
                  {takeoverName(value)}
                </button>
              ))}
            </div>
          </div>
          {/* 이 상황에만 해당하는 안내는 늘 보여 준다. 일반 설명은 물음표 안에 있다 */}
          {(lock.takeover || limit !== null || scenario.note) && (
            <p className="hint">
              {lock.takeover &&
                `이 미션에서는 넘겨받는 시점을 바꿀 수 없습니다(${takeoverName(takeover)} 고정). `}
              {limit !== null &&
                `운전자가 ${limit}초 전부터 세게 브레이크를 밟아, 그보다 늦은 시점은 고를 수 없습니다. `}
              {scenario.note}
            </p>
          )}
        </div>
        <div className="panel">
          <dl className="result">
            <div>
              <dt>실제 운전</dt>
              <dd className={scenario.kind === "crash" ? "crash" : undefined}>
                {realShort}
              </dd>
              {/* 충돌하지 않은 기록은 실제로 얼마나 가까웠는지를 함께 적는다 */}
              {scenario.kind !== "crash" && (
                <dd className="sub">
                  {realOutcome(scenario).replace("충돌 피함 · ", "")}
                </dd>
              )}
            </div>
            <div className="versus" aria-hidden="true">
              →
            </div>
            <div>
              <dt>
                {mine
                  ? "내 계산식 결과"
                  : editing
                    ? "기본 ACC 결과"
                    : "ACC 결과"}
              </dt>
              <dd className={outcomeTone(result) || undefined}>
                {accOutcome(result)}
              </dd>
            </div>
            <div>
              <dt>최소 거리</dt>
              <dd>{result.minGap.toFixed(1)}m</dd>
            </div>
            <div>
              <dt>최대 감속</dt>
              <dd>{result.maxDecel.toFixed(1)}m/s²</dd>
            </div>
          </dl>
          {notice && <p className="hint">{notice.trim()}</p>}
          {/* 미션의 달성과 힌트. 결과 옆에 두어 화면이 길어지지 않게 한다. 바뀔 때 읽어 준다 */}
          {mission && (
            <p className={passed ? "coach on" : "coach"} role="status">
              {passed
                ? `달성했습니다. ${mission.learn}`
                : blocked
                  ? "계산식의 오류를 먼저 고쳐 주세요."
                  : tries >= 2 && `힌트: ${mission.hint}`}
            </p>
          )}
        </div>
      </div>
      {/* 편집기는 넓은 화면에서는 오른쪽에 세로로 길게, 좁은 화면에서는 아래에 둔다 (index.css) */}
      {editing && (
        <Editor
          focus={focus === "code"}
          code={draft}
          changed={draft !== applied}
          problem={problem}
          onChange={onDraft}
          onApply={() => {
            tried();
            applyCode(draft);
          }}
          onReset={() => {
            onDraft(DEFAULT_CODE);
            applyCode(DEFAULT_CODE);
          }}
        />
      )}
    </section>
  );
}
