'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Header } from '../../components/layout/Header';
import { useAuthStore } from '../../stores/auth.store';

const EMBED_SRC = 'https://book.softbet.io/embed.js';

interface BookHandle {
  setSession(token: unknown): void;
  destroy(): void;
}
interface SoftbetSdk {
  mount(target: string | Element, options: Record<string, unknown>): BookHandle;
}
declare global {
  interface Window {
    SoftBetSportsbook?: SoftbetSdk;
  }
}

/** Carrega o embed.js da Softbet uma única vez (não pode ser agrupado no bundle). */
let loader: Promise<SoftbetSdk> | null = null;
function loadSdk() {
  if (window.SoftBetSportsbook) return Promise.resolve(window.SoftBetSportsbook);
  loader ??= new Promise<SoftbetSdk>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = EMBED_SRC;
    script.async = true;
    script.onload = () => (window.SoftBetSportsbook ? resolve(window.SoftBetSportsbook) : reject(new Error('embed.js sem SDK')));
    script.onerror = () => {
      loader = null;
      script.remove();
      reject(new Error('Não foi possível carregar o sportsbook.'));
    };
    document.head.appendChild(script);
  });
  return loader;
}

/** getSession(): token novo do nosso servidor a cada pedido; null se falhar. */
async function getSession() {
  try {
    const r = await fetch('/api/softbet/sportsbook-session', { method: 'POST', credentials: 'include', cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

export default function SoftbetSportsbookPage() {
  const router = useRouter();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const refresh = useAuthStore((s) => s.refresh);
  const bookRef = React.useRef<BookHandle | null>(null);
  const [state, setState] = React.useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    loadSdk()
      .then((sdk) => {
        if (cancelled) return;
        bookRef.current = sdk.mount('#softbet-sportsbook', {
          getSession,
          height: 'fill',
          lang: 'pt-PT',
          title: 'Sportsbook',
          onEvent(name: string, data: { message?: string; code?: string } | undefined) {
            if (name === 'ready') setState('ready');
            else if (name === 'login_required') router.push('/login?next=/sportsbook');
            else if (name === 'deposit_required') router.push('/carteira');
            else if (name === 'bet_placed' || name === 'bet_settled' || name === 'cashout' || name === 'balance') void refresh();
            else if (name === 'error') {
              setError(data?.message || data?.code || 'O sportsbook devolveu um erro.');
            }
          },
        });
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setState('error');
        setError(e.message);
      });
    return () => {
      cancelled = true;
      bookRef.current?.destroy();
      bookRef.current = null;
    };
  }, [router, refresh]);

  // Entrou ou saiu da conta: o livro troca de sessão sem recarregar a página.
  const firstUser = React.useRef(true);
  React.useEffect(() => {
    if (firstUser.current) {
      firstUser.current = false;
      return;
    }
    const book = bookRef.current;
    if (!book) return;
    if (!userId) book.setSession(null);
    else void getSession().then((s) => s && book.setSession(s));
  }, [userId]);

  return (
    <div className="min-h-screen bg-bet62-bg">
      <Header />
      <main className="relative">
        {state !== 'ready' && (
          <div className="pointer-events-none absolute inset-x-0 top-24 z-10 flex justify-center px-4">
            <div className="pointer-events-auto flex max-w-md items-center gap-2 rounded-xl border border-bet62-border bg-bet62-surface px-4 py-3 text-sm text-white/70">
              {state === 'loading' && !error ? (
                <><Loader2 size={16} className="animate-spin" /> A carregar o sportsbook…</>
              ) : (
                <span>{error ?? 'Não foi possível carregar o sportsbook.'}</span>
              )}
            </div>
          </div>
        )}
        <div id="softbet-sportsbook" className="h-[calc(100dvh-64px-72px)] w-full lg:h-[calc(100dvh-64px)]" />
      </main>
    </div>
  );
}
