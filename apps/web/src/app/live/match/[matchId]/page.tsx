'use client';

// Detalhe do jogo: placar, estatísticas ao vivo (cartões, cantos…) e todos os mercados,
// cada odd clicável para o boletim.
import Link from 'next/link';
import * as React from 'react';
import { Activity, ArrowLeft, BarChart3, Clock3, Loader2, MonitorPlay } from 'lucide-react';
import { SportsShell } from '../../../../components/sports/SportsShell';
import { EmptyPanel } from '../../../../components/sports/blocks';
import { LeagueLogo, TeamLogo, leagueApiId } from '../../../../components/sports/Logos';
import { OddArrow } from '../../../../components/sports/blocks';
import { fmtWhen } from '../../../../components/sports/links';
import { fetchBetDistribution, fetchDescriptions, fetchMarketCatalog, type BetbyDescriptions, type BetbyDistribution, type BetbyMarketCatalog, type BetbyMarketCatalogEntry } from '../../../../lib/betby';
import { betbyIdOf, pickOf, suspendIfStale, useBoard, type BoardEvent } from '../../../../lib/board';
import { isWhId, useWinHouseEvent } from '../../../../lib/winhouse-board';
import { SourceBadge } from '../../../../components/sports/SourceBadge';
import { SPORT_BY_KEY, countryLabel } from '../../../../lib/sports/catalog';
import { useSlip } from '../../../../stores/slip.store';
import { cn } from '../../../../lib/utils';
import { fillTemplate, useSiteConfig } from '../../../../lib/site-config';
import { trackerFor } from '../../../../lib/tracker';
import { TrackerFrame } from '../../../../components/sports/TrackerFrame';
import { closeDecidedMarkets } from '../../../../lib/lifecycle';
import { useMarketTooltips } from '../../../../lib/tooltips';
import { LiveClockText } from '../../../../lib/clock';
import { useSportsTracker } from '../../../../components/sports/SportsTrackerContext';
import { type BetbyMarkets } from '../../../../lib/betby';

// Nomes curados dos mercados mais comuns (ids Betradar usados pela BETBY). Têm prioridade sobre o
// catálogo oficial porque já estão em português e são mais descritivos ("Total de golos" vs "Total").
// O catálogo oficial (/api/v3/descriptions/.../markets) cobre todos os restantes; o id só aparece
// como último recurso.
const MARKET_NAMES: Record<string, string> = {
  '1': 'Resultado final', '8': 'Próximo golo', '10': 'Dupla hipótese', '11': 'Empate anula aposta', '14': 'Handicap europeu',
  '16': 'Handicap', '18': 'Total de golos', '19': 'Total de golos (casa)', '20': 'Total de golos (fora)', '26': 'Par / Ímpar',
  '29': 'Ambas as equipas marcam', '35': 'Resultado e ambas marcam', '37': 'Resultado e total de golos', '45': 'Resultado exato',
  '47': 'Intervalo / Tempo regulamentar', '60': 'Resultado 1.ª parte', '63': 'Dupla hipótese 1.ª parte', '66': 'Handicap 1.ª parte',
  '68': 'Total de golos 1.ª parte', '69': 'Total 1.ª parte (casa)', '70': 'Total 1.ª parte (fora)', '74': '1.ª parte - Ímpar/Par',
  '75': '1.ª parte - Ambas marcam', '81': 'Resultado exato 1.ª parte', '83': 'Resultado 2.ª parte', '186': 'Vencedor',
  '187': 'Handicap de jogos', '189': 'Total de jogos', '199': 'Resultado exato (sets)', '202': 'Vencedor do set',
  '219': 'Vencedor (incl. prolongamento)', '223': 'Handicap (incl. prolongamento)', '225': 'Total (incl. prolongamento)',
  '340': 'Vencedor (incl. super over)', '406': 'Vencedor (incl. prolongamento e penalties)',
};
const OUTCOME_NAMES: Record<string, string> = {
  '2': 'Empate', '9': '1X', '10': '12', '11': 'X2', '12': 'Mais', '13': 'Menos', '70': 'Ímpar', '72': 'Par', '74': 'Sim', '76': 'Não',
  '1712': 'Empate',
  '78': '1 e Sim', '80': '1 e Não', '82': 'X e Sim', '84': 'X e Não', '86': '2 e Sim', '88': '2 e Não',
  '794': '1 e Menos', '796': '1 e Mais', '798': 'X e Menos', '800': 'X e Mais', '802': '2 e Menos', '804': '2 e Mais',
};
const STAT_NAMES: Record<string, string> = {
  corners: 'Cantos', yellow_cards: 'Cartões amarelos', red_cards: 'Cartões vermelhos', yellow_red_cards: 'Segundo amarelo',
};
// Categorias como no outro projeto (só aparecem as que têm mercados neste jogo).
const CATS: [string, string][] = [
  ['todos', 'Todos'], ['principais', 'Principais'], ['golos', 'Golos'], ['handicap', 'Handicap'], ['equipa', 'Equipa'],
  ['combinadas', 'Combinadas'], ['resultados', 'Resultados'], ['periodos', 'Períodos'], ['marcadores', 'Marcadores'],
  ['cantos', 'Cantos e cartões'], ['especiais', 'Especiais'],
];
const CAT_BY_ID: Record<string, string> = {
  '1': 'principais', '10': 'principais', '11': 'principais', '186': 'principais', '219': 'principais', '340': 'principais', '406': 'principais',
  '8': 'golos', '18': 'golos', '26': 'golos', '29': 'golos', '225': 'golos', '189': 'golos',
  '19': 'equipa', '20': 'equipa', '69': 'periodos', '70': 'periodos',
  '14': 'handicap', '16': 'handicap', '187': 'handicap', '223': 'handicap',
  '35': 'combinadas', '36': 'combinadas', '37': 'combinadas',
  '45': 'resultados', '47': 'resultados', '199': 'resultados',
  '60': 'periodos', '63': 'periodos', '66': 'periodos', '68': 'periodos', '74': 'periodos', '75': 'periodos', '81': 'periodos', '83': 'periodos', '202': 'periodos',
};
const CAT_BY_NAME: [string, RegExp][] = [
  ['cantos', /corner|card|booking|canto|cart[aã]o/i],
  ['marcadores', /scorer|player|marcador|jogador/i],
  ['periodos', /\b(half|quarter|period|set|innings?)\b|intervalo|parte\b|per[ií]odo|quarto/i],
  ['combinadas', /&|\band\b|\be\b.*(total|golos|ambas)/i],
  ['handicap', /handicap|spread/i],
  ['equipa', /\b(team [12]|home team|away team)\b|\(casa\)|\(fora\)|equipa/i],
  ['golos', /goal|total|both|golo|odd|even|\bpar\b|ímpar|marcam|marcar/i],
  ['resultados', /result|score|exact|margin|exato|resultado/i],
];
// Tipo de mercado (campo market_type do catálogo oficial): última rede quando o id e o nome não
// dizem nada. Ajuda sobretudo nos mercados exóticos, que antes caíam todos em "Especiais".
const CAT_BY_TYPE: Record<string, string> = {
  Total: 'golos', TotalFast: 'golos', TotalEP: 'golos', Range: 'golos', OddEven: 'golos',
  Handicap: 'handicap', HandicapFast: 'handicap', HandicapCorrectScore: 'handicap',
  Result: 'resultados', ResultFast: 'resultados', ResultEP: 'resultados', CorrectScore: 'resultados',
  CorrectScoreEP: 'resultados', Race: 'resultados', RacingResult: 'resultados',
  Combo: 'combinadas',
  PlayerProps: 'marcadores', PlayerPropsPlus: 'marcadores', PlayerPropsPlus2: 'marcadores',
  PlayerPropsH2H: 'marcadores', PlayerPropsTotal: 'marcadores', PlayerPropsCombo: 'marcadores',
  PlayerPropsExtra: 'marcadores', PlayerPropsYesNo: 'marcadores', PlayerPropsPrebuilt: 'marcadores',
  PlayerPropsOddEven: 'marcadores', PlayerPropsEP: 'marcadores', PlayersH2H: 'marcadores',
};
const catOf = (id: string, name: string, type?: string | null) =>
  CAT_BY_ID[id] ?? CAT_BY_NAME.find(([, re]) => re.test(name))?.[0] ?? (type ? CAT_BY_TYPE[type] : undefined) ?? 'especiais';

