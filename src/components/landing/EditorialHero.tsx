import { useEffect, useRef } from 'react';
import heroAnkiUrl from '../../assets/hero-anki.png';
import { useI18n } from '../../lib/i18n';
import { initHero } from './heroEngine';
import './philiaHero.css';

interface EditorialHeroProps {
  isCloudLoggedIn: boolean;
  loginLabel: string;
  onOpenDashboard: () => void;
  onOpenAuth: () => void;
}

export function EditorialHero({
  isCloudLoggedIn,
  loginLabel,
  onOpenDashboard,
  onOpenAuth,
}: EditorialHeroProps) {
  const heroRef = useRef<HTMLElement>(null);
  const { lang, t } = useI18n();

  useEffect(() => {
    return initHero(heroRef.current, heroAnkiUrl);
  }, [lang, isCloudLoggedIn]);

  return (
    <section
      ref={heroRef}
      data-lang={lang}
      aria-label="Philia Tracker Hero"
      className="ph"
    >
      <div className="ph-text" key={`${lang}-${isCloudLoggedIn ? 'in' : 'out'}`}>
        <span className="ph-badge">{t('landing.tagline')}</span>
        <h1>
          <span>{t('landing.heroLine1')}</span>
          <span>{t('landing.heroLine2')}</span>
        </h1>
        <p>{t('landing.heroDesc')}</p>
        <div className="ph-btns">
          <button type="button" onClick={onOpenDashboard}>
            {t('landing.heroPrimaryCta')} →
          </button>
          <button type="button" onClick={onOpenAuth}>
            {isCloudLoggedIn ? t('landing.accountSwitch') : loginLabel}
          </button>
        </div>
      </div>
      <div className="ph-orbit" aria-hidden="true">
        <div className="ph-stage">
          <canvas />
          <div className="ph-logo">
            <img alt="" />
            <i />
          </div>
        </div>
      </div>
    </section>
  );
}
