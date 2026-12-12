"use client";

import { Component, type ReactNode } from "react";

/** Keeps one broken panel from taking the whole page (and the preview) down with it. */
export default class PanelBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null; key: string }> {
  state = { error: null as Error | null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: { resetKey: string }, state: { error: Error | null; key: string }) {
    // switching tab or trip gives the panel a fresh start
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error) {
    console.error("[tripzy] panel crashed", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-4 text-sm">
        <strong>This panel hit a snag.</strong>
        <span className="text-muted">{this.state.error.message}</span>
        <button className="btn" onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    );
  }
}
