import { Link } from 'react-router-dom'

export default function Logo() {
  return (
    <Link to="/" className="inline-flex items-center gap-2 text-xl font-bold tracking-tight">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
        <rect width="32" height="32" rx="10" className="fill-pink" />
        <path
          d="M6 13q5-5 10 0t10 0M6 20q5-5 10 0t10 0"
          fill="none"
          className="stroke-green"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      하루결
    </Link>
  )
}
