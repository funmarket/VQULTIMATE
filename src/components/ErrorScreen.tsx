import { Component, type ReactNode } from 'react';

export class ErrorScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-xl font-black">Something went wrong</h1>
        <p className="text-sm">Reload to try again.</p>
        <button type="button" onClick={() => window.location.reload()} className="min-h-11 px-6 rounded-xl bg-[#0866FF] text-white font-bold">
          Reload
        </button>
      </main>
    );
  }
}
