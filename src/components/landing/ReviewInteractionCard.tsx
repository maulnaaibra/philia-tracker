import { ReviewMotionGraphic } from './ReviewMotionGraphic';

export interface ReviewInteractionCardProps {
  visible?: boolean;
  playingOverride?: boolean;
  reducedMotionOverride?: boolean;
  activeIndexOverride?: number;
  onStepNext?: () => void;
  className?: string;
}

export function ReviewInteractionCard({
  visible = true,
  playingOverride,
  reducedMotionOverride,
  className = '',
}: ReviewInteractionCardProps) {
  return (
    <article
      style={{ transitionDelay: '220ms' }}
      className={`lg:col-span-7 py-6 sm:py-7 text-[var(--text-primary)] min-h-[245px] flex flex-col justify-between gap-5 overflow-hidden transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
      } ${className}`}
    >
      <ReviewMotionGraphic
        playing={playingOverride ?? true}
        reducedMotionOverride={reducedMotionOverride}
      />

      {/* Bottom card heading & description */}
      <div className="space-y-1 pt-1">
        <h3 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Review &amp; Interaksi
        </h3>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed max-w-[46ch]">
          Kartu kosakata FSRS, integrasi AnkiConnect, dan reader novel interaktif di satu tempat.
        </p>
      </div>
    </article>
  );
}
