import { useEffect } from 'react';
import toast, { resolveValue, useToaster, type Toast } from 'react-hot-toast';

const MAX_VISIBLE_TOASTS = 2;
const DECORATIVE_EMOJI_RE = /^(?:[✅✔✓🎉🔥✨❌⚠🚀💡🎯📌👍🙌💪]+[\s\uFE0F]*)+/u;

function normalizeToastCopy(raw: string): string {
  const cleaned = raw
    .replace(DECORATIVE_EMOJI_RE, '')
    .replace(/\s*!+\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || raw.trim();
}

function getDotColor(type: Toast['type']): string {
  if (type === 'success') return '#81c995';
  if (type === 'error') return '#f28b82';
  return 'var(--accent, #a8c7fa)';
}

export function PhiliaToaster() {
  const { toasts, handlers } = useToaster({
    duration: 2800,
    success: { duration: 2600 },
    error: { duration: 3200 },
  });
  const { startPause, endPause } = handlers;

  // Deduplicate identical visible messages and cap simultaneous visible toasts.
  useEffect(() => {
    const visible = toasts.filter((t) => t.visible);
    const seen = new Map<string, string>();
    const kept: Toast[] = [];
    for (let i = visible.length - 1; i >= 0; i -= 1) {
      const t = visible[i];
      const resolved = resolveValue(t.message, t);
      const key =
        typeof resolved === 'string'
          ? normalizeToastCopy(resolved).toLowerCase()
          : '';
      if (key && seen.has(key)) {
        toast.dismiss(t.id);
        continue;
      }
      if (key) seen.set(key, t.id);
      kept.unshift(t);
    }
    if (kept.length <= MAX_VISIBLE_TOASTS) return;
    const overflow = kept.length - MAX_VISIBLE_TOASTS;
    for (let i = 0; i < overflow; i += 1) {
      toast.dismiss(kept[i].id);
    }
  }, [toasts]);

  const active = toasts.slice(-4);
  if (active.length === 0) return null;

  return (
    <>
      <style>{`
        @keyframes philiaToastIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes philiaToastOut {
          from { opacity: 1; transform: translateY(0); }
          to { opacity: 0; transform: translateY(4px); }
        }
        @keyframes philiaToastSpin {
          to { transform: rotate(360deg); }
        }
        .philia-toaster-root {
          position: fixed;
          bottom: 20px;
          right: 20px;
          z-index: 99999;
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 8px;
          pointer-events: none;
        }
        @media (max-width: 639px) {
          .philia-toaster-root {
            left: 16px;
            right: 16px;
            bottom: 16px;
            align-items: center;
          }
        }
        .philia-toast-item {
          pointer-events: auto;
          display: inline-flex;
          align-items: center;
          gap: 9px;
          padding: 8px 14px;
          max-width: 340px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 500;
          line-height: 1.35;
          letter-spacing: -0.005em;
          color: var(--text-primary, #e3e3e3) !important;
          background: var(--bg-surface, #1e1f20) !important;
          border: 1px solid var(--border-subtle, #333537) !important;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28) !important;
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          cursor: pointer;
          word-break: break-word;
        }
        .philia-toast-item:hover {
          background: var(--bg-elevated, #282a2c) !important;
          color: var(--text-primary, #e3e3e3) !important;
        }
        .philia-toast-item[data-visible='true'] {
          animation: philiaToastIn 160ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .philia-toast-item[data-visible='false'] {
          animation: philiaToastOut 140ms ease-in forwards;
        }
        .philia-toast-dot {
          width: 7px;
          height: 7px;
          border-radius: 9999px;
          flex-shrink: 0;
        }
        .philia-toast-spinner {
          width: 13px;
          height: 13px;
          border-radius: 9999px;
          border: 1.5px solid var(--border-subtle, #333537);
          border-top-color: var(--accent, #a8c7fa);
          flex-shrink: 0;
          animation: philiaToastSpin 700ms linear infinite;
        }
      `}</style>
      <div
        className="philia-toaster-root"
        onMouseEnter={startPause}
        onMouseLeave={endPause}
        aria-live="polite"
      >
        {active.map((t) => {
          const resolved = resolveValue(t.message, t);
          const content =
            typeof resolved === 'string' ? normalizeToastCopy(resolved) : resolved;
          return (
            <div
              key={t.id}
              role={t.type === 'error' ? 'alert' : 'status'}
              data-visible={t.visible ? 'true' : 'false'}
              className="philia-toast-item"
              onClick={() => toast.dismiss(t.id)}
              title="Klik untuk menutup"
            >
              {t.type === 'loading' ? (
                <span className="philia-toast-spinner" aria-hidden="true" />
              ) : (
                <span
                  className="philia-toast-dot"
                  style={{ backgroundColor: getDotColor(t.type) }}
                  aria-hidden="true"
                />
              )}
              <span>{content}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}
