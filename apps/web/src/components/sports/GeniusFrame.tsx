'use client';

// Widgets Genius do DATA.BET (minicampo, estatísticas…): o nosso servidor pede a ligação ao DATA.BET
// e a página mostra-a num iframe, como o script oficial faz.
import * as React from 'react';
import { Loader2 } from 'lucide-react';

export type GeniusKind = 'PITCH_TRACKER' | 'TEAM_STATS' | 'LINEUPS' | 'PLAY_BY_PLAY';

/** Widgets que o DATA.BET tem para o jogo (GENIUS, BASIC_SCOREBOARD, GAMES_STATISTICS, STREAM…). */
export interface WidgetInfo {
  types: string[];
  /** Widgets Genius disponíveis (PITCH_TRACKER, TEAM_STATS…). */
  genius: string[];
}

export function useWidgetInfo(id: string, on: boolean): WidgetInfo | null {
  const [info, setInfo] = React.useState<WidgetInfo | null>(null);
  React.useEffect(() => {
    if (!on) {
      setInfo(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/databet/widget?id=${encodeURIComponent(id)}&what=info`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { info?: { widgets?: { type: string; features?: { widgets?: string[] | null } | null }[] | null } | null }) => {
        if (cancelled) return;
        const widgets = d.info?.widgets ?? [];
        setInfo({ types: widgets.map((w) => w.type), genius: widgets.find((w) => w.type === 'GENIUS')?.features?.widgets ?? [] });
      })
      .catch(() => !cancelled && setInfo({ types: [], genius: [] }));
    return () => {
      cancelled = true;
    };
  }, [id, on]);
  return info;
}

/** Altura automática para a largura disponível: o campo cresce com a largura, as estatísticas têm altura fixa. */
export const autoHeight = (kind: GeniusKind, w: number) => (kind === 'PITCH_TRACKER' ? Math.round(Math.min(620, Math.max(260, w * 0.62 + 90))) : 520);

export function GeniusFrame({ id, kind, className, heightPx }: { id: string; kind: GeniusKind; className?: string; /** Altura escolhida no admin; null/undefined = automática. */ heightPx?: number | null }) {
  const [link, setLink] = React.useState<string | null | undefined>(undefined);
  const box = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);
  React.useEffect(() => {
    let cancelled = false;
    setLink(undefined);
    fetch(`/api/databet/widget?id=${encodeURIComponent(id)}&what=genius&widget=${kind}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { link?: string | null }) => !cancelled && setLink(d.link || null))
      .catch(() => !cancelled && setLink(null));
    return () => {
      cancelled = true;
    };
  }, [id, kind]);
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => setWidth(Math.round(el.getBoundingClientRect().width));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className={className}>
      {link === undefined && <p className="flex items-center justify-center gap-2 p-6 text-sm text-white/50"><Loader2 size={16} className="animate-spin" /> A carregar…</p>}
      {link === null && <p className="p-6 text-center text-sm text-white/60">{kind === 'PITCH_TRACKER' ? 'Minicampo' : 'Estatísticas'} indisponível para este jogo.</p>}
      {link && width > 0 && (
        <iframe
          src={link}
          title={kind === 'PITCH_TRACKER' ? 'Minicampo do jogo' : 'Estatísticas do jogo'}
          className="block w-full border-0"
          style={{ height: heightPx || autoHeight(kind, width) }}
          allow="fullscreen"
        />
      )}
    </div>
  );
}
