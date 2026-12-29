import React from 'react';

interface State {
  error: Error | null;
}

/**
 * Jaring pengaman: kalau satu halaman crash, jangan tampilkan layar kosong.
 * Tampilkan pesan + tombol muat ulang.
 */
export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[app] crash', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div
        className="min-h-dvh flex items-center justify-center p-6"
        style={{
          backgroundColor: 'var(--bg-page, #131314)',
          color: 'var(--text-primary, #e3e3e3)',
        }}
      >
        <div
          className="w-full max-w-md rounded-2xl p-6 space-y-3 shadow-xl border"
          style={{
            backgroundColor: 'var(--bg-surface, #1e1f20)',
            borderColor: 'var(--border-subtle, #333537)',
          }}
        >
          <h1 className="text-base font-semibold">Halaman ini error</h1>
          <p
            className="text-xs leading-relaxed"
            style={{ color: 'var(--text-secondary, #c4c7c5)' }}
          >
            Ada masalah saat memuat bagian ini. Coba muat ulang; kalau masih
            terjadi, buka lagi dari menu.
          </p>
          <p
            className="text-[11px] break-words opacity-75"
            style={{ color: 'var(--text-muted, #9aa0a6)' }}
          >
            {this.state.error.message}
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer hover:opacity-90 transition"
              style={{
                backgroundColor: 'var(--accent, #a8c7fa)',
                color: 'var(--accent-on, #062e6f)',
              }}
            >
              Muat ulang
            </button>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="px-4 py-2 rounded-xl border text-xs font-medium cursor-pointer hover:opacity-90 transition"
              style={{
                backgroundColor: 'var(--bg-elevated, #282a2c)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
            >
              Coba lagi
            </button>
          </div>
        </div>
      </div>
    );
  }
}
