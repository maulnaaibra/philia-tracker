interface SceneFallbackProps {
  variant: 'loading' | 'error';
}

/**
 * Tampilan statis (tanpa WebGL) untuk diorama Pulau Philia: dipakai saat chunk 3D
 * masih dimuat, atau saat WebGL tidak tersedia / konteks GPU hilang.
 */
export function SceneFallback({ variant }: SceneFallbackProps) {
  const loading = variant === 'loading';
  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center gap-5 px-6 text-center"
      role={loading ? 'status' : undefined}
    >
      <div aria-hidden="true" className={`relative w-48 h-32 ${loading ? 'motion-safe:animate-pulse' : ''}`}>
        {/* Siluet pulau melayang */}
        <div className="absolute left-1/2 top-10 -translate-x-1/2 w-44 h-9 rounded-[50%] bg-[var(--bg-elevated)] shadow-[0_0_40px_rgba(var(--accent-rgb),0.22)]" />
        <div className="absolute left-1/2 top-[3.6rem] -translate-x-1/2 w-0 h-0 border-l-[80px] border-r-[80px] border-t-[64px] border-l-transparent border-r-transparent border-t-[var(--bg-surface)]" />
        {/* Torii */}
        <div className="absolute left-1/2 top-0 -translate-x-1/2 w-20 h-12">
          <div className="absolute inset-x-0 top-0 h-1.5 rounded-full bg-[var(--accent)]" />
          <div className="absolute inset-x-2 top-3 h-1 rounded-full bg-[var(--accent-strong)]" />
          <div className="absolute left-3 top-1 w-1.5 h-11 rounded-full bg-[var(--accent-strong)]" />
          <div className="absolute right-3 top-1 w-1.5 h-11 rounded-full bg-[var(--accent-strong)]" />
        </div>
        {/* Sakura */}
        <div className="absolute left-4 top-3 w-8 h-8 rounded-full bg-[#b886b4]" />
        <div className="absolute right-3 top-5 w-7 h-7 rounded-full bg-[#e3a6c4]" />
      </div>
      <p className="text-xs font-bold text-[var(--text-secondary)] max-w-[260px] leading-relaxed">
        {loading ? 'Memuat diorama 3D…' : 'Tampilan 3D tidak tersedia di perangkat ini.'}
      </p>
    </div>
  );
}
