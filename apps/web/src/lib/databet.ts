'use client';

// Leitura da DATA.BET no navegador. As rotas /api/databet falam com o sportsbook no servidor (o
// token nunca chega ao cliente) e devolvem o modelo BoardEvent já convertido; aqui fica só o ciclo
// de leitura — a lista de jogos do quadro e um jogo com todos os mercados (página do jogo).
import * as React from 'react';
import type { BoardEvent } from './board';

export interface DatabetFeedState {
  /** Já houve resposta (ou falha): o quadro pode ser mostrado. */
  ready: boolean;
  enabled: boolean;
  healthy: boolean;
  events: BoardEvent[];
  updatedAt: number | null;
  error: string | null;
  reload: () => void;
}

/** Lista de jogos da DATA.BET (ao vivo e próximos), relida a cada `intervalMs`. */
export function useDatabetFeed(intervalMs = 5_000): DatabetFeedState {
  const [state, setState] = React.useState<Omit<DatabetFeedState, 'reload'>>({
    ready: false,
    enabled: false,
    healthy: false,
    events: [],
    updatedAt: null,
    error: null,
  });
  const busy = React.useRef(false);

  const load = React.useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const r = await fetch('/api/databet/events?hours=72', { cache: 'no-store', signal: controller.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as { enabled?: boolean; healthy?: boolean; events?: BoardEvent[] };
      setState({
        ready: true,
        enabled: !!j.enabled,
        healthy: !!j.healthy,
        events: Array.isArray(j.events) ? j.events : [],
        updatedAt: Date.now(),
        error: null,
      });
    } catch (e) {
      const error = (e as Error).name === 'AbortError' ? 'A DATA.BET não respondeu a tempo.' : (e as Error).message;
      // Uma falha temporária não esvazia o quadro; só uma paragem longa (> 60 s) liberta a memória.
      setState((p) => ({
        ...p,
        ready: true,
        error,
        ...(p.updatedAt && Date.now() - p.updatedAt > 60_000 ? { events: [], healthy: false } : {}),
      }));
    } finally {
      clearTimeout(timeout);
      busy.current = false;
    }
  }, []);

  React.useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      if (stop) return;
      await load();
      if (!stop) timer = setTimeout(run, document.hidden ? intervalMs * 3 : intervalMs);
    };
    void run();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [load, intervalMs]);

  return { ...state, reload: load };
}

/**
 * Um jogo da DATA.BET com todos os mercados (página do jogo), relido a cada 5 s ao vivo / 30 s antes.
 * O id contém ":" (ex.: "10:e04632b6-…"), por isso vai codificado no URL.
 */
export function useDatabetEvent(id: string | null, live: boolean): BoardEvent | null {
  const [event, setEvent] = React.useState<BoardEvent | null>(null);
  React.useEffect(() => {
    if (!id) {
      setEvent(null);
      return;
    }
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      try {
        const r = await fetch(`/api/databet/events/${encodeURIComponent(id)}`, { cache: 'no-store' });
        if (r.ok && !stop) setEvent(((await r.json()) as { event?: BoardEvent }).event ?? null);
      } catch {
        // tenta outra vez no próximo ciclo
      }
      if (!stop) timer = setTimeout(run, live ? 5_000 : 30_000);
    };
    void run();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id, live]);
  return event;
}
