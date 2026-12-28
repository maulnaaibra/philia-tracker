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
  if (type === 'success') return '#34d399';
  if (type === 'error') return '#f87171';
  return '#38bdf8';
}

export function PhiliaToaster() {
  const { toasts, handlers } = useToaster({
    duration: 2800,
    success: { duration: 2600 },
    error: { duration: 3200 },
  });
  const { startPause, endPause } = handlers;

  // Cap simultaneous visible toasts so notifications never stack up and feel noisy.
  useEffect(() => {
    const visible = toasts.filter((t) => t.visible);
    if (visible.length <= MAX_VISIBLE_TOASTS) return;
    const overflow = visible.length - MAX_VISIBLE_TOASTS;
    for (let i = 0; i < overflow; i += 1) {
      toast.dismiss(visible[i].id);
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
          color: #e2e8f0;
          background: rgba(17, 24, 39, 0.94);
          border: 1px solid rgba(148, 163, 184, 0.18);
          box-shadow: 0 10px 26px -10px rgba(2, 6, 23, 0.65);
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          cursor: pointer;
          word-break: break-word;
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
          border: 1.5px solid rgba(148, 163, 184, 0.28);
          border-top-color: #38bdf8;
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
