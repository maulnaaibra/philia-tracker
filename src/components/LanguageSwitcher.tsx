import React from 'react';
import { Languages } from 'lucide-react';
import { LANGUAGES, useI18n, type Language } from '../lib/i18n';

interface LanguageSwitcherProps {
  className?: string;
  compact?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  className = '',
  compact = false,
}) => {
  const { lang, setLang } = useI18n();

  if (compact) {
    return (
      <select
        value={lang}
        onChange={(e) => setLang(e.target.value as Language)}
        aria-label="Language"
        className={`px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-[var(--bg-surface,#1e1f20)] border border-slate-200 dark:border-[var(--border-subtle,#333537)] text-[11px] font-bold text-slate-700 dark:text-slate-100 focus:outline-none focus:border-sky-500 cursor-pointer ${className}`}
      >
        {LANGUAGES.map((item) => (
          <option
            key={item.id}
            value={item.id}
            className="bg-white text-slate-900 dark:bg-[var(--bg-surface,#1e1f20)] dark:text-slate-100"
          >
            {item.short}
          </option>
        ))}
      </select>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 ${className}`}
      role="group"
      aria-label="Language"
    >
      <Languages className="w-3.5 h-3.5 text-slate-500 ml-1 shrink-0" />
      {LANGUAGES.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => setLang(item.id)}
          title={item.label}
          aria-pressed={lang === item.id}
          className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
            lang === item.id
              ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          {item.short}
        </button>
      ))}
    </div>
  );
};
