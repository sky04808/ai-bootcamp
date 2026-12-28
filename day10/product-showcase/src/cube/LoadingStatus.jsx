// 모델을 받는 동안 화면 중앙에 보이는 진행률
export default function LoadingStatus({ status, progress }) {
  if (status === 'error') {
    return (
      <div className="loading" role="alert">
        <p>모델을 불러오지 못했습니다. 새로고침해 주세요.</p>
      </div>
    )
  }

  // 다 받은 뒤에도 화면에 그릴 준비가 필요해서, 실제로 보이기 전까지는 99%로 둔다.
  const percent = status === 'ready' ? 100 : Math.min(99, Math.floor(progress * 100))

  return (
    <div className={`loading ${status === 'ready' ? 'done' : ''}`} aria-hidden={status === 'ready'}>
      <strong>{percent}%</strong>
      <div
        className="bar"
        role="progressbar"
        aria-label="3D 모델 불러오는 중"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ transform: `scaleX(${percent / 100})` }} />
      </div>
      <p>모델을 불러오는 중</p>
    </div>
  )
}
