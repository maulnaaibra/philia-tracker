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
      <div className="min-h-screen app-bg-canvas flex items-center justify-center p-6 text-slate-900">
        <div className="w-full max-w-md rounded-2xl bg-white/95 backdrop-blur p-6 space-y-3 shadow-xl border border-slate-200">
          <h1 className="text-base font-extrabold">Halaman ini error</h1>
          <p className="text-xs text-slate-600">
            Ada masalah saat memuat bagian ini. Coba muat ulang; kalau masih
            terjadi, buka lagi dari menu.
          </p>
          <p className="text-[10px] font-mono text-slate-400 break-words">
            {this.state.error.message}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-crimson px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
            >
              Muat ulang
            </button>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="px-4 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Coba lagi
            </button>
          </div>
        </div>
      </div>
    );
  }
}
