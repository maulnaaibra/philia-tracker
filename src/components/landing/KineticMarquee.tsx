interface MarqueeRow {
  text: string;
  direction: 'left' | 'right';
  styleClass: string;
  outline?: boolean;
}

const ROWS: MarqueeRow[] = [
  {
    text: 'IMMERSION ✦ 読書 ✦ LISTENING ✦ 継続 ✦ ANKI ✦ KANJI ✦ JLPT ✦ STREAK ✦ KONSISTEN ✦ ',
    direction: 'left',
    styleClass: 'text-[#f4f1ea]',
  },
  {
    text: 'JLPT ◎ STREAK ◎ KONSISTEN ◎ IMMERSION ◎ 読書 ◎ LISTENING ◎ 継続 ◎ ANKI ◎ KANJI ◎ ',
    direction: 'right',
    styleClass: 'text-[#c8ff2e]',
  },
  {
    text: 'LISTENING ▲ 継続 ▲ ANKI ▲ KANJI ▲ JLPT ▲ STREAK ▲ KONSISTEN ▲ IMMERSION ▲ 読書 ▲ ',
    direction: 'left',
    styleClass: 'text-transparent',
    outline: true,
  },
  {
    text: 'KONSISTEN ✺ IMMERSION ✺ 読書 ✺ LISTENING ✺ 継続 ✺ ANKI ✺ KANJI ✺ JLPT ✺ STREAK ✺ ',
    direction: 'right',
    styleClass: 'text-[#ff4d1a]',
  },
];

export function KineticMarquee() {
  return (
    <section
      aria-hidden="true"
      className="relative w-full bg-[#2b44ff] overflow-x-clip overflow-y-hidden pt-12 pb-20 sm:pt-16 sm:pb-28 select-none"
    >
      <div className="-rotate-3 scale-[1.06] space-y-1 sm:space-y-2 py-2">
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
                  style={
                    row.outline
                      ? { WebkitTextStroke: '2px #f4f1ea' }
                      : undefined
                  }
                  className={`font-display uppercase leading-[0.95] text-[clamp(3.2rem,8.8vw,6.8rem)] tracking-[0.02em] pr-4 ${row.styleClass}`}
                >
                  {row.text}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Curved wipe penutup bawah menuju latar gelap 3D Zen Island (#07111c) */}
      <svg
        viewBox="0 0 1440 80"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 -bottom-[1px] w-full h-10 sm:h-16 block"
      >
        <path d="M0,80 L0,46 Q720,-28 1440,46 L1440,80 Z" fill="#07111c" />
      </svg>
    </section>
  );
}
