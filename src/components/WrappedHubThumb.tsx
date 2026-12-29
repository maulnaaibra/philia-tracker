import React from 'react';
import { Check, Play } from 'lucide-react';
import type { WrappedSlideId, WrappedVisualStyle } from '../lib/wrappedAnalytics';

interface WrappedHubThumbProps {
  slideId: WrappedSlideId;
  visualStyle?: WrappedVisualStyle;
  title: string;
  subtitle: string;
  seen: boolean;
  onClick: () => void;
}

export const WrappedHubThumb: React.FC<WrappedHubThumbProps> = React.memo(
  ({ slideId, title, subtitle, seen, onClick }) => {
    return (
      <button
        type="button"
        data-testid={`wrapped-hub-card-${slideId}`}
        onClick={onClick}
        style={{
          backgroundColor: 'var(--bg-surface, #1e1f20)',
          backgroundImage:
            'linear-gradient(155deg, color-mix(in srgb, var(--accent, #a8c7fa) 12%, var(--bg-surface, #1e1f20)) 0%, var(--bg-surface, #1e1f20) 72%)',
          borderColor: 'var(--border-subtle, #333537)',
        }}
        className="group relative aspect-[3/4] min-h-[180px] rounded-2xl border p-5 flex flex-col justify-center items-center text-center transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--accent,#a8c7fa)] cursor-pointer"
      >
        {seen && (
          <span
            title="Sudah dilihat"
            style={{ color: 'var(--accent, #a8c7fa)' }}
            className="absolute top-3 right-3 flex items-center justify-center"
          >
            <Check className="w-4 h-4 stroke-[2.2]" />
          </span>
        )}

        <div className="flex flex-col items-center justify-center px-1.5 space-y-2">
          <span
            className="text-lg sm:text-xl font-semibold tracking-tight leading-snug"
            style={{ color: 'var(--text-primary, #e3e3e3)' }}
          >
            {title}
          </span>

          <span
            className="inline-flex items-center gap-1.5 text-xs group-hover:text-[var(--text-primary,#e3e3e3)] transition line-clamp-2 max-w-[180px]"
            style={{ color: 'var(--text-muted, #9aa0a6)' }}
          >
            {!seen && (
              <Play className="w-3 h-3 fill-current shrink-0 opacity-80" />
            )}
            <span>{seen ? 'Putar ulang' : subtitle}</span>
          </span>
        </div>
      </button>
    );
  }
);
