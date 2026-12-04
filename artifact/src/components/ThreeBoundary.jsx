import { Component } from "react";

// Contains any failure inside a 3D view so the rest of the page keeps working.
export default class ThreeBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { this.props.onError?.(error); }
  render() { return this.state.failed ? this.props.fallback ?? null : this.props.children; }
}