// Mercados principais primeiro, depois pelo id.
const ORDER = ['1', '186', '219', '340', '406', '10', '18', '29', '16', '11', '60', '68', '37', '35', '45'];
const marketRank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : 100 + Number(id) / 1e6);

/** Separa os especificadores de uma variante ("total=2.5|hcp=-1") num mapa {total:"2.5", hcp:"-1"}. */
function specifiersOf(variant: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (variant || '').split('|')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  }
  return out;
}

const VARIANT_PREFIX: Record<string, string> = {
  total: 'Linha ', hcp: 'Handicap ', setnr: 'Set ', gamenr: 'Jogo ', quarternr: 'Período ',
  periodnr: 'Período ', goalnr: 'Golo n.º ', inningsnr: 'Innings ', matchnr: 'Jogo ',
};

function variantLabel(variant: string) {
  // "type=…" e "variant=…" são ids internos (a linha visível é a mesma para todas as seleções).
  if (!variant) return '';
  const parts: string[] = [];
  for (const part of variant.split('|')) {
    const i = part.indexOf('=');
    const key = (i > 0 ? part.slice(0, i) : part).trim().toLowerCase();
    const value = i > 0 ? part.slice(i + 1).trim() : '';
    if (key === 'type' || key === 'variant' || !value) continue;
    parts.push(`${VARIANT_PREFIX[key] ?? `${key} `}${value}`);
  }
  return parts.join(' · ');
}

/**
 * Preenche os marcadores dos nomes oficiais da BETBY com texto simples:
 *   {$competitor1}/{$competitor2} (equipas), {total}/{hcp}/{+hcp}/{-hcp} (linhas do mercado),
 *   {from}/{to}/{!goalnr}… (especificadores). O que não tiver valor é removido, para nunca
 *   aparecer "{$competitor1}" ou "{total}" no ecrã.
 */
function fillBetbyText(template: string, values: Record<string, string>): string {
  return template
    .replace(/\{[^}]+\}/g, (token) => {
      const raw = token.slice(1, -1).trim();
      const key = raw.replace(/^[!%$]/, '').toLowerCase();
      if (key === 'competitor1') return values.$competitor1 ?? '';
      if (key === 'competitor2') return values.$competitor2 ?? '';
      if (raw.startsWith('+') || raw.startsWith('-')) {
        const n = Number(values[raw.slice(1).toLowerCase()]);
        if (!Number.isFinite(n)) return '';
        const signed = raw.startsWith('-') ? -n : n;
        return signed > 0 ? `+${signed}` : String(signed);
      }
      return values[key] ?? '';
    })
    .replace(/\s{2,}/g, ' ')
    .replace(/\(\s*\)/g, '')
    .replace(/\s*[-–]\s*$/, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}

/** Ordena linhas de totais/handicaps pelo valor numérico, nunca pela ordem de chegada do JSON. */
function variantLineValue(variant: string): number | null {
  const match = variant.match(/(?:^|[|;])(?:total|hcp|handicap|spread|line)=(-?\d+(?:\.\d+)?)/i);
  return match ? Number(match[1]) : null;
}

function compareVariants(a: string, b: string): number {
  const av = variantLineValue(a);
  const bv = variantLineValue(b);
  if (av !== null && bv !== null && av !== bv) return av - bv;
  if (av !== null && bv === null) return -1;
  if (av === null && bv !== null) return 1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v));
function statRows(stats: BoardEvent['statistics']) {
  return Object.entries(stats ?? {})
    .filter(([, v]) => v && typeof v === 'object' && Number.isFinite(num(v.home)) && Number.isFinite(num(v.away)))
    .map(([k, v]) => ({ key: k, name: STAT_NAMES[k] ?? k.replace(/_/g, ' '), home: num(v.home), away: num(v.away) }));
}

interface Cell {
  id: string;
  moveKey: string;
  label: string;
  price: string;
  blocked: boolean;
  suspended: boolean;
  selected: boolean;
  pct?: number;
  onClick: () => void;
}

/** Uma odd: nome à esquerda, preço à direita (ou só o preço, nas linhas com cabeçalho). */
function OddCell({ c, priceOnly }: { c: Cell; priceOnly?: boolean }) {
  return (
    <button
      type="button"
      disabled={c.blocked}
      title={c.suspended ? `${c.label} - Suspenso` : c.label}
      onClick={c.onClick}
      className={cn(
        'flex min-w-0 items-center gap-2 rounded-lg px-3 py-2.5 text-sm transition',
        priceOnly ? 'justify-center' : 'justify-between',
        c.selected ? 'bg-bet62-primary text-onbrand' : 'bg-bet62-odd hover:bg-bet62-odd-hover',
        c.blocked && 'cursor-not-allowed opacity-40',
      )}
    >
      {!priceOnly && (
        <span className={cn('min-w-0 truncate text-xs font-semibold', c.selected ? 'text-onbrand/85' : 'text-white/70')}>
          {c.label}
          {c.pct !== undefined && <span className="ml-1 font-normal opacity-60">{c.pct}%</span>}
        </span>
      )}
      <span className="flex shrink-0 items-center gap-1">
        <OddArrow moveKey={c.moveKey} />
        <b className={cn('font-mono', c.suspended && 'text-[10px] leading-tight', c.selected ? 'text-onbrand' : 'text-bet62-odd-price')}>
          {c.suspended ? 'Suspenso' : c.blocked ? '—' : c.price}
        </b>
      </span>
    </button>
  );
}

const colsClass = (n: number) => (n <= 1 ? 'grid-cols-1' : n === 2 ? 'grid-cols-2' : 'grid-cols-3');

/**
 * Um mercado como no outro projeto: sem linhas, as seleções lado a lado (até 3 por fila);
 * com linhas (total 2.5, handicap -1…), uma fila por linha: a linha à esquerda e as odds ao lado,
 * com os nomes das seleções (Mais / Menos, equipas) no cabeçalho.
 */
