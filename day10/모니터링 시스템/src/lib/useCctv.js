import { useCallback, useRef, useState } from 'react'

// CCTV API는 한 달에 100번까지만 부를 수 있어서 아껴 쓴다.
//   1. CCTV를 켜거나 고를 때만 부른다. 다른 자료처럼 정해진 간격으로 새로 받지 않는다.
//   2. 받은 목록은 이 브라우저(localStorage)에 하루 동안 저장해 두고 다시 쓴다.
//   3. 영상이 재생되지 않을 때만 새 주소를 받는다. 그것도 한 시간에 한 번까지만 한다.
const NAME = 'daegu-cctv'
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

function readSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(NAME))
    return saved?.items?.length && Date.now() - saved.updatedAt < DAY ? saved : null
  } catch {
    return null // 저장된 값이 깨졌거나 저장소를 쓸 수 없으면 새로 받는다
  }
}

export default function useCctv() {
  const [list, setList] = useState(readSaved) // { source, items, updatedAt }
  const [loading, setLoading] = useState(false)
  const request = useRef(null) // 받는 중이면 그 요청을 함께 기다린다

  // 목록을 돌려준다. fresh가 true이면 저장해 둔 목록 대신 새 영상 주소를 받는다.
  const load = useCallback((fresh = false) => {
    const saved = readSaved()
    if (saved && (!fresh || Date.now() - saved.updatedAt < HOUR)) {
      setList(saved)
      return Promise.resolve(saved)
    }
    request.current ??= (async () => {
      setLoading(true)
      let result
      try {
        const response = await fetch(`/api/live?type=cctv${fresh ? '&fresh=1' : ''}`)
        if (!response.ok) throw new Error(`서버 응답 ${response.status}`)
        result = await response.json()
      } catch {
        result = { source: 'error', message: '서버에 연결하지 못했습니다.', updatedAt: Date.now() }
      }
      if (result.source === 'live' && result.items.length && !result.message) {
        try {
          localStorage.setItem(NAME, JSON.stringify(result))
        } catch {
          // 저장하지 못해도 이번 화면에서는 쓸 수 있다.
        }
      }
      // 새로 받지 못했으면 가지고 있던 목록을 그대로 쓴다.
      const next = result.source === 'error' && saved ? saved : result
      setList(next)
      setLoading(false)
      request.current = null
      return next
    })()
    return request.current
  }, [])

  return { list, loading, load }
}
