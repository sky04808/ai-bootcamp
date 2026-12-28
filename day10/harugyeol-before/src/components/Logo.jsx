import { Link } from 'react-router-dom'

export default function Logo() {
  return (
    <Link to="/" className="inline-flex items-center gap-2 font-display text-2xl">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
        <rect width="32" height="32" rx="9" className="fill-cherry" />
        <path
          d="M5 13q5.5-5 11 0t11 0M5 21q5.5-5 11 0t11 0"
          fill="none"
          stroke="#fff"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
      하루결
    </Link>
  )
}
