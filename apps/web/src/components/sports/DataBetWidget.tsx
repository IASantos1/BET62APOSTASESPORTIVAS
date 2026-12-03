'use client';

import * as React from 'react';

type WidgetType = 'genius' | 'stream';
type GeniusWidget = 'pitchTracker' | 'teamStats';

let bootstrapPromise: Promise<void> | null = null;

function loadDatabetBootstrap(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (customElements.get('databet-widget')) return Promise.resolve();
  if (!bootstrapPromise) {
    bootstrapPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-databet-widgets]');
      const script = existing ?? document.createElement('script');
      const done = () => resolve();
      const failed = () => {
        bootstrapPromise = null;
        reject(new Error('Não foi possível carregar os widgets da DATA.BET.'));
      };
      script.addEventListener('load', done, { once: true });
      script.addEventListener('error', failed, { once: true });
      if (!existing) {
        script.type = 'module';
        script.src = 'https://widgets-static.databet.cloud/bootstrap.js';
        script.dataset.databetWidgets = 'true';
        document.head.appendChild(script);
      }
      if (customElements.get('databet-widget')) resolve();
    });
  }
  return bootstrapPromise;
}

export function DataBetWidget({
  token,
  type,
  geniusWidget,
  className,
}: {
  token: string;
  type: WidgetType;
  geniusWidget?: GeniusWidget;
  className?: string;
}) {
  const host = React.useRef<HTMLDivElement>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    let element: HTMLElement | null = null;

    loadDatabetBootstrap()
      .then(() => {
        if (cancelled || !host.current) return;
        element = document.createElement('databet-widget');
        element.setAttribute('type', type);
        element.setAttribute('token', token);
        element.setAttribute('locale', 'pt');
        if (type === 'genius' && geniusWidget) {
          element.setAttribute('geniusLayout', 'standalone');
          element.setAttribute('geniusWidget', geniusWidget);
        }
        element.addEventListener('widget:state_changed', ((event: Event) => {
          const detail = (event as CustomEvent<{ type?: string; message?: string }>).detail;
          if (detail?.type === 'auth_failed') setError('A DATA.BET recusou a autenticação do widget. Verifica as credenciais e a autorização da conta.');
          else if (detail?.type === 'content_missing') setError('Este widget não está disponível para este jogo.');
          else if (detail?.type === 'error') setError(detail.message || 'O widget da DATA.BET não conseguiu carregar.');
          else if (detail?.type === 'loaded') setError(null);
        }) as EventListener);
        host.current.replaceChildren(element);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Erro ao carregar o widget.');
      });

    return () => {
      cancelled = true;
      element?.remove();
      host.current?.replaceChildren();
    };
  }, [token, type, geniusWidget]);

  return (
    <div className={className}>
      <div ref={host} className="min-h-40 w-full" />
      {error && <p role="status" className="mt-2 rounded-xl border border-bet62-border bg-bet62-surface/60 p-3 text-center text-sm text-white/65">{error}</p>}
    </div>
  );
}
