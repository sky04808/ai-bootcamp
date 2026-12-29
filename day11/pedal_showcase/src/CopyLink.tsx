import { useEffect, useState } from 'react'

export function CopyLink({ sceneId }: { sceneId: string }) {
  const [result, setResult] = useState<'none' | 'copied' | 'failed'>('none')
  const link = `${window.location.origin}${import.meta.env.BASE_URL}?scene=${sceneId}`

  useEffect(() => {
    if (result !== 'copied') return
    const timer = setTimeout(() => setResult('none'), 2000)
    return () => clearTimeout(timer)
  }, [result])

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setResult('copied')
    } catch {
      setResult('failed')
    }
  }

  return (
    <div className="copy">
      <button type="button" onClick={copy}>
        <span aria-live="polite">{result === 'copied' ? '복사했습니다' : '링크 복사'}</span>
      </button>
      {/* 복사가 막힌 브라우저에서는 직접 복사할 수 있게 주소를 보여 준다 */}
      {result === 'failed' && (
        <input readOnly aria-label="장면 링크" value={link} onFocus={(event) => event.target.select()} />
      )}
    </div>
  )
}
