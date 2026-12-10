import React from 'react';

/** If a 3D scene fails (lost WebGL context, driver bug), drop it quietly: the page works without it. */
export default class SceneBoundary extends React.Component<{ children: React.ReactNode; fallback?: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? (this.props.fallback ?? null) : this.props.children; }
}
