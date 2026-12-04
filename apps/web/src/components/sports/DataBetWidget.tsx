'use client';

import * as React from 'react';

// Tipos aceites pelo <databet-widget>: genius, stream, scoreboard, basic_scoreboard, pitch_tracker,
// games_statistics, h2h, teams_statistics, timeline, multi — ou vários separados por vírgulas.
type WidgetType = string;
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
  onState,
}: {
  token: string;
  type: WidgetType;
  geniusWidget?: GeniusWidget | string;
  className?: string;
  /** Diagnóstico (admin): recebe cada evento widget:* emitido pelo componente da DATA.BET. */
  onState?: (event: string, detail: unknown) => void;
}) {
  const onStateRef = React.useRef(onState);
  onStateRef.current = onState;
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
        onStateRef.current?.('created', { type, geniusWidget: geniusWidget ?? null });
        for (const name of ['widget:state_changed', 'widget:loaded', 'widget:error', 'widget:resize', 'widget:ready']) {
          element.addEventListener(name, ((event: Event) => onStateRef.current?.(name, (event as CustomEvent).detail ?? null)) as EventListener);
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
        onStateRef.current?.('bootstrap_failed', cause instanceof Error ? cause.message : String(cause));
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
