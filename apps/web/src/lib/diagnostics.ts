'use client';

// Modo diagnóstico (admin): mostra de onde vem cada jogo / mercado / seleção no quadro.
// Ligado por navegador (Admin). Com a migração para a DATA.BET como fonte única, serve sobretudo
// para inspeção; o selo do quadro é o "DB".
import * as React from 'react';

const DIAG_KEY = 'bet62-diag-source';

export function useDiagnostics() {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    const read = () => {
      try {
        setOn(localStorage.getItem(DIAG_KEY) === '1');
      } catch {
        setOn(false);
      }
    };
    read();
    window.addEventListener('storage', read);
    window.addEventListener('bet62-diag', read);
    return () => {
      window.removeEventListener('storage', read);
      window.removeEventListener('bet62-diag', read);
    };
  }, []);
  return on;
}

export function setDiagnostics(on: boolean) {
  try {
    if (on) localStorage.setItem(DIAG_KEY, '1');
    else localStorage.removeItem(DIAG_KEY);
  } catch {
    // sem armazenamento: fica desligado
  }
  window.dispatchEvent(new Event('bet62-diag'));
}
