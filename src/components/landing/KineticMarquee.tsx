interface MarqueeRow {
  text: string;
  direction: 'left' | 'right';
  colorClass: string;
}

const ROWS: MarqueeRow[] = [
  {
    text: 'IMMERSION · 読書 · LISTENING · 継続 · ANKI · KANJI · JLPT · STREAK · KONSISTEN · ',
    direction: 'left',
    colorClass: 'text-[var(--text-muted)]/60',
  },
  {
    text: 'JLPT · STREAK · KONSISTEN · IMMERSION · 読書 · LISTENING · 継続 · ANKI · KANJI · ',
    direction: 'right',
    colorClass: 'text-[var(--accent-strong)]/65',
  },
];

export function KineticMarquee() {
  return (
    <section
      aria-hidden="true"
      className="relative w-full bg-[var(--bg-page)] py-8 sm:py-10 overflow-x-clip select-none"
    >
      <div className="space-y-1.5 sm:space-y-2">
        {ROWS.map((row, idx) => (
          <div key={idx} className="flex overflow-hidden whitespace-nowrap">
            <div
              className={`flex shrink-0 ${
                row.direction === 'left'
                  ? 'editorial-anim-marquee-l'
                  : 'editorial-anim-marquee-r'
              }`}
            >
              {[0, 1].map((dup) => (
                <span
                  key={dup}
                  className={`font-display uppercase leading-none text-[clamp(2.2rem,5vw,3.6rem)] tracking-[0.04em] pr-4 ${row.colorClass}`}
                >
                  {row.text}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
