import { useEffect, useRef, type CSSProperties } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { initMariMulaiMotion } from './mariMulaiMotion';
import './mariMulaiMotion.css';

const FOOTER_WORD_1 = [...'Philia'];
const FOOTER_WORD_2 = [...'Tracker'];

interface AmbientKanjiSpec {
  char: string;
  left: string;
  top: string;
  size: string;
  dx: string;
  dy: string;
  rot: string;
  dur: string;
  delay: string;
  opMin: number;
  opMax: number;
}

// 8 independent ambient-floating kanji behind "MARI MULAI GRATIS!" (GPU transform + opacity only)
const AMBIENT_KANJI: ReadonlyArray<AmbientKanjiSpec> = [
  { char: '語', left: '6%', top: '14%', size: 'clamp(2.2rem,4.6vw,4.4rem)', dx: '6px', dy: '-18px', rot: '-3.5deg', dur: '7.4s', delay: '-1.2s', opMin: 0.16, opMax: 0.28 },
  { char: '聞', left: '4%', top: '42%', size: 'clamp(1.7rem,3.4vw,3.2rem)', dx: '-7px', dy: '14px', rot: '2.8deg', dur: '9.2s', delay: '-4.6s', opMin: 0.16, opMax: 0.25 },
  { char: '字', left: '7%', top: '64%', size: 'clamp(2.1rem,4.8vw,4.5rem)', dx: '9px', dy: '-12px', rot: '4deg', dur: '8.3s', delay: '-2.7s', opMin: 0.16, opMax: 0.27 },
  { char: '本', left: '11%', top: '80%', size: 'clamp(2.5rem,5.4vw,5.1rem)', dx: '-5px', dy: '-20px', rot: '-2.4deg', dur: '10.6s', delay: '-6.3s', opMin: 0.16, opMax: 0.24 },
  { char: '読', left: '84%', top: '16%', size: 'clamp(2.3rem,5vw,4.8rem)', dx: '-8px', dy: '16px', rot: '3.2deg', dur: '8.8s', delay: '-3.4s', opMin: 0.16, opMax: 0.28 },
  { char: '漢', left: '90%', top: '38%', size: 'clamp(2.4rem,5.2vw,4.9rem)', dx: '5px', dy: '-22px', rot: '-4deg', dur: '6.8s', delay: '-0.9s', opMin: 0.16, opMax: 0.26 },
  { char: '学', left: '91%', top: '60%', size: 'clamp(2rem,4.4vw,4.2rem)', dx: '-10px', dy: '-14px', rot: '2.5deg', dur: '9.8s', delay: '-5.2s', opMin: 0.16, opMax: 0.25 },
  { char: '夢', left: '82%', top: '78%', size: 'clamp(2.2rem,4.6vw,4.4rem)', dx: '7px', dy: '12px', rot: '-3deg', dur: '7.9s', delay: '-7.1s', opMin: 0.16, opMax: 0.27 },
];

interface EditorialFooterProps {
  onOpenDashboard: () => void;
}

export function EditorialFooter({ onOpenDashboard }: EditorialFooterProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef<HTMLElement>(null);
  const wordmarkRef = useRef<HTMLDivElement>(null);
  const taglineRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    return initMariMulaiMotion(motionRef.current, regionRef.current, {
      wordmark: wordmarkRef.current,
      tagline: taglineRef.current,
    });
  }, []);

  return (
    <div ref={regionRef} className="w-full bg-[var(--bg-page)]">
      {/* Kinetic Motion Graphic Final CTA (independent CSS ambient-float kanji behind canvas) */}
      <section
        ref={motionRef}
        aria-label="Mari Mulai Gratis"
        className="mm mm-paused bg-transparent"
      >
        <div aria-hidden="true" className="mm-kanji-layer">
          {AMBIENT_KANJI.map((k) => (
            <span
              key={k.char}
              className="mm-kanji"
              style={
                {
                  left: k.left,
                  top: k.top,
                  fontSize: k.size,
                  '--k-dx': k.dx,
                  '--k-dy': k.dy,
                  '--k-rot': k.rot,
                  '--k-dur': k.dur,
                  '--k-delay': k.delay,
                  '--k-op-min': k.opMin,
                  '--k-op-max': k.opMax,
                } as CSSProperties
              }
            >
              {k.char}
            </span>
          ))}
        </div>
        <canvas
          className="mm-canvas"
          role="img"
          aria-label="Mari mulai gratis!"
        />
        <button
          type="button"
          onClick={onOpenDashboard}
          className="mm-cta"
        >
          <span>Ke Dashboard Anda</span>
          <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
        </button>
      </section>

      {/* Seamless Compact Footer (guaranteed visible wordmark) */}
      <footer
        data-editorial-footer="true"
        className="w-full overflow-x-clip bg-[var(--bg-page)] text-[var(--text-primary)] pt-4 sm:pt-6 pb-10 px-5 sm:px-8"
      >
        <div className="max-w-7xl mx-auto text-center space-y-4">
          <div className="space-y-2">
            <div
              ref={wordmarkRef}
              aria-label="Philia Tracker"
              className="inline-flex items-baseline justify-center gap-2.5 sm:gap-3.5 whitespace-nowrap font-extrabold tracking-tight leading-none text-[clamp(2.2rem,8.5vw,5.25rem)] select-none py-1.5 overflow-visible"
            >
              <span aria-hidden="true" className="inline-flex text-[var(--text-primary)]">
                {FOOTER_WORD_1.map((ch, idx) => (
                  <span
                    key={`p-${idx}`}
                    className="mm-footer-char inline-block"
                  >
                    {ch}
                  </span>
                ))}
              </span>
              <span aria-hidden="true" className="inline-flex text-[var(--accent-strong)]">
                {FOOTER_WORD_2.map((ch, idx) => (
                  <span
                    key={`t-${idx}`}
                    className="mm-footer-char inline-block"
                  >
                    {ch}
                  </span>
                ))}
              </span>
            </div>
            <p
              ref={taglineRef}
              className="mm-footer-tagline text-[var(--text-muted)] text-sm sm:text-base font-medium"
            >
              ruang immersion bahasa Jepang — konsisten tiap hari
            </p>
          </div>

          <nav
            aria-label="Navigasi footer"
            className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-1 text-xs sm:text-sm font-medium text-[var(--text-secondary)]"
          >
            <a href="#tur-3d" className="hover:text-[var(--accent-strong)] transition-colors">
              Tur 3D
            </a>
            <a href="#fitur" className="hover:text-[var(--accent-strong)] transition-colors">
              Fitur
            </a>
            <a href="#preview" className="hover:text-[var(--accent-strong)] transition-colors">
              Preview
            </a>
            <a href="#kalkulator" className="hover:text-[var(--accent-strong)] transition-colors">
              Kalkulator JLPT
            </a>
            <a href="#komunitas" className="hover:text-[var(--accent-strong)] transition-colors">
              Komunitas
            </a>
            <Link to="/login" className="hover:text-[var(--accent-strong)] transition-colors">
              Masuk / Daftar
            </Link>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="hover:text-[var(--accent-strong)] transition-colors cursor-pointer"
            >
              Dashboard
            </button>
          </nav>

          <p className="text-[11px] font-medium text-[var(--text-muted)] pt-1">
            philiatracker.my.id
          </p>
        </div>
      </footer>
    </div>
  );
}
