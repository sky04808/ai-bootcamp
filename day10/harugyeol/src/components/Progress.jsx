// 할 일을 얼마나 끝냈는지 보여주는 막대
export default function Progress({ done, total }) {
  return (
    <div className="h-3 overflow-hidden rounded-full bg-blush" aria-hidden="true">
      <div className="h-full rounded-full bg-pink" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
    </div>
  )
}
