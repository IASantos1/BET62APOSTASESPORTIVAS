'use client';

import * as React from 'react';
import Script from 'next/script';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from '../../stores/auth.store';

declare global {
  interface Window {
    SoftBetSportsbook?: {
      mount: (selector: string, options: Record<string, unknown>) => { destroy?: () => void; setSession?: (token: string | null) => void };
    };
  }
}

export function SoftbetBook({ initialRoute }: { initialRoute?: string }) {
  const instanceId = React.useId().replace(/:/g, '');
  const target = React.useRef<HTMLDivElement>(null);
  const book = React.useRef<{ destroy?: () => void; setSession?: (token: string | null) => void } | null>(null);
  const [ready, setReady] = React.useState(false);
  const [error, setError] = React.useState('');

  const mount = React.useCallback(() => {
    if (!target.current || !window.SoftBetSportsbook || book.current) return;
    book.current = window.SoftBetSportsbook.mount(`#${instanceId}`, {
      height: 'auto',
      lang: 'pt',
      ...(initialRoute ? { route: initialRoute } : {}),
      getSession: async () => {
        const response = await fetch('/api/sportsbook/session', { method: 'POST', credentials: 'include', cache: 'no-store' });
        if (response.status === 401) return null;
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Não foi possível iniciar a sessão.');
        return data;
      },
      getGuestSession: async () => {
        const response = await fetch('/api/sportsbook/guest-session', { method: 'POST', credentials: 'include', cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Não foi possível abrir o catálogo.');
        return data;
      },
      onEvent(name: string) {
        if (name === 'login_required') window.location.assign('/login?next=%2Fdesporto');
        if (name === 'deposit_required') window.location.assign('/carteira/deposito');
        if (name === 'bet_placed' || name === 'bet_settled' || name === 'cashout') void useAuthStore.getState().refresh();
      },
    });
    setReady(true);
  }, [initialRoute, instanceId]);

  React.useEffect(() => () => {
    book.current?.destroy?.();
    book.current = null;
  }, []);

  return (
    <>
      <Script src="https://book.softbet.io/embed.js" strategy="afterInteractive" onReady={mount} onError={() => setError('Não foi possível carregar o sportsbook Softbet.')} />
      <section className="mx-auto min-h-[70vh] max-w-[1600px] px-2 py-3 sm:px-5 lg:px-8">
        {!ready && !error && <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-white/60"><Loader2 className="animate-spin" size={18} /> A carregar sportsbook…</div>}
        {error && <div className="mx-auto max-w-xl rounded-xl border border-bet62-border bg-bet62-surface p-6 text-center"><p className="text-sm text-white/75">{error}</p><p className="mt-2 text-xs text-white/45">Confirme se o domínio deste site está autorizado na configuração Softbet.</p><Link href="/" className="mt-4 inline-block text-sm font-bold text-bet62-primary">Voltar ao início</Link></div>}
        <div id={instanceId} ref={target} className="min-h-[65vh]" />
      </section>
    </>
  );
}
