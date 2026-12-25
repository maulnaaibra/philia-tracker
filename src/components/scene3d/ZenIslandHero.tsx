import React, { Suspense, lazy } from 'react';
import { SceneFallback } from './SceneFallback';

// Chunk Three.js dimuat terpisah agar konten hero tetap tampil cepat.
const ZenIslandScene = lazy(() => import('./ZenIslandScene'));

const frameClass =
  'relative w-full h-[440px] sm:h-[500px] lg:h-[580px] rounded-3xl overflow-hidden bg-[radial-gradient(circle_at_50%_55%,#14284a,#0B1220_65%)] border border-[#7dd3fc]/15 shadow-2xl';

class SceneErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.warn('[ZenIslandHero] diorama 3D gagal dimuat, memakai fallback statis.', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={frameClass}>
        <SceneFallback variant="error" />
      </div>
    );
  }
}

export function ZenIslandHero() {
  return (
    <SceneErrorBoundary>
      <Suspense
        fallback={
          <div className={frameClass}>
            <SceneFallback variant="loading" />
          </div>
        }
      >
        <ZenIslandScene />
      </Suspense>
    </SceneErrorBoundary>
  );
}
