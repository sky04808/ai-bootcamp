import { useEffect, useState } from 'react'

const REFRESH = { air: 600, incidents: 120, traffic: 120, cctv: 300, weather: 600, districts: 600 } // 초

// 서버에서 실시간 자료를 받아 오고, 정해진 간격으로 새로 받는다.
export default function useLive() {
  const [live, setLive] = useState({}) // 예: { air: { source, updatedAt, ... } }

  useEffect(() => {
    let isActive = true
    const timers = {}
    const load = async (type) => {
      let result
      try {
        const response = await fetch(`/api/live?type=${type}`)
        if (!response.ok) throw new Error(`서버 응답 ${response.status}`)
        result = await response.json()
      } catch {
        result = { source: 'error', message: '서버에 연결하지 못했습니다.', updatedAt: Date.now() }
      }
      if (!isActive) return
      // 실패했으면 다음 차례를 기다리지 않고 20초 뒤에 다시 받는다.
      timers[type] = setTimeout(load, (result.message ? 20 : REFRESH[type]) * 1000, type)
      setLive((old) => {
        // 잠깐 실패했을 때는 마지막으로 받은 값을 남기고 오류만 함께 표시한다.
        const before = old[type]
        if (result.source === 'error' && before && before.source !== 'error') {
          return { ...old, [type]: { ...before, message: result.message } }
        }
        return { ...old, [type]: result }
      })
    }
    Object.keys(REFRESH).forEach(load)
    return () => {
      isActive = false
      Object.values(timers).forEach(clearTimeout)
    }
  }, [])

  return live
}
