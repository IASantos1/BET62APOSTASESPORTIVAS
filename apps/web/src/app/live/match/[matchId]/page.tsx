'use client';

// Detalhe do jogo: placar, estatísticas ao vivo (cartões, cantos…) e todos os mercados,
// cada odd clicável para o boletim. Todos os dados vêm da DATA.BET (pelo servidor).
import Link from 'next/link';
import * as React from 'react';
import { Activity, ArrowLeft, BarChart3, Clock3, MonitorPlay } from 'lucide-react';
import { SportsShell } from '../../../../components/sports/SportsShell';
import { useSportsTracker } from '../../../../components/sports/SportsTrackerContext';
import { EmptyPanel } from '../../../../components/sports/blocks';
import { LeagueLogo, TeamLogo, leagueApiId } from '../../../../components/sports/Logos';
import { OddArrow } from '../../../../components/sports/blocks';
import { fmtWhen } from '../../../../components/sports/links';
import { pickOf, suspendIfStale, useBoard, type BoardEvent, type BoardMarkets } from '../../../../lib/board';
import { useDatabetEvent } from '../../../../lib/databet';
import { SourceBadge } from '../../../../components/sports/SourceBadge';
import { countryLabel } from '../../../../lib/sports/catalog';
import { useSlip } from '../../../../stores/slip.store';
import { cn } from '../../../../lib/utils';
import { DataBetWidget } from '../../../../components/sports/DataBetWidget';
import { GeniusFrame, useWidgetInfo } from '../../../../components/sports/GeniusFrame';
import { useSiteConfig } from '../../../../lib/site-config';
import { closeDecidedMarkets } from '../../../../lib/lifecycle';
import { LiveClockText } from '../../../../lib/clock';

// Nomes curados dos mercados mais comuns (ids canónicos do site). Têm prioridade sobre o nome do
// provedor porque já estão em português e são mais descritivos ("Total de golos" vs "Total").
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
const catOf = (id: string, name: string) => CAT_BY_ID[id] ?? CAT_BY_NAME.find(([, re]) => re.test(name))?.[0] ?? 'especiais';

