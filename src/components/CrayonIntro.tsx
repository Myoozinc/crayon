import React, { useEffect, useState } from 'react';

interface Props {
  onDone?: () => void;
}

export const CrayonIntro: React.FC<Props> = ({ onDone }) => {
  const [phase, setPhase] = useState<'draw' | 'fade' | 'gone'>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return 'gone';
    }
    return 'draw';
  });

  useEffect(() => {
    if (phase === 'gone') {
      onDone?.();
      return;
    }
    const t1 = window.setTimeout(() => setPhase('fade'), 1380);
    const t2 = window.setTimeout(() => {
      setPhase('gone');
      onDone?.();
    }, 1820);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  if (phase === 'gone') return null;

  return (
    <div
      className={`cr-intro-overlay ${phase === 'fade' ? 'is-fading' : ''}`}
      onClick={() => {
        setPhase('gone');
        onDone?.();
      }}
      aria-label="Iniciando Crayon"
    >
      <div className="cr-intro-stage">
        <div className="cr-intro-mark-row">
          <div className="cr-intro-pencil" aria-hidden="true">
            <svg width="42" height="42" viewBox="0 0 24 24" fill="none">
              <path
                d="M4.5 19.5L7.6 12.1L16.4 3.3C17.2 2.5 18.5 2.5 19.3 3.3L20.7 4.7C21.5 5.5 21.5 6.8 20.7 7.6L11.9 16.4L4.5 19.5Z"
                fill="var(--crayon)"
              />
              <path d="M13.5 6.2L17.8 10.5" stroke="var(--sheet)" strokeWidth="1.7" strokeLinecap="round" />
              <path d="M11.1 8.6L15.4 12.9" stroke="var(--sheet)" strokeWidth="1.2" strokeLinecap="round" opacity="0.72" />
            </svg>
          </div>
          <span className="cr-intro-wordmark">Crayon</span>
        </div>

        <svg className="cr-intro-line" viewBox="0 0 220 14" fill="none" aria-hidden="true">
          <path d="M8 9.5 C 62 3.5, 148 4.2, 212 8.5" />
        </svg>

        <div className="cr-intro-sub">MYOOZLABS · EDITORIAL</div>
      </div>
    </div>
  );
};