function MarketBlock({ title, rows, tip, badge }: { title: string; rows: { variant: string; label: string; cells: Cell[] }[]; tip?: string; badge?: React.ReactNode }) {
  const [showTip, setShowTip] = React.useState(false);
  const lined = rows.some((r) => r.label);
  const head = rows[0]?.cells.map((c) => c.label) ?? [];
  const sameHead = lined && rows.every((r) => r.cells.length === head.length && r.cells.every((c, i) => c.label === head[i])) && head.length <= 3;
  return (
    <div className="rounded-xl border border-bet62-border bg-bet62-surface/50 p-3">
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-white/60">{badge}{title}</p>
        {tip && (
          <button
            type="button"
            onClick={() => setShowTip((v) => !v)}
            aria-label={`Como funciona: ${title}`}
            aria-expanded={showTip}
            className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[11px] font-black', showTip ? 'border-bet62-primary text-bet62-primary' : 'border-bet62-border text-white/55')}
          >
            i
          </button>
        )}
      </div>
      {tip && showTip && <p className="mb-2.5 rounded-lg bg-white/5 p-2 text-xs text-white/70">{tip}</p>}
      {sameHead ? (
        <div className="space-y-1.5">
          <div className="grid grid-cols-[5.5rem_1fr] gap-2 md:grid-cols-[7rem_1fr]">
            <span />
            <div className={cn('grid gap-1.5 text-center text-[11px] font-semibold text-white/45', colsClass(head.length))}>
              {head.map((h) => (
                <span key={h} className="truncate">{h}</span>
              ))}
            </div>
          </div>
          {rows.map((r) => (
            <div key={r.variant} className="grid grid-cols-[5.5rem_1fr] items-center gap-2 md:grid-cols-[7rem_1fr]">
              <span className="truncate text-xs font-bold text-white/55">{r.label.replace(/^Linha /, '')}</span>
              <div className={cn('grid gap-1.5', colsClass(r.cells.length))}>
                {r.cells.map((c) => (
                  <OddCell key={c.id} c={c} priceOnly />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.variant} className="space-y-1.5">
              {r.label && <p className="text-[11px] font-semibold text-white/45">{r.label}</p>}
              <div className={cn('grid gap-1.5', colsClass(r.cells.length))}>
                {r.cells.map((c) => (
                  <OddCell key={c.id} c={c} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Extrai mercados mesmo quando a BETBY envolve o evento em response/result/payload/data. */
function extractMarkets(payload: unknown, eventId: string): BetbyMarkets | null {
  const seen = new Set<object>();
  const preferred = ['markets', eventId, 'events', 'event', 'response', 'result', 'payload', 'data', 'body'];
  const visit = (value: unknown, depth = 0): BetbyMarkets | null => {
    if (!value || typeof value !== 'object' || depth > 8 || seen.has(value as object)) return null;
    seen.add(value as object);
    if (Array.isArray(value)) {
      for (const item of value) { const found = visit(item, depth + 1); if (found) return found; }
      return null;
    }
    const obj = value as Record<string, unknown>;
    if (obj.markets && typeof obj.markets === 'object' && !Array.isArray(obj.markets)) {
      return obj.markets as BetbyMarkets;
    }
    for (const key of preferred) {
      if (key === 'markets') continue;
      if (key in obj) { const found = visit(obj[key], depth + 1); if (found) return found; }
    }
    for (const [key, child] of Object.entries(obj)) {
      if (preferred.includes(key) || key === 'markets') continue;
      const found = visit(child, depth + 1);
      if (found) return found;
    }
    return null;
  };
  return visit(payload);
}

/** Une mercados por id, variante e seleção; não descarta variantes já recebidas no feed live. */
function mergeMarkets(base: BetbyMarkets, extra: BetbyMarkets | null): BetbyMarkets {
  if (!extra) return base;
  const merged: BetbyMarkets = {};
  for (const [marketId, variants] of Object.entries(base)) {
    merged[marketId] = {};
    for (const [variant, outcomes] of Object.entries(variants ?? {})) merged[marketId][variant] = { ...outcomes };
  }
  for (const [marketId, variants] of Object.entries(extra)) {
    const current = merged[marketId] ?? (merged[marketId] = {});
    for (const [variant, outcomes] of Object.entries(variants ?? {})) {
      current[variant] = { ...(current[variant] ?? {}), ...(outcomes ?? {}) };
    }
  }
  return merged;
}

/** Os mercados completos do jogo, quando o admin indicou o endereço da BETBY que os traz. */
// Endereços possíveis da BETBY com todos os mercados de um jogo. Sem endereço fixado no admin, a
// página testa-os uma vez (no navegador, a BETBY bloqueia servidores) e guarda o que trouxer mais
// mercados do que a lista; nenhum serve → volta a tentar daqui a 6 h.
const EVENT_CANDIDATES = [
  // Rota de detalhe observada na API BETBY: feed/brand/{brand}/event/{locale}/{id}.
  '{base}/api/v4/{feed}/brand/{brand}/event/{locale}/{id}',
  '{base}/api/v4/{feed}/brand/{brand}/{locale}/event/{id}',
  '{base}/api/v4/{feed}/brand/{brand}/{locale}/events/{id}',
  '{base}/api/v4/{feed}/brand/{brand}/{locale}/match/{id}',
  '{base}/api/v4/event/brand/{brand}/{locale}/{id}',
  '{base}/api/v3/{feed}/brand/{brand}/{locale}/event/{id}',
  '{base}/api/v2/{feed}/brand/{brand}/{locale}/event/{id}',
  '{base}/api/v1/events/brand/{brand}/event/{id}/{locale}',
];
const DISCOVERY_KEY = 'bet62-event-endpoint-v3';

function useEventEndpoint(id: string, feed: 'live' | 'prematch', configured: string | null | undefined, ready: boolean, baseCount: number) {
  const [tpl, setTpl] = React.useState<string | null>(null);
  // O número de mercados do feed muda a cada atualização; a procura só o lê, não recomeça por ele.
  const baseRef = React.useRef(baseCount);
  baseRef.current = baseCount;
  React.useEffect(() => {
    if (configured) {
      setTpl(configured);
      return;
    }
    setTpl(null);
    if (!ready) return;
    const discoveryKey = `${DISCOVERY_KEY}:${feed}:${id}`;
    let saved: { tpl: string | null; at: number } | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(discoveryKey) || 'null');
    } catch {}
    // Sucesso vale 24 h; falha vale 3 h (evita repetir ~8 pedidos falhados a cada visita).
    if (saved && Date.now() - saved.at < (saved.tpl ? 24 : 3) * 3600_000) {
      if (saved.tpl) setTpl(saved.tpl);
      return;
    }
    const remember = (value: string | null) => {
      try {
        localStorage.setItem(discoveryKey, JSON.stringify({ tpl: value, at: Date.now() }));
      } catch {}
    };
    let stop = false;
    void (async () => {
      for (const c of EVENT_CANDIDATES) {
        if (stop) return;
        try {
          const r = await fetch(fillTemplate(c, id, feed), { cache: 'no-store' });
          if (!r.ok) continue;
          const found = extractMarkets(await r.json(), id);
          if (found && Object.keys(found).length > baseRef.current) {
            remember(c);
            if (!stop) setTpl(c);
            return;
          }
        } catch {
          // bloqueado, 404 ou não JSON: o seguinte
        }
      }
      if (!stop) remember(null);
    })();
    return () => {
      stop = true;
    };
  }, [id, feed, configured, ready]);
  return tpl;
}

function useFullMarkets(id: string, feed: 'live' | 'prematch', tpl: string | null | undefined) {
  const [markets, setMarkets] = React.useState<BetbyMarkets | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!tpl) { setMarkets(null); setError(null); return; }
    let stop = false;
    const load = async () => {
      try {
        const r = await fetch(fillTemplate(tpl, id, feed), { cache: 'no-store' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        const found = extractMarkets(j, id);
        if (!found || !Object.keys(found).length) throw new Error('Resposta sem mercados reconhecidos (verifique o formato do endpoint BETBY).');
        if (!stop) { setMarkets(found); setError(null); }
      } catch (e) {
        if (!stop) setError(e instanceof Error ? e.message : String(e));
      }
    };
    void load();
    const t = window.setInterval(load, feed === 'live' ? 15_000 : 60_000);
    return () => { stop = true; window.clearInterval(t); };
  }, [id, feed, tpl]);
  return { markets, error };
}

/** Estatísticas da BETBY (endereço indicado no admin): qualquer par casa/fora vira uma barra. */
function useBetbyStats(id: string, feed: 'live' | 'prematch', tpl: string | null | undefined, on: boolean) {
  const [data, setData] = React.useState<unknown>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!tpl) { setData(null); setError(null); return; }
    if (!on) return;
    setData(null);
    setError(null);
    let stop = false;
    const load = () =>
      fetch(fillTemplate(tpl, id, feed), { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((j) => !stop && (setData(j), setError(null)))
        .catch((e) => !stop && setError(e instanceof Error ? e.message : String(e)));
    void load();
    const t = window.setInterval(load, feed === 'live' ? 20_000 : 5 * 60_000);
    return () => {
      stop = true;
      window.clearInterval(t);
    };
  }, [id, feed, tpl, on]);
  return { data, error };
}

// ---- Estatísticas pré-jogo (GOAL API): H2H, classificação, forma, casa/fora ----
interface GoalFormGame { date: string | null; opponent: string; home: boolean; score: string; result: 'W' | 'D' | 'L' }
interface GoalForm { games: GoalFormGame[]; won: number; drawn: number; lost: number }
interface GoalVenue { source: 'season' | 'recent'; played: number; won: number; drawn: number; lost: number; goalsFor: number | null; goalsAgainst: number | null; games: GoalFormGame[] }
interface GoalH2H { total: number; homeWins: number; draws: number; awayWins: number; homeGoals: number; awayGoals: number; avgGoals?: number; recent: Array<{ date: string | null; home: string; away: string; homeScore: number; awayScore: number }> }
interface GoalStandRow { position: number | null; team: string; played: number | null; won: number | null; drawn: number | null; lost: number | null; goalsFor: number | null; goalsAgainst: number | null; points: number | null; side: 'home' | 'away' | null }
interface GoalStandings { name: string | null; rows: GoalStandRow[] }
interface Insights { h2h: GoalH2H | null; standings: GoalStandings | null; form: { home: GoalForm | null; away: GoalForm | null } | null; venue: { home: GoalVenue | null; away: GoalVenue | null } | null }

function useInsights(id: string, home: string, away: string, startMs: number | null | undefined, covered: boolean, on: boolean) {
  const [data, setData] = React.useState<Insights | null>(null);
  const [loading, setLoading] = React.useState(false);
  const start = startMs ? new Date(startMs).toISOString() : '';
  React.useEffect(() => {
    if (!on || !covered || !id || !home || !away || !start) return;
    let stop = false;
    setLoading(true);
    const qs = new URLSearchParams({ id, home, away, start, covered: '1' });
    fetch(`/api/stats/insights?${qs}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: Insights) => !stop && setData(j))
      .catch(() => !stop && setData(null))
      .finally(() => !stop && setLoading(false));
    return () => { stop = true; };
  }, [id, home, away, start, covered, on]);
  const has = !!(data && (data.h2h || data.standings?.rows.length || data.form?.home || data.form?.away || data.venue?.home || data.venue?.away));
  return { data, loading, has };
}

function pairsOf(v: unknown, prefix = '', out: { key: string; home: number; away: number }[] = [], depth = 0) {
  if (!v || typeof v !== 'object' || depth > 8) return out;
  const o = v as Record<string, unknown>;
  const h = o.home ?? o.home_value ?? o.homeValue ?? o.team1 ?? o['1'];
  const a = o.away ?? o.away_value ?? o.awayValue ?? o.team2 ?? o['2'];
  if (h !== undefined && a !== undefined && Number.isFinite(Number(String(h).replace('%', '').replace(',', '.'))) && Number.isFinite(Number(String(a).replace('%', '').replace(',', '.')))) {
    out.push({ key: String(o.name ?? o.title ?? o.type ?? prefix), home: Number(String(h).replace('%', '').replace(',', '.')), away: Number(String(a).replace('%', '').replace(',', '.')) });
    return out;
  }
  if (o.home && o.away && typeof o.home === 'object' && typeof o.away === 'object') {
    const home = o.home as Record<string, unknown>;
    const away = o.away as Record<string, unknown>;
    for (const metric of new Set([...Object.keys(home), ...Object.keys(away)])) {
      const hv = Number(String(home[metric]).replace('%', '').replace(',', '.'));
      const av = Number(String(away[metric]).replace('%', '').replace(',', '.'));
      if (Number.isFinite(hv) && Number.isFinite(av)) out.push({ key: metric, home: hv, away: av });
    }
    return out;
  }
  for (const [k, x] of Object.entries(o)) pairsOf(x, k, out, depth + 1);
  return out;
}

const STAT_LABEL: Record<string, string> = {
  ...STAT_NAMES,
  possession: 'Posse de bola', ball_possession: 'Posse de bola', xg: 'Golos esperados (xG)', expected_goals: 'Golos esperados (xG)',
  aces: 'Aces', double_faults: 'Duplas faltas', first_serve: 'Primeiro serviço', break_points: 'Pontos de break',
  rebounds: 'Ressaltos', assists: 'Assistências', turnovers: 'Perdas de bola', steals: 'Roubos de bola', blocks: 'Desarmes / blocos', three_pointers: 'Triplos',
  shots: 'Remates', shots_total: 'Remates', shots_on_target: 'Remates à baliza', shots_off_target: 'Remates fora',
  attacks: 'Ataques', dangerous_attacks: 'Ataques perigosos', fouls: 'Faltas', offsides: 'Foras de jogo', free_kicks: 'Livres',
  goal_kicks: 'Pontapés de baliza', throw_ins: 'Lançamentos', saves: 'Defesas', penalties: 'Penáltis', substitutions: 'Substituições',
};
const statLabel = (k: string) => STAT_LABEL[k.toLowerCase()] ?? k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function StatBars({ rows }: { rows: { key: string; home: number; away: number }[] }) {
  return (
    <div className="space-y-3">
      {rows.map((s) => {
        const total = s.home + s.away;
        return (
          <div key={s.key} className="space-y-1">
            <div className="flex items-center justify-between text-sm">
              <b className="font-mono">{s.home}</b>
              <span className="text-xs text-white/60">{statLabel(s.key)}</span>
              <b className="font-mono">{s.away}</b>
            </div>
            <div className="flex h-1.5 gap-1">
              <span className="flex flex-1 justify-end overflow-hidden rounded-full bg-white/10">
                <span className="rounded-full bg-bet62-primary" style={{ width: `${total ? (s.home / total) * 100 : 0}%` }} />
              </span>
              <span className="flex flex-1 overflow-hidden rounded-full bg-white/10">
                <span className="rounded-full bg-white/60" style={{ width: `${total ? (s.away / total) * 100 : 0}%` }} />
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const insCard = 'rounded-2xl border border-bet62-border bg-bet62-surface/50 p-4';
const insHead = 'mb-3 text-sm font-extrabold uppercase tracking-wide text-white/60';
const RES_CLS: Record<'W' | 'D' | 'L', string> = { W: 'bg-emerald-500 text-black', D: 'bg-white/25 text-white', L: 'bg-bet62-primary text-onbrand' };
const RES_LBL: Record<'W' | 'D' | 'L', string> = { W: 'V', D: 'E', L: 'D' };
const shortDate = (d: string | null) => (d ? new Date(d).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '');
const pctOf = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

function GameRow({ g }: { g: GoalFormGame }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded text-[10px] font-black', RES_CLS[g.result])}>{RES_LBL[g.result]}</span>
      <span className="flex-1 truncate text-white/70">{g.home ? 'vs' : 'em'} {g.opponent} <b className="font-mono">{g.score}</b></span>
      <span className="text-white/40">{shortDate(g.date)}</span>
    </div>
  );
}

/** Painel de estatísticas pré-jogo da GOAL API: H2H, casa/fora, forma e classificação. */
function InsightsPanel({ ins, homeName, awayName }: { ins: Insights; homeName: string; awayName: string }) {
  const h = ins.h2h;
  const totalH2H = h ? h.homeWins + h.draws + h.awayWins : 0;
  const venueSide = (v: GoalVenue | null, name: string, where: string) => (
    <div className="space-y-1.5">
      <h4 className="text-xs font-bold">{name} <span className="font-normal text-white/45">{where}</span></h4>
      {v ? (
        <>
          <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10">
            <span className="bg-emerald-500" style={{ width: `${pctOf(v.won, v.played)}%` }} />
            <span className="bg-white/40" style={{ width: `${pctOf(v.drawn, v.played)}%` }} />
            <span className="bg-bet62-primary" style={{ width: `${pctOf(v.lost, v.played)}%` }} />
          </div>
          <p className="text-[11px] text-white/50">{v.source === 'season' ? 'Época' : `Últimos ${v.played}`}: {pctOf(v.won, v.played)}% vitórias{v.goalsFor !== null ? ` · golos ${v.goalsFor}-${v.goalsAgainst}` : ''}</p>
          <div className="space-y-1">{v.games.map((g, i) => <GameRow key={i} g={g} />)}</div>
        </>
      ) : <p className="text-xs text-white/40">Sem dados.</p>}
    </div>
  );
  const formBlock = (f: GoalForm | null, name: string) => (f ? (
    <div className={insCard}>
      <h3 className={insHead}>Forma · {name}</h3>
      <p className="mb-2 text-xs text-white/55"><b className="text-emerald-500">{f.won}V</b> · <b className="text-white/70">{f.drawn}E</b> · <b className="text-bet62-primary">{f.lost}D</b> <span className="text-white/40">(últimos {f.games.length})</span></p>
      <div className="space-y-1">{f.games.map((g, i) => <GameRow key={i} g={g} />)}</div>
    </div>
  ) : null);
  return (
    <div className="space-y-3">
      {h && (
        <div className={insCard}>
          <h3 className={insHead}>Confrontos diretos</h3>
          <div className="grid grid-cols-3 text-center">
            <div><div className="text-xl font-black text-emerald-500">{h.homeWins}</div><div className="truncate text-[11px] text-white/55">{homeName}</div></div>
            <div><div className="text-xl font-black text-white/70">{h.draws}</div><div className="text-[11px] text-white/55">Empates</div></div>
            <div><div className="text-xl font-black text-bet62-primary">{h.awayWins}</div><div className="truncate text-[11px] text-white/55">{awayName}</div></div>
          </div>
          <div className="my-2 flex h-1.5 overflow-hidden rounded-full bg-white/10">
            <span className="bg-emerald-500" style={{ width: `${pctOf(h.homeWins, totalH2H)}%` }} />
            <span className="bg-white/40" style={{ width: `${pctOf(h.draws, totalH2H)}%` }} />
            <span className="bg-bet62-primary" style={{ width: `${pctOf(h.awayWins, totalH2H)}%` }} />
          </div>
          <p className="mb-2 text-center text-[11px] text-white/45">Golos: {h.homeGoals}-{h.awayGoals} · média {h.avgGoals} por jogo</p>
          <div className="space-y-1">
            {h.recent.map((r, i) => (
              <div key={i} className="flex items-center justify-between gap-2 text-xs">
                <span className="text-white/40">{shortDate(r.date)}</span>
                <span className="flex-1 truncate text-center text-white/70">{r.home} <b className="font-mono">{r.homeScore}-{r.awayScore}</b> {r.away}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {ins.venue && (ins.venue.home || ins.venue.away) && (
        <div className={insCard}>
          <h3 className={insHead}>Em casa e fora</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {venueSide(ins.venue.home, homeName, 'em casa')}
            {venueSide(ins.venue.away, awayName, 'fora')}
          </div>
        </div>
      )}
      {formBlock(ins.form?.home ?? null, homeName)}
      {formBlock(ins.form?.away ?? null, awayName)}
      {ins.standings && ins.standings.rows.length > 0 && (
        <div className={insCard}>
          <h3 className={insHead}>{ins.standings.name || 'Classificação'}</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-white/45">
                <tr className="text-left">
                  <th className="py-1 pr-2 font-semibold">#</th>
                  <th className="py-1 pr-2 font-semibold">Equipa</th>
                  <th className="py-1 px-1 text-center font-semibold">J</th>
                  <th className="py-1 px-1 text-center font-semibold">V</th>
                  <th className="py-1 px-1 text-center font-semibold">E</th>
                  <th className="py-1 px-1 text-center font-semibold">D</th>
                  <th className="py-1 px-1 text-center font-semibold">GM:GS</th>
                  <th className="py-1 pl-1 text-center font-bold">Pts</th>
                </tr>
              </thead>
              <tbody>
                {ins.standings.rows.map((r) => (
                  <tr key={`${r.position}-${r.team}`} className={cn('border-t border-bet62-border/50', r.side && 'bg-bet62-primary/10')}>
                    <td className="py-1.5 pr-2 font-mono text-white/60">{r.position}</td>
                    <td className={cn('py-1.5 pr-2 font-semibold', r.side && 'text-bet62-primary')}>{r.team}</td>
                    <td className="py-1.5 px-1 text-center font-mono">{r.played}</td>
                    <td className="py-1.5 px-1 text-center font-mono text-emerald-500">{r.won}</td>
                    <td className="py-1.5 px-1 text-center font-mono text-white/60">{r.drawn}</td>
                    <td className="py-1.5 px-1 text-center font-mono text-bet62-primary">{r.lost}</td>
                    <td className="py-1.5 px-1 text-center font-mono text-white/55">{r.goalsFor}:{r.goalsAgainst}</td>
                    <td className="py-1.5 pl-1 text-center font-mono font-black">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

type View = 'mercados' | 'tracker' | 'live' | 'estatisticas';

function Inner({ id }: { id: string }) {
  const { events, loading, widgets, broadcasts, mode } = useBoard();
  const e = events.find((x) => x.id === id);
  // Id BETBY (minicampo, estatísticas, descrições): o do jogo, ou o do jogo BETBY ligado a um do WinHouse.
  const bbId = e ? betbyIdOf(e) : isWhId(id) ? null : id;
  const isWh = e?.source === 'winhouse';
  // Mercados extra da BETBY num jogo WinHouse só no modo "ambos".
  const bbMarkets = !isWh || mode === 'both';
  const picks = useSlip((s) => s.picks);
  const toggle = useSlip((s) => s.toggle);
  const cfg = useSiteConfig();
  const tips = useMarketTooltips();
  const { setTracker } = useSportsTracker();
  const live = e?.status === 'live';
  const feed = live ? 'live' : 'prematch';
  const [descriptions, setDescriptions] = React.useState<BetbyDescriptions>({});
  const [distribution, setDistribution] = React.useState<BetbyDistribution>({});
  const [catalog, setCatalog] = React.useState<BetbyMarketCatalog>({});
  const [cat, setCat] = React.useState('todos');
  const [view, setView] = React.useState<View>('mercados');
  // PC largo (com a coluna do boletim): o minicampo vai para o topo dessa coluna.
  const [desktopTracker, setDesktopTracker] = React.useState(false);
  const whEvent = useWinHouseEvent(isWh ? id : null, live);
  const endpoint = useEventEndpoint(bbId ?? '', feed, bbId ? cfg?.eventEndpoint : null, cfg !== null && !!e && !!bbId && bbMarkets, e ? Object.keys(e.markets).length : 0);
  const fullMarketState = useFullMarkets(bbId ?? '', feed, bbId && bbMarkets ? endpoint : null);
  const fullMarkets = fullMarketState.markets;
  const betbyStats = useBetbyStats(bbId ?? '', feed, bbId ? cfg?.statsEndpoint : null, view === 'estatisticas');
  // Estatísticas pré-jogo (GOAL API): só futebol de liga coberta, fora do ao vivo e com o separador aberto.
  const insCovered = !!e && e.sport === 'futebol' && leagueApiId(e.sport, e.league, e.country) !== null;
  const insights = useInsights(id, e?.home ?? '', e?.away ?? '', e?.startTime, insCovered, !live && view === 'estatisticas');
  const sideWidgets = bbId ? widgets.get(bbId) : undefined;
  const tracker = live && e ? trackerFor(e.raw, e.betbySport, cfg?.trackerField, sideWidgets, true) : null;
  React.useEffect(() => {
    const media = window.matchMedia('(min-width: 1280px)');
    const update = () => setDesktopTracker(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  React.useEffect(() => {
    const active = view === 'tracker' && !!live && desktopTracker;
    setTracker(active ? tracker : null, active);
    return () => setTracker(null, false);
  }, [desktopTracker, live, setTracker, tracker, view]);
  const mobileTracker = view === 'tracker' && !!live && !desktopTracker && !!tracker;
  // Jogo ao vivo: o minicampo abre logo (cabeçalho do jogo → minicampo → Tracker/Live → mercados).
  const autoTracker = React.useRef(false);
  React.useEffect(() => {
    if (live && !autoTracker.current) {
      autoTracker.current = true;
      setView((v) => (v === 'mercados' ? 'tracker' : v));
    }
  }, [live]);
  React.useEffect(() => {
    if (!bbId) {
      setDescriptions({});
      setDistribution({});
      return;
    }
    fetchDescriptions(bbId).then(setDescriptions).catch(() => setDescriptions({}));
    fetchBetDistribution(bbId).then(setDistribution).catch(() => setDistribution({}));
  }, [bbId]);
  // Catálogo oficial de mercados da marca (nomes em português). É o mesmo para todos os jogos.
  React.useEffect(() => {
    fetchMarketCatalog().then(setCatalog).catch(() => setCatalog({}));
  }, []);

  if (!e) return <EmptyPanel>{loading ? 'A carregar…' : 'Jogo não encontrado (pode já ter terminado).'}</EmptyPanel>;

  // A BETBY identifica mercados e seleções por IDs numéricos. As descrições oficiais
  // são a fonte principal; normalizamos as chaves porque algumas respostas podem usar números.
  const marketDescription = (marketId: string) => {
    const all = descriptions.markets ?? {};
    if (all[marketId]) return all[marketId];
    const normalized = String(Number(marketId));
    if (!/^\d+$/.test(normalized)) return undefined;
    const key = Object.keys(all).find((candidate) => /^\d+$/.test(candidate) && String(Number(candidate)) === normalized);
    return key ? all[key] : undefined;
  };
  // Entrada do catálogo oficial da marca para um mercado (nomes de mercado e de seleção).
  const marketEntry = (marketId: string): BetbyMarketCatalogEntry | undefined => {
    if (catalog[marketId]) return catalog[marketId];
    const normalized = String(Number(marketId));
    if (!/^\d+$/.test(normalized)) return undefined;
    const key = Object.keys(catalog).find((candidate) => /^\d+$/.test(candidate) && String(Number(candidate)) === normalized);
    return key ? catalog[key] : undefined;
  };
  const variantDescription = (marketId: string, variantId: string) => {
    const variants = marketDescription(marketId)?.variants;
    if (!variants) return undefined;
    if (variants[variantId]) return variants[variantId][0];
    const normalized = (value: string) => value.trim().replace(/^variant=/i, '').toLowerCase();
    const match = Object.entries(variants).find(([key]) => normalized(key) === normalized(variantId));
    if (match?.[1]?.length) return match[1][0];
    // Só usamos a única descrição disponível quando não há ambiguidade.
    const entries = Object.values(variants).flat();
    return entries.length === 1 ? entries[0] : undefined;
  };
  // Valores para preencher os marcadores dos nomes oficiais ({$competitor1}, {total}…).
  const tmplValues = (variant: string) => ({
    ...specifiersOf(variant),
    $competitor1: e.home,
    $competitor2: e.away,
  });
  // Seleções do catálogo para o mercado/variante (a variante da BETBY pode vir com "variant=").
  const catalogOutcomes = (marketId: string, variant: string) => {
    const variants = marketEntry(marketId)?.variants;
    if (!variants) return undefined;
    return (variants[variant] ?? Object.values(variants)[0])?.[0]?.outcomes;
  };
  const whNames = whEvent?.names ?? e.marketNames ?? {};
  const whOutcomes = whEvent?.outcomes ?? e.outcomeNames ?? {};
  const marketName = (m: string, variant = '') => {
    if (whNames[m]) return whNames[m];
    const curated = MARKET_NAMES[m];
    if (curated) return curated;
    const template = marketEntry(m)?.name?.trim();
    const fromCatalog = template ? fillBetbyText(template, tmplValues(variant)) : '';
    return fromCatalog || marketDescription(m)?.name?.trim() || `Mercado ${m}`;
  };
  const outcomeName = (m: string, variant: string, o: string) => {
    const wh = whOutcomes[`${m}|${variant}|${o}`];
    if (wh) return wh;
    const described = variantDescription(m, variant)?.outcomes.find((x) => String(x.id) === String(o))?.name;
    if (described?.trim()) return described.trim();
    const known = OUTCOME_NAMES[o];
    if (known) return known;
    if (o === '1' || o === '4' || o === '1711' || o === '1714') return e.home;
    if (o === '3' || o === '5' || o === '1713' || o === '1715') return e.away;
    const catalogName = catalogOutcomes(m, variant)?.find((x) => String(x.id) === String(o))?.name;
    if (catalogName?.trim()) {
      const filled = fillBetbyText(catalogName, tmplValues(variant));
      if (filled) return filled;
    }
    return `Seleção ${o}`;
  };
  const marketCategory = (m: string) => catOf(m, marketName(m), marketEntry(m)?.market_type);
  const share = (m: string, o: string) =>
    distribution.markets?.find((x) => String(x.market_id) === m)?.outcomes.find((x) => String(x.outcome_id) === o)?.percentage;
  // A rota de detalhe pode ainda trazer linhas já decididas: o mesmo filtro do quadro.
  // Jogo WinHouse: todos os mercados do WinHouse (página do jogo) e, no modo "ambos", os da BETBY
  // que o WinHouse não tem. Jogo BETBY: o feed + os mercados completos, como antes.
  const source: Record<string, 'wh' | 'bb'> = {};
  let merged: BetbyMarkets;
  if (isWh) {
    const whMarkets: BetbyMarkets = whEvent?.markets ?? Object.fromEntries(Object.entries(e.markets).filter(([m]) => e.marketSource?.[m] !== 'bb'));
    merged = { ...whMarkets };
    for (const m of Object.keys(merged)) source[m] = 'wh';
    if (bbMarkets) {
      const extra = mergeMarkets(Object.fromEntries(Object.entries(e.markets).filter(([m]) => e.marketSource?.[m] === 'bb')), fullMarkets);
      for (const [m, v] of Object.entries(extra)) {
        if (merged[m]) continue;
        merged[m] = v;
        source[m] = 'bb';
      }
    }
  } else {
    merged = mergeMarkets(e.markets, fullMarkets);
    // Golo sem odds novas: também os mercados completos ficam suspensos (não sobrepõem o bloqueio).
    if (live && e.raw) merged = suspendIfStale(merged, e.raw);
  }
  const liveScore = isWh && e.score ? ({ home_score: Number(e.score.home), away_score: Number(e.score.away) } as NonNullable<typeof e.raw>['score']) : e.raw?.score;
  const allMarkets: BetbyMarkets = live && e.sport === 'futebol' ? closeDecidedMarkets(merged, liveScore) : merged;
  const ev = { ...e, markets: allMarkets, marketSource: isWh ? source : e.marketSource };
  const markets = Object.entries(allMarkets).sort((a, b) => marketRank(a[0]) - marketRank(b[0]));
  const stats = statRows(e.statistics);
  const counts = new Map<string, number>();
  for (const [m] of markets) counts.set(marketCategory(m), (counts.get(marketCategory(m)) ?? 0) + 1);
  const activeCat = cat !== 'todos' && counts.has(cat) ? cat : 'todos';
  const shown = activeCat === 'todos' ? markets : markets.filter(([m]) => marketCategory(m) === activeCat);
  const broadcast = bbId ? broadcasts.get(bbId)?.find((b) => b.url)?.url : undefined;
  // Estatísticas: só o widget do side feed que traz um endereço próprio de estatísticas
  // (Oddin/Betgenius). A página genérica ui.invisiblesport.com/stats.html costuma devolver uma
  // página em branco para jogos sem fornecedor de estatísticas associado (ex.: pré-jogo), por isso
  // deixa de ser usada como alternativa — nesses casos mostra-se a mensagem informativa em baixo.
  const statsFrame = sideWidgets?.find((w) => w.url && /statistic/i.test(w.type))?.url ?? null;
  const league = leagueApiId(e.sport, e.league, e.country);
  const extraStats = pairsOf(betbyStats.data);
  const distRows = (distribution.markets ?? [])
    .filter((m) => String(m.market_id) in allMarkets)
    .slice(0, 4);

  // Ao vivo: Tracker e Live. Pré-jogo: Estatísticas (não há tracker nem transmissão).
  const views: [View, string, React.ReactNode][] = live
    ? [['tracker', 'Tracker', <Activity key="t" size={15} />], ['live', 'Live', <MonitorPlay key="l" size={15} />]]
    : [['estatisticas', 'Estatísticas', <BarChart3 key="s" size={15} />]];

  return (
    <>
      {/* Telemóvel/tablet: menu superior → minicampo → Tracker/Live → mercados. O minicampo fica logo
          abaixo do menu, de uma borda à outra do ecrã, e sobe com a página ao rolar (não tapa os mercados)
          (o placar do jogo sai: o próprio minicampo mostra o resultado e o tempo).
          PC largo: fica no topo da coluna do boletim (BetSlip), entre o menu superior e o boletim. */}
      {view === 'tracker' && live && !desktopTracker && (
        <div className="-mx-3 -mt-5 border-b border-bet62-border bg-bet62-bg sm:-mx-4 lg:mx-0 lg:mt-0 lg:overflow-hidden lg:rounded-2xl lg:border">
          {tracker ? (
            <TrackerFrame
              src={tracker}
              title="Tracker do jogo"
              mode="mobile"
              widthPx={cfg?.trackerMobileWidthPx}
              heightPx={cfg?.trackerMobileHeightPx}
              scalePct={cfg?.trackerMobileScalePct}
            />
          ) : (
            <p className="p-4 text-center text-sm text-white/60">
              Minicampo não disponível: a BETBY não associou a este jogo um widget de tracking (Statscore/Oddin/Betgenius) no side feed.
            </p>
          )}
        </div>
      )}

      <Link href={live ? '/live' : '/desporto'} className="inline-flex items-center gap-2 text-sm text-white/60 hover:text-white">
        <ArrowLeft size={16} /> Voltar
      </Link>

      {/* Cabeçalho + mídia (minicampo/transmissão) juntos, para o minicampo aparecer colado ao placar. */}
      <div className="space-y-3">
        {!mobileTracker && (
        <section className="match-glow rounded-2xl border border-bet62-border p-3 md:p-4">
          <p className="flex items-center justify-center gap-2 text-center text-[11px] font-semibold uppercase tracking-widest text-white/50">
            <LeagueLogo sport={e.sport} league={e.league} country={e.country} />
            {countryLabel(e.country)} · {e.league}
            <SourceBadge source={e.source ?? 'betby'} linked={!!e.betbyId} />
          </p>
          <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 md:gap-3">
            <div className="flex flex-col items-center gap-1.5 text-center">
              <TeamLogo sport={e.sport} name={e.home} photoUrl={e.homePhoto} league={league} size={44} />
              <p className="text-xs font-black md:text-base">{e.home}</p>
            </div>
            <div className="text-center">
              {live ? (
                <>
                  <p className="font-mono text-2xl font-black md:text-3xl">{e.score ? `${e.score.home} - ${e.score.away}` : '0 - 0'}</p>
                  <p className="mt-0.5 text-xs font-semibold text-bet62-primary">● <LiveClockText e={e} /></p>
                </>
              ) : (
                <>
                  <p className="flex items-center justify-center gap-1.5 text-base font-black">
                    <Clock3 size={15} /> {e.startTime ? new Date(e.startTime).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }) : '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/55">{fmtWhen(e.startTime)}</p>
                </>
              )}
            </div>
            <div className="flex flex-col items-center gap-1.5 text-center">
              <TeamLogo sport={e.sport} name={e.away} photoUrl={e.awayPhoto} league={league} size={44} />
              <p className="text-xs font-black md:text-base">{e.away}</p>
            </div>
          </div>
        </section>
        )}

        {view === 'live' && (
          broadcast ? (
            <div className="overflow-hidden rounded-2xl border border-bet62-border bg-black/40">
              <iframe src={broadcast} title="Transmissão do jogo" className="block aspect-video w-full" allow="fullscreen; autoplay; encrypted-media" allowFullScreen />
            </div>
          ) : (
            <div className="grid aspect-video place-items-center rounded-2xl border border-bet62-border bg-black/40 p-6 text-center text-sm text-white/60">
              <div>
                <MonitorPlay size={32} className="mx-auto mb-2 text-white/40" />
                Transmissão ao vivo indisponível para este jogo.
              </div>
            </div>
          )
        )}
      </div>

      {/* Botões de view abaixo do minicampo. */}
      <div className="flex gap-2">
        {views.map(([k, label, icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setView(view === k ? 'mercados' : k)}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold sm:flex-none',
              view === k ? 'border-bet62-primary bg-bet62-primary text-onbrand' : 'border-bet62-border bg-bet62-surface/60 text-white/75 hover:text-white',
            )}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      {view === 'estatisticas' && (
        <section className="space-y-3">
          <button onClick={() => setView('mercados')} className="text-sm text-white/60 hover:text-white">
            ‹ Voltar aos mercados
          </button>
          {stats.length > 0 && (
            <div className="rounded-2xl border border-bet62-border bg-bet62-surface/50 p-4">
              <h3 className="mb-3 text-sm font-extrabold uppercase tracking-wide text-white/60">{live ? 'Ao vivo' : 'Jogo'}</h3>
              <StatBars rows={stats} />
              {e.periods && e.periods.length > 0 && <p className="mt-3 text-center text-xs text-white/45">Parciais: {e.periods.map((p) => `${p.home_score}-${p.away_score}`).join(' · ')}</p>}
            </div>
          )}
          {statsFrame && (
            <div className="overflow-hidden rounded-2xl border border-bet62-border bg-bet62-bg">
              <iframe src={statsFrame} title="Estatísticas do jogo" loading="lazy" className="block h-[420px] w-full md:h-[520px]" allow="fullscreen" />
            </div>
          )}
          {extraStats.length > 0 && (
            <div className="rounded-2xl border border-bet62-border bg-bet62-surface/50 p-4">
              <h3 className="mb-3 text-sm font-extrabold uppercase tracking-wide text-white/60">Estatísticas</h3>
              <StatBars rows={extraStats} />
            </div>
          )}
          {distRows.length > 0 && (
            <div className="rounded-2xl border border-bet62-border bg-bet62-surface/50 p-4">
              <h3 className="mb-3 text-sm font-extrabold uppercase tracking-wide text-white/60">Apostas dos jogadores</h3>
              <div className="space-y-3">
                {distRows.map((m) => (
                  <div key={m.market_id}>
                    <p className="mb-1 text-xs text-white/55">{marketName(String(m.market_id))}</p>
                    <div className="flex h-7 overflow-hidden rounded-lg text-[11px] font-bold">
                      {m.outcomes.map((o, i) => (
                        <span
                          key={o.outcome_id}
                          title={outcomeName(String(m.market_id), '', String(o.outcome_id))}
                          className={cn('flex items-center justify-center truncate px-1', i === 0 ? 'bg-bet62-primary text-onbrand' : i === 1 ? 'bg-white/20' : 'bg-white/10')}
                          style={{ width: `${Math.max(o.percentage, 8)}%` }}
                        >
                          {o.percentage}%
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* Estatísticas pré-jogo pela GOAL API (futebol): H2H, classificação, forma, casa/fora. */}
          {!live && insights.has && insights.data && <InsightsPanel ins={insights.data} homeName={e.home} awayName={e.away} />}
          {!live && insights.loading && !insights.has && (
            <p className="flex items-center gap-2 text-xs text-white/50"><Loader2 size={14} className="animate-spin" /> A carregar estatísticas…</p>
          )}
          {betbyStats.error && <EmptyPanel>Estatísticas da BETBY indisponíveis: {betbyStats.error}</EmptyPanel>}
          {!stats.length && !extraStats.length && !distRows.length && !statsFrame && !betbyStats.error && !insights.has && !(!live && insights.loading) && (
            <EmptyPanel>{live ? 'A BETBY não enviou estatísticas para este evento.' : insCovered ? 'Sem estatísticas pré-jogo disponíveis para este jogo de momento.' : 'Estatísticas pré-jogo (confrontos diretos, classificação e forma) só estão disponíveis para o futebol das ligas suportadas.'}</EmptyPanel>
          )}
        </section>
      )}

      {view !== 'estatisticas' && (
        <>
          <section id="match-markets" className="space-y-3 scroll-mt-20">
            <h2 className="text-lg font-black">
              Mercados <span className="text-sm font-normal text-white/40">{markets.length}</span>
            </h2>
            {cfg?.eventEndpoint && fullMarketState.error && (
              <p className="text-xs text-amber-300/80">Mercados adicionais BETBY: {fullMarketState.error}. Os mercados do feed principal continuam disponíveis.</p>
            )}
            {markets.length === 0 ? (
              <EmptyPanel>{live ? 'Mercados suspensos de momento.' : 'Sem odds disponíveis para este jogo.'}</EmptyPanel>
            ) : (
              <>
                <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
                  {CATS.filter(([k]) => k === 'todos' || counts.has(k)).map(([k, l]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setCat(k)}
                      className={cn(
                        'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold',
                        activeCat === k ? 'border-bet62-primary bg-bet62-primary text-onbrand' : 'border-bet62-border bg-bet62-surface/60 text-white/70 hover:text-white',
                      )}
                    >
                      {l}
                      <small className={activeCat === k ? 'text-onbrand/70' : 'text-white/40'}>{k === 'todos' ? markets.length : counts.get(k)}</small>
                    </button>
                  ))}
                </div>
                <div className="space-y-2.5">
                  {shown.map(([m, variants]) => (
                    <MarketBlock
                      key={m}
                      title={marketName(m)}
                      badge={<SourceBadge source={isWh ? source[m] : 'bb'} />}
                      tip={tips[`${e.betbySport ?? ''}-${m}`]}
                      rows={Object.entries(variants).map(([variant, outcomes]) => ({
                        variant,
                        label: variantLabel(variant),
                        cells: Object.entries(outcomes).map(([o, v]) => {
                          const label = outcomeName(m, variant, o);
                          const vl = variantLabel(variant);
                          const key = `${e.id}|${m}|${variant}|${o}`;
                          return {
                            id: o,
                            moveKey: key,
                            label,
                            price: v.k,
                            suspended: v.b === 1,
                            blocked: v.b === 1 || !(Number(v.k) > 1),
                            selected: picks.some((p) => p.key === key),
                            pct: share(m, o),
                            onClick: () => {
                              const pick = pickOf(ev, m, variant, o, vl ? `${marketName(m)} (${vl})` : marketName(m), label);
                              if (pick) toggle(pick);
                            },
                          };
                        }),
                      })).sort((a, b) => compareVariants(a.variant, b.variant))}
                    />
                  ))}
                </div>
              </>
            )}
          </section>

        </>
      )}
    </>
  );
}

export default function MatchPage({ params }: { params: { matchId: string } }) {
  return (
    <SportsShell>
      <Inner id={params.matchId} />
    </SportsShell>
  );
}