// Mercados principais primeiro, depois pelo id.
const ORDER = ['1', '186', '219', '340', '406', '10', '18', '29', '16', '11', '60', '68', '37', '35', '45'];
const marketRank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : 100 + Number(id) / 1e6);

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
        <span className={cn('min-w-0 truncate text-xs font-semibold', c.selected ? 'text-onbrand/85' : 'text-white/70')}>{c.label}</span>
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
function MarketBlock({ title, rows, badge }: { title: string; rows: { variant: string; label: string; cells: Cell[] }[]; badge?: React.ReactNode }) {
  const lined = rows.some((r) => r.label);
  const head = rows[0]?.cells.map((c) => c.label) ?? [];
  const sameHead = lined && rows.every((r) => r.cells.length === head.length && r.cells.every((c, i) => c.label === head[i])) && head.length <= 3;
  return (
    <div className="rounded-xl border border-bet62-border bg-bet62-surface/50 p-3">
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-white/60">{badge}{title}</p>
      </div>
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

type View = 'mercados' | 'tracker' | 'live' | 'estatisticas';

/** true quando a media query corresponde (só no navegador). */
function useMedia(query: string) {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setOn(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return on;
}

/** JWT do evento para os componentes oficiais de widgets da DATA.BET. */
function useWidgetToken(id: string, on: boolean) {
  const [token, setToken] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!on) {
      setToken(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch(`/api/databet/widget?id=${encodeURIComponent(id)}&what=token`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = (await response.json()) as { enabled?: boolean; token?: string | null };
        if (!cancelled) setToken(result.enabled && typeof result.token === 'string' ? result.token : null);
      } catch {
        if (!cancelled) setToken(null);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [id, on]);
  return token;
}

function Inner({ id }: { id: string }) {
  const { events, loading } = useBoard();
  const boardEvent = events.find((x) => x.id === id);
  const boardLive = boardEvent?.status === 'live';
  // O feed da lista só traz os mercados principais; a página lê o jogo completo ao servidor.
  const detail = useDatabetEvent(id, boardLive);
  const e = detail ?? boardEvent;
  // A rota também pode ser aberta diretamente, antes de o quadro carregar. Nesse caso, o
  // detalhe completo é a segunda fonte para reconhecer uma partida que já está ao vivo.
  const live = boardLive || detail?.status === 'live';
  const picks = useSlip((s) => s.picks);
  const toggle = useSlip((s) => s.toggle);
  // Pedidos também antes do jogo: as estatísticas e o confronto direto servem no pré-jogo.
  const widgetToken = useWidgetToken(id, Boolean(e));
  const widgetInfo = useWidgetInfo(id, Boolean(e));
  const [cat, setCat] = React.useState('todos');
  const [view, setView] = React.useState<View>('mercados');
  // Minicampo: Genius (futebol, ténis, basquetebol…) num iframe; nos eSports o minicampo próprio do
  // DATA.BET; sem nenhum dos dois, o placar do DATA.BET.
  const has = (t: string) => Boolean(widgetInfo?.types.includes(t));
  const geniusPitch = has('GENIUS') && Boolean(widgetInfo?.genius.includes('PITCH_TRACKER'));
  const geniusStats = has('GENIUS') && Boolean(widgetInfo?.genius.includes('TEAM_STATS'));
  const nativeStats = ['GAMES_STATISTICS', 'H2H_STATISTICS', 'TEAMS_STATISTICS'].filter(has);
  const config = useSiteConfig();
  // PC (coluna do boletim visível, xl): o minicampo fica ao lado do boletim e sai das abas da página.
  const desktop = useMedia('(min-width: 1280px)');
  const pitchHeight = desktop ? config?.pitchDesktopHeightPx : config?.pitchMobileHeightPx;
  const pitchCrop = React.useMemo(
    () => ({ scalePct: config?.pitchScalePct, visiblePct: config?.pitchVisiblePct, cropTopPct: config?.pitchCropTopPct }),
    [config?.pitchScalePct, config?.pitchVisiblePct, config?.pitchCropTopPct],
  );
  const trackerNode = React.useMemo<React.ReactNode>(() => {
    if (geniusPitch) return <GeniusFrame key={`g${id}`} id={id} kind="PITCH_TRACKER" heightPx={pitchHeight} crop={pitchCrop} />;
    if (!widgetToken) return null;
    if (widgetInfo?.types.includes('PITCH_TRACKER')) return <DataBetWidget key={`p${id}`} token={widgetToken} type="pitch_tracker" className="p-1" />;
    const board = ['SCOREBOARD', 'BASIC_SCOREBOARD'].filter((t) => widgetInfo?.types.includes(t)).map((t) => t.toLowerCase());
    return board.length ? <DataBetWidget key={`s${id}`} token={widgetToken} type={board.join(',')} className="p-1" /> : null;
  }, [geniusPitch, id, widgetToken, widgetInfo, pitchHeight, pitchCrop]);
  // Para não haver dois minicampos do mesmo jogo, no PC a aba Minicampo sai da página.
  const sideTracker = desktop && Boolean(trackerNode);
  const { setTracker } = useSportsTracker();
  React.useEffect(() => {
    setTracker(sideTracker ? trackerNode : null, sideTracker);
    return () => setTracker(null, false);
  }, [sideTracker, trackerNode, setTracker]);
  React.useEffect(() => {
    if (sideTracker) setView((v) => (v === 'tracker' ? 'mercados' : v));
  }, [sideTracker]);

  if (!e) return <EmptyPanel>{loading ? 'A carregar…' : 'Jogo não encontrado (pode já ter terminado).'}</EmptyPanel>;

  const marketName = (m: string) => e.marketNames?.[m] ?? MARKET_NAMES[m] ?? `Mercado ${m}`;
  const outcomeName = (m: string, variant: string, o: string) => {
    const known = e.outcomeNames?.[`${m}|${variant}|${o}`];
    if (known?.trim()) return known.trim();
    if (OUTCOME_NAMES[o]) return OUTCOME_NAMES[o];
    if (o === '1' || o === '4' || o === '1711' || o === '1714') return e.home;
    if (o === '3' || o === '5' || o === '1713' || o === '1715') return e.away;
    return `Seleção ${o}`;
  };

  // A rota de detalhe pode trazer linhas já decididas ou desatualizadas: os mesmos filtros do quadro.
  let merged: BoardMarkets = e.markets;
  if (live && e.raw) merged = suspendIfStale(merged, e.raw);
  const allMarkets: BoardMarkets = live && e.sport === 'futebol' ? closeDecidedMarkets(merged, e.raw?.score) : merged;
  const ev: BoardEvent = { ...e, markets: allMarkets };
  const markets = Object.entries(allMarkets).sort((a, b) => marketRank(a[0]) - marketRank(b[0]));
  const counts = new Map<string, number>();
  for (const [m] of markets) counts.set(catOf(m, marketName(m)), (counts.get(catOf(m, marketName(m))) ?? 0) + 1);
  const activeCat = cat !== 'todos' && counts.has(cat) ? cat : 'todos';
  const shown = activeCat === 'todos' ? markets : markets.filter(([m]) => catOf(m, marketName(m)) === activeCat);
  const league = leagueApiId(e.sport, e.league, e.country);

  const views = ([
    ['estatisticas', 'Estatísticas', <BarChart3 key="s" size={15} />],
    ['tracker', 'Minicampo', <Activity key="t" size={15} />],
    ['live', 'Transmissão', <MonitorPlay key="l" size={15} />],
  ] as [View, string, React.ReactNode][]).filter(
    // Transmissão só quando o DATA.BET tem vídeo para o jogo (qualquer desporto: futebol, basquetebol, ténis, eSports…).
    ([v]) => !(sideTracker && v === 'tracker') && !(v === 'live' && widgetInfo && !has('STREAM')),
  );

  return (
    <>
      <Link href={live ? '/live' : '/desporto'} className="inline-flex items-center gap-2 text-sm text-white/60 hover:text-white">
        <ArrowLeft size={16} /> Voltar
      </Link>

      {/* Cabeçalho + mídia (minicampo/transmissão) juntos, para o minicampo aparecer colado ao placar. */}
      <div className="space-y-3">
        <section className="match-glow rounded-2xl border border-bet62-border p-3 md:p-4">
          <p className="flex items-center justify-center gap-2 text-center text-[11px] font-semibold uppercase tracking-widest text-white/50">
            <LeagueLogo sport={e.sport} league={e.league} country={e.country} photoUrl={e.tournamentPhoto} />
            {countryLabel(e.country)} · {e.league}
            <SourceBadge />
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

        {view === 'tracker' && (
          trackerNode ? <div className="overflow-hidden rounded-2xl border border-bet62-border bg-bet62-surface/50">{trackerNode}</div>
          : <EmptyPanel>{widgetInfo ? 'O DATA.BET não tem minicampo para este jogo.' : 'A carregar o minicampo…'}</EmptyPanel>
        )}

        {view === 'live' && (
          widgetToken ? <DataBetWidget token={widgetToken} type="stream" className="overflow-hidden rounded-2xl border border-bet62-border bg-black/40 p-2" />
          : <div className="grid aspect-video place-items-center rounded-2xl border border-bet62-border bg-black/40 p-6 text-center text-sm text-white/60"><div><MonitorPlay size={32} className="mx-auto mb-2 text-white/40" />Transmissão indisponível. Confirma as credenciais e a disponibilidade para este jogo.</div></div>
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
          {/* Genius (estatísticas da partida) e as estatísticas próprias do DATA.BET (jogos, confronto direto, equipas). */}
          {geniusStats && <GeniusFrame id={id} kind="TEAM_STATS" heightPx={config?.statsHeightPx} className="overflow-hidden rounded-2xl border border-bet62-border bg-bet62-surface/50" />}
          {widgetToken && nativeStats.length > 0 && (
            <DataBetWidget
              token={widgetToken}
              type={nativeStats.map((t) => ({ GAMES_STATISTICS: 'games_statistics', H2H_STATISTICS: 'h2h', TEAMS_STATISTICS: 'teams_statistics' })[t]).join(',')}
              className="overflow-hidden rounded-2xl border border-bet62-border bg-bet62-surface/50 p-2"
            />
          )}
          {!geniusStats && !(widgetToken && nativeStats.length) && (
            <EmptyPanel>{widgetInfo ? 'O DATA.BET não tem estatísticas para este jogo.' : 'A carregar estatísticas…'}</EmptyPanel>
          )}
        </section>
      )}

      {view !== 'estatisticas' && (
        <section id="match-markets" className="space-y-3 scroll-mt-20">
          <h2 className="text-lg font-black">
            Mercados <span className="text-sm font-normal text-white/40">{markets.length}</span>
          </h2>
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
                    badge={<SourceBadge />}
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
                          price: String(v.k),
                          suspended: v.b === 1,
                          blocked: v.b === 1 || !(Number(v.k) > 1),
                          selected: picks.some((p) => p.key === key),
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
      )}
    </>
  );
}

const safeDecode = (v: string) => {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
};

export default function MatchPage({ params }: { params: { matchId: string } }) {
  return (
    <SportsShell>
      {/* O Next entrega o segmento ainda codificado ("10%3A…"); o ID do DATA.BET é "10:…". */}
      <Inner id={safeDecode(params.matchId)} />
    </SportsShell>
  );
}
