import { useRef } from 'react'

export type Problem = { message: string; line: number | null }

type Props = {
  focus: boolean // 미션에서 쓰는 조작부라 강조한다
  code: string
  changed: boolean // 고친 뒤 아직 적용하지 않았다
  problem: Problem | null
  onChange: (code: string) => void
  onApply: () => void
  onReset: () => void
}

export function Editor({ focus, code, changed, problem, onChange, onApply, onReset }: Props) {
  const gutter = useRef<HTMLPreElement>(null)
  const lines = code.split('\n').length

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      onApply()
    } else if (event.key === 'Tab' && !event.shiftKey) {
      // Tab은 들여쓰기로 쓴다. 키보드로 빠져나가려면 Esc를 누른다
      event.preventDefault()
      const area = event.currentTarget
      const { selectionStart: from, selectionEnd: to, value } = area
      if (from === to) {
        area.setRangeText('  ', from, to, 'end')
      } else {
        // 고른 줄들을 지우지 않고 줄마다 두 칸씩 들여쓴다
        const first = value.lastIndexOf('\n', from - 1) + 1
        const indented = value.slice(first, to).replace(/^/gm, '  ')
        area.setRangeText(indented, first, to, 'select')
      }
      onChange(area.value)
    } else if (event.key === 'Escape') {
      event.currentTarget.blur()
    }
  }

  return (
    <div className={focus ? 'panel editor focus' : 'panel editor'}>
      <div className="editor-head">
        <h3 id="editor-name">내 계산식</h3>
        <span className="hint">0.1초마다 이 함수가 불립니다. 가속도는 -3.5 ~ +2m/s² 안으로 잘립니다.</span>
      </div>
      <div className="code">
        <pre ref={gutter} aria-hidden="true">
          {Array.from({ length: lines }, (_, i) => (
            <span key={i} className={problem?.line === i + 1 ? 'bad' : undefined}>
              {i + 1}
              {'\n'}
            </span>
          ))}
        </pre>
        <textarea
          aria-labelledby="editor-name"
          aria-describedby="editor-keys"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          value={code}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          onScroll={(event) => {
            if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop
          }}
        />
      </div>
      <div className="editor-foot">
        <button type="button" className="apply" onClick={onApply} disabled={!changed}>
          적용
        </button>
        <button type="button" onClick={onReset}>
          처음으로 되돌리기
        </button>
        <span className="hint" id="editor-keys">
          {changed ? '아직 적용되지 않았습니다. ' : ''}Ctrl+Enter로 적용 · Esc로 편집 칸에서 나가기
        </span>
      </div>
      {/* 오류가 나도 화면에는 직전에 성공한 결과가 남아 있다 */}
      <p className="problem" role="alert">
        {problem && (
          <>
            {problem.line !== null && <strong>{problem.line}번째 줄: </strong>}
            {problem.message}
          </>
        )}
      </p>
    </div>
  )
}
