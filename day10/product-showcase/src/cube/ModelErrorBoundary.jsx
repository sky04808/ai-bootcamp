import { Component } from 'react'

// 모델을 불러오지 못해도 페이지 전체가 하얗게 멈추지 않게 막아준다.
export default class ModelErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onError()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}
