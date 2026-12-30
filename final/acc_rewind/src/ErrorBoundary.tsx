import { Component, type ReactNode } from 'react'

type Props = { fallback: ReactNode; children: ReactNode }

// 안쪽 화면에서 오류가 나도 그 자리에만 안내를 띄우고 나머지 화면은 지킨다.
// React에서 이 기능은 클래스로만 만들 수 있다
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
