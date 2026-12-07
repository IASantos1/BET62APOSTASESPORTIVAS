// GOAL API (api.goal-api.com): estatísticas de futebol para o separador "Estatísticas" da página do
// jogo — confrontos diretos, classificação e os últimos cinco jogos de cada equipa. Sem odds nem
// mercados. Portado do projeto antigo (server/goalapi.js), adaptado ao Next.js/TypeScript: cache e
// quota em ficheiro (volume do Railway), em vez de SQLite.
//
// Os nossos jogos (BETBY) não têm id da GOAL API: cada um é ligado a um fixture da GOAL API pela hora
// de início (até 3 h, o mais próximo ganha) e pelos nomes das duas equipas (mesmo nome, ou o mesmo
// clube escrito de outra forma). Nada é pedido até alguém abrir as estatísticas de um jogo; cada
// resposta é guardada (jogos do dia 12 h, classificação 6 h, forma e H2H 12 h) e fazem-se no máximo
// GOAL_API_DAILY pedidos por dia (900 por omissão; o plano grátis permite 1000).
//
// Formas das respostas (confirmadas contra respostas reais na integração antiga):
//   toda a resposta     { success, data, pagination? }; números vêm muitas vezes como texto
//   /fixtures/date/:d   [{ id, leagueId, leagueName, homeTeam:{id,name}, awayTeam, kickoffUtc }]
//   /h2h/:a/:b/direct   { matches:[{ match_date, match_hometeam_name, match_awayteam_name,
//                       match_hometeam_score, match_awayteam_score, league_name }] }
//   /standings/:league  [{ teamId, teamName, leagueRound, overallLeaguePosition, overallLeaguePlayed,
//                       overallLeagueW/D/L/GF/GA/PTS }]
//   /teams/:id/results  { recentFixtures:[{ date, opponent, score:"2-1", isHome, result:"W"|"D"|"L" }] }
import { FileCache } from './store';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

const HOUR = 3_600_000;
const TTL = { fixtures: 12 * HOUR, standings: 6 * HOUR, form: 12 * HOUR, h2h: 12 * HOUR };
const WINDOW = 3 * HOUR; // diferença de hora permitida entre o nosso jogo e o fixture da GOAL API
const MAX_PAGES = 30;
const AHEAD = 8 * 24 * HOUR; // os jogos são procurados até 8 dias à frente
const FOREVER = Number.POSITIVE_INFINITY;

const num = (v: Any): number | null => { const n = Number(v); return Number.isFinite(n) ? n : null; };
// Letras que não perdem a marca como os acentos ("København" é "kobenhavn").
const PLAIN: Record<string, string> = { ø: 'o', Ø: 'o', æ: 'ae', Æ: 'ae', ß: 'ss', đ: 'd', Đ: 'd', ł: 'l', Ł: 'l', ı: 'i', þ: 'th' };
const teamKey = (name: string) => String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const loose = (name: string) => teamKey(String(name || '').replace(/[øØæÆßđĐłŁıþ]/g, (c) => PLAIN[c] ?? c));
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Outras grafias a tentar ("1. Koln" → "Koln", "FC Porto" → "Porto"). */
function nameVariants(name: string): string[] {
  const base = String(name || '').trim();
  const out = [base];
  const stripped = base.replace(/^\d+\.\s*/, '').replace(/\b(FC|CF|SC|AC|AFC|CD|SL|FK|SK|BK|IF|SV|VfB|VfL|TSG|RC|AS|US|SS|CA|UD|SD|RCD)\b\.?/g, '').replace(/\s+/g, ' ').trim();
  if (stripped && stripped !== base) out.push(stripped);
  return out;
}

// Palavras que não distinguem clubes ("Lille OSC" é "Lille", "Olympique de Marseille" é "Marseille").
const FILLER = new Set(['fc', 'cf', 'sc', 'ac', 'afc', 'cd', 'sl', 'fk', 'sk', 'bk', 'if', 'sv', 'vfb', 'vfl', 'tsg', 'rc', 'as', 'us', 'ss', 'ca', 'ud', 'sd', 'rcd', 'osc', 'sco', 'ogc', 'aj', 'olympique', 'de', 'del', 'la', 'le', 'les', 'the', 'club', 'stade', 'calcio', 'clube']);
const words = (name: string) => loose(name).split(' ').filter((w) => w && !FILLER.has(w));
const sameWord = (a: string, b: string): boolean => {
  if (a === b) return true;
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
  const min = Math.min(a.length, b.length);
  return n >= 4 && n >= (min >= 6 ? min - 2 : min);
};
const COMMON = new Set(['united', 'utd', 'city', 'town', 'county', 'rovers', 'wanderers', 'athletic', 'atletico', 'atletic', 'sporting', 'real', 'albion', 'hotspur', 'rangers', 'inter', 'internacional', 'dynamo', 'dinamo', 'racing', 'deportivo', 'borussia', 'union', 'saint', 'st', 'san', 'santa', 'sport', 'sports', 'esporte', 'football', 'futebol', 'futbol', 'women', 'ii', 'b', 'u19', 'u21', 'u23']);
const strong = (name: string): string[] => {
  const w = words(name);
  const s = w.filter((x) => !COMMON.has(x));
  return s.some((x) => x.length > 2) ? s : w;
};

interface NamedLogo { name: string; logo: string }
/** O clube igual na lista {name,logo}: cada palavra forte de um nome está no outro; nulo se nenhum ou vários. */
function closeName(name: string, teams: NamedLogo[]): NamedLogo | null {
  const mine = strong(name);
  if (!mine.length) return null;
  const fits = new Map<string, NamedLogo>();
  for (const t of teams) {
    const theirs = strong(t.name);
    if (!theirs.length) continue;
    const ok = mine.every((w) => theirs.some((x) => sameWord(w, x))) && theirs.every((x) => mine.some((w) => sameWord(w, x)));
    if (ok) fits.set(t.logo, t);
  }
  if (fits.size === 1) return [...fits.values()][0];
  if (fits.size) return null;
  for (const t of teams) {
    const theirs = strong(t.name);
    if (theirs.length > mine.length && mine.every((w) => theirs.includes(w))) fits.set(t.logo, t);
  }
  return fits.size === 1 ? [...fits.values()][0] : null;
}

// Equipas juvenis, reservas e femininas: "Ajax II" nunca é "Ajax".
const SIDE = /\b(ii|iii|b|u\d{2}|w|women|fem|feminin[ao]?|reserves?|youth|juniors?|sub ?\d{2})\b/;
const sideMark = (name: string) => (SIDE.exec(loose(name)) || [''])[0];

function fits(ours: string, theirs: string, candidates: string[]): boolean {
  if (sideMark(ours) !== sideMark(theirs)) return false;
  const mine = new Set(nameVariants(ours).map(loose));
  if (nameVariants(theirs).map(loose).some((n) => n && mine.has(n))) return true;
  return closeName(ours, candidates.map((name) => ({ name, logo: name })))?.name === theirs;
}

const NOISE = new Set(['fc', 'cf', 'sc', 'ac', 'afc', 'cd', 'sl', 'fk', 'sk', 'bk', 'if', 'sv', 'club', 'de', 'la', 'the', 'real', 'united', 'utd', 'city', 'sporting', 'atletico', 'athletic', 'inter']);
const tokens = (name: string) => loose(name).split(' ').filter((w) => w.length >= 3 && !NOISE.has(w));
const KIND: Record<string, string> = { united: 'united', utd: 'united', city: 'city', town: 'town', county: 'county', rovers: 'rovers', albion: 'albion', athletic: 'athletic', wanderers: 'wanderers' };
const kinds = (name: string) => new Set(loose(name).split(' ').map((w) => KIND[w]).filter(Boolean));
const clash = (a: string, b: string) => { const ka = kinds(a); const kb = kinds(b); return ka.size > 0 && kb.size > 0 && ![...ka].some((k) => kb.has(k)); };
const near = (ours: string, theirs: string) => !clash(ours, theirs) && sideMark(ours) === sideMark(theirs) && tokens(ours).some((a) => tokens(theirs).some((b) => a.startsWith(b) || b.startsWith(a) || (a.slice(0, 4) === b.slice(0, 4) && a.length >= 4)));
const subset = (ours: string, theirs: string): boolean => {
  if (clash(ours, theirs) || sideMark(ours) !== sideMark(theirs)) return false;
  const a = tokens(ours);
  const b = tokens(theirs);
  if (!a.length || !b.length) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.every((w) => long.some((x) => x === w || (w.length >= 5 && (x.startsWith(w) || w.startsWith(x)))));
};

const ALIASES: string[][] = [
  ['Paris Saint Germain', 'psg', 'paris sg', 'paris saint germain fc'],
  ['Copenhagen', 'kobenhavn', 'fc kobenhavn', 'fc copenhagen'],
  ['Athletic Bilbao', 'athletic club', 'athletic club bilbao'],
  ['Inter Milan', 'inter', 'internazionale', 'fc internazionale milano', 'inter milano'],
  ['AC Milan', 'milan'],
  ['Manchester United', 'man utd', 'man united'],
  ['Manchester City', 'man city'],
  ['Tottenham', 'spurs', 'tottenham hotspur'],
  ['Wolverhampton', 'wolves', 'wolverhampton wanderers'],
  ['Nottingham Forest', 'nottm forest', 'nott m forest'],
  ['Atletico Madrid', 'atl madrid', 'atletico de madrid', 'club atletico de madrid'],
  ['Bayern Munich', 'bayern munchen', 'fc bayern munchen', 'bayern'],
  ['Borussia Monchengladbach', 'monchengladbach', 'gladbach', 'b monchengladbach'],
  ['Sporting CP', 'sporting lisbon', 'sporting clube de portugal', 'sporting'],
  ['Crvena Zvezda', 'red star belgrade', 'fk crvena zvezda'],
  ['Olympiacos', 'olympiakos', 'olympiacos piraeus', 'olympiacos fc'],
  ['PSV Eindhoven', 'psv'],
  ['AZ Alkmaar', 'az'],
  ['NEC Nijmegen', 'nec', 'n e c'],
  ['DC United', 'd c united'],
  ['Cincinnati', 'fc cincinnati'],
  ['Red Bull Salzburg', 'salzburg', 'rb salzburg', 'fc salzburg'],
  ['Union Saint Gilloise', 'union sg', 'royale union saint gilloise', 'union st gilloise'],
  ['Dinamo Zagreb', 'gnk dinamo zagreb', 'd zagreb'],
  ['Kuopion Palloseura', 'kups'],
];
const ALIAS = new Map<string, string>(ALIASES.flatMap(([name, ...others]) => [name, ...others].map((o) => [loose(o), name] as [string, string])));
const alias = (name: string) => ALIAS.get(loose(name)) || name;

interface Fx { id: string; ko: number; leagueId: string | null; league: string | null; country: string | null; home: { id: string | null; name: string }; away: { id: string | null; name: string } }

/** O fixture do nosso jogo entre os jogos de um dia. */
export function findFixture(event: { home: string; away: string; start_time: string }, fixtures: Fx[]): Fx | null {
  const at = Date.parse(event.start_time);
  if (!Number.isFinite(at)) return null;
  const ev = { home: alias(event.home), away: alias(event.away) };
  const named = new Map<Fx, Fx>();
  const close = fixtures.filter((f) => Math.abs(f.ko - at) <= WINDOW).sort((a, b) => Math.abs(a.ko - at) - Math.abs(b.ko - at))
    .map((f) => { const g = { ...f, home: { ...f.home, name: alias(f.home.name) }, away: { ...f.away, name: alias(f.away.name) } }; named.set(g, f); return g; });
  const homes = close.map((f) => f.home.name);
  const aways = close.map((f) => f.away.name);
  const sure = close.find((f) => fits(ev.home, f.home.name, homes) && fits(ev.away, f.away.name, aways));
  if (sure) return named.get(sure) ?? null;
  const maybe = close.filter((f) => (fits(ev.home, f.home.name, homes) && near(ev.away, f.away.name)) || (fits(ev.away, f.away.name, aways) && near(ev.home, f.home.name)));
  if (maybe.length) return maybe.length === 1 ? named.get(maybe[0]) ?? null : null;
  const both = close.filter((f) => Math.abs(f.ko - at) <= 45 * 60_000 && subset(ev.home, f.home.name) && subset(ev.away, f.away.name));
  return both.length === 1 ? named.get(both[0]) ?? null : null;
}

const kickoff = (f: Any): number => {
  const iso = Date.parse(f.kickoffUtc || f.kickoff || '');
  if (Number.isFinite(iso)) return iso;
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(f.matchDate || f.date || ''));
  const t = /^(\d{1,2}):(\d{2})/.exec(String(f.matchTime || f.time || ''));
  return d && t ? Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]) : NaN;
};
const team = (t: Any, name: Any, id: Any) => (t && typeof t === 'object' ? { id: t.id ?? id, name: t.name ?? name } : { id, name: typeof t === 'string' ? t : name });

const compactFixture = (f: Any): Fx | null => {
  if (!f || typeof f !== 'object') return null;
  const ko = kickoff(f);
  const home = team(f.homeTeam, f.homeTeamName || f.match_hometeam_name, f.homeTeamId || f.match_hometeam_id);
  const away = team(f.awayTeam, f.awayTeamName || f.match_awayteam_name, f.awayTeamId || f.match_awayteam_id);
  const id = f.id ?? f.fixtureId ?? f.match_id;
  if (!id || !Number.isFinite(ko) || !home.name || !away.name) return null;
  const leagueId = f.leagueId ?? f.league?.id ?? f.league_id;
  return {
    id: String(id), ko, leagueId: leagueId ? String(leagueId) : null, league: f.leagueName || f.league?.name || f.league_name || null,
    country: f.countryName || f.country_name || null,
    home: { id: home.id ? String(home.id) : null, name: String(home.name) },
    away: { id: away.id ? String(away.id) : null, name: String(away.name) },
  };
};

const listOf = (data: Any): Any[] => (Array.isArray(data) ? data : ['fixtures', 'items', 'data', 'results'].map((k) => data?.[k]).find(Array.isArray) || []);

export interface H2H { total: number; homeWins: number; draws: number; awayWins: number; homeGoals: number; awayGoals: number; avgGoals?: number; recent: Array<{ date: string | null; home: string; away: string; homeScore: number; awayScore: number; league: string | null }> }
/** Confrontos diretos, do ponto de vista da nossa equipa da casa. */
export function normalizeH2H(raw: Any, ev: { home: string; away: string }): H2H | null {
  const matches: Any[] = Array.isArray(raw?.matches) ? raw.matches : [];
  const played = matches.filter((m) => m.match_hometeam_score !== '' && num(m.match_hometeam_score) !== null && num(m.match_awayteam_score) !== null);
  if (!played.length) return null;
  const isOurHome = (name: string) => fits(ev.home, name, [...new Set(played.flatMap((m) => [m.match_hometeam_name, m.match_awayteam_name]))] as string[]);
  const out: H2H = { total: 0, homeWins: 0, draws: 0, awayWins: 0, homeGoals: 0, awayGoals: 0, recent: [] };
  for (const m of played.sort((a, b) => String(b.match_date).localeCompare(String(a.match_date)))) {
    const hs = num(m.match_hometeam_score)!;
    const as = num(m.match_awayteam_score)!;
    const flip = !isOurHome(m.match_hometeam_name);
    const ours = flip ? as : hs;
    const theirs = flip ? hs : as;
    out.total += 1;
    out.homeGoals += ours;
    out.awayGoals += theirs;
    if (ours > theirs) out.homeWins += 1; else if (ours < theirs) out.awayWins += 1; else out.draws += 1;
    if (out.recent.length < 5) out.recent.push({ date: m.match_date || null, home: m.match_hometeam_name, away: m.match_awayteam_name, homeScore: hs, awayScore: as, league: m.league_name || null });
  }
  out.avgGoals = Math.round(((out.homeGoals + out.awayGoals) / out.total) * 100) / 100;
  return out;
}

export interface StandingRow { home: Any; away: Any; position: number | null; team: string; played: number | null; won: number | null; drawn: number | null; lost: number | null; goalsFor: number | null; goalsAgainst: number | null; points: number | null; side: 'home' | 'away' | null }
export interface Standings { name: string | null; rows: StandingRow[] }
/** A classificação (o grupo com as nossas equipas quando há vários). */
export function normalizeStandings(raw: Any, fx: Fx): Standings | null {
  const rows: Any[] = (Array.isArray(raw) ? raw : []).filter((r) => r && (r.teamName || r.team?.name));
  if (!rows.length) return null;
  const ids = new Set([fx.home.id, fx.away.id].filter(Boolean));
  const names = [fx.home.name, fx.away.name];
  const ours = (r: Any) => ids.has(String(r.teamId || r.team?.id)) || names.some((n) => loose(n) === loose(r.teamName || r.team?.name));
  const teamOf = (r: Any) => String(r.teamId || r.team?.id || loose(r.teamName || r.team?.name));
  const played = (r: Any) => num(r.overallLeaguePlayed) || 0;
  const groups = new Map<string, Map<string, Any[]>>();
  for (const r of rows) {
    const name = r.leagueRound || r.group || r.groupName || '';
    if (!groups.has(name)) groups.set(name, new Map());
    const teams = groups.get(name)!;
    if (!teams.has(teamOf(r))) teams.set(teamOf(r), []);
    teams.get(teamOf(r))!.push(r);
  }
  const pick = (teams: Map<string, Any[]>) => {
    const out: Any[] = [];
    const taken = new Set<number | null>();
    const lists = [...teams.values()].map((l) => [...l].sort((x, y) => played(y) - played(x))).sort((x, y) => played(y[0]) - played(x[0]));
    for (const l of lists) {
      const r = l.find((x) => played(x) === played(l[0]) && !taken.has(num(x.overallLeaguePosition))) || l[0];
      taken.add(num(r.overallLeaguePosition));
      out.push(r);
    }
    return out;
  };
  const tables = [...groups].map(([name, teams]) => [name, pick(teams)] as [string, Any[]]);
  const score = ([, l]: [string, Any[]]) => l.filter(ours).length * 1e6 + l.reduce((n, r) => n + played(r), 0);
  const [group, list] = tables.sort((x, y) => score(y) - score(x))[0];
  const split = (r: Any, side: 'home' | 'away') => {
    const pk = (...ks: string[]) => { for (const k of ks) { const v = num(r[k]); if (v !== null) return v; } return null; };
    const f = (k: string) => pk(`${side}League${k}`, `${side}_league_${k}`);
    const won = f('W'); const drawn = f('D'); const lost = f('L');
    if (won === null || drawn === null || lost === null) return null;
    return { played: pk(`${side}LeaguePlayed`, `${side}LeaguePayed`, `${side}_league_payed`, `${side}_league_played`) ?? won + drawn + lost, won, drawn, lost, goalsFor: f('GF'), goalsAgainst: f('GA'), points: f('PTS') ?? won * 3 + drawn };
  };
  const table: StandingRow[] = list.map((r) => ({
    home: split(r, 'home'), away: split(r, 'away'),
    position: num(r.overallLeaguePosition), team: r.teamName || r.team?.name, played: num(r.overallLeaguePlayed),
    won: num(r.overallLeagueW), drawn: num(r.overallLeagueD), lost: num(r.overallLeagueL),
    goalsFor: num(r.overallLeagueGF), goalsAgainst: num(r.overallLeagueGA), points: num(r.overallLeaguePTS),
    side: (ours(r) ? (ids.has(String(r.teamId || r.team?.id)) ? (String(r.teamId || r.team?.id) === fx.home.id ? 'home' : 'away') : (loose(r.teamName || r.team?.name) === loose(fx.home.name) ? 'home' : 'away')) : null) as 'home' | 'away' | null,
  })).filter((r) => r.position !== null).sort((a, b) => (a.position! - b.position!));
  if (!table.length) return null;
  return { name: [fx.league, group].filter(Boolean).join(' · ') || null, rows: table };
}

export interface FormGame { date: string | null; opponent: string; home: boolean; score: string; result: 'W' | 'D' | 'L'; league: string | null }
export interface Form { games: FormGame[]; won: number; drawn: number; lost: number }
const RESULT: Record<string, 'W' | 'D' | 'L'> = { w: 'W', win: 'W', won: 'W', v: 'W', d: 'D', draw: 'D', e: 'D', l: 'L', loss: 'L', lost: 'L', lose: 'L' };
function formGame(f: Any, teamId: string | null): FormGame | null {
  if (!f || typeof f !== 'object') return null;
  const date = f.date || f.matchDate || f.match_date || f.kickoffUtc || null;
  if (f.opponent || f.opponentName) {
    let result = RESULT[String(f.result || f.outcome || '').toLowerCase()];
    const [a, b] = String(f.score || '').split(/\s*[-:]\s*/).map(Number);
    if (!result && Number.isFinite(a) && Number.isFinite(b)) result = a === b ? 'D' : (f.isHome === false ? b > a : a > b) ? 'W' : 'L';
    return result ? { date, opponent: f.opponent || f.opponentName, home: f.isHome !== false, score: String(f.score || ''), result, league: f.league || f.leagueName || null } : null;
  }
  const homeId = String(f.homeTeamId ?? f.homeTeam?.id ?? f.match_hometeam_id ?? '');
  const awayId = String(f.awayTeamId ?? f.awayTeam?.id ?? f.match_awayteam_id ?? '');
  const hs = num(f.homeTeamScore ?? f.homeTeamFtScore ?? f.match_hometeam_score);
  const as = num(f.awayTeamScore ?? f.awayTeamFtScore ?? f.match_awayteam_score);
  if (hs === null || as === null || (teamId && homeId !== String(teamId) && awayId !== String(teamId))) return null;
  const home = !teamId || homeId === String(teamId);
  const opponent = home ? (f.awayTeamName || f.awayTeam?.name || f.match_awayteam_name) : (f.homeTeamName || f.homeTeam?.name || f.match_hometeam_name);
  const ours = home ? hs : as;
  const theirs = home ? as : hs;
  return opponent ? { date, opponent, home, score: `${hs}-${as}`, result: ours > theirs ? 'W' : ours < theirs ? 'L' : 'D', league: f.leagueName || null } : null;
}

export function normalizeForm(raw: Any, teamId: string | null = null): Form | null {
  const rows: Any[] = Array.isArray(raw) ? raw : ['recentFixtures', 'recent', 'results', 'fixtures', 'matches', 'lastMatches'].map((k) => raw?.[k]).find(Array.isArray) || [];
  const list = rows.map((f) => formGame(f, teamId)).filter(Boolean as Any as (g: FormGame | null) => g is FormGame)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 5);
  if (!list.length) return null;
  const count = (r: string) => list.filter((f) => f.result === r).length;
  return { games: list, won: count('W'), drawn: count('D'), lost: count('L') };
}

export interface Venue { source: 'season' | 'recent'; played: number; won: number; drawn: number; lost: number; goalsFor: number | null; goalsAgainst: number | null; games: FormGame[] }
export function normalizeVenue(results: Any, teamId: string | null, atHome: boolean, row: Any = null): Venue | null {
  const pick = (...keys: string[]) => { for (const k of keys) { const v = num(row?.[k]); if (v !== null) return v; } return null; };
  const side = atHome ? 'home' : 'away';
  const games = (Array.isArray(results) ? results : ['recentFixtures', 'recent', 'results', 'fixtures', 'matches', 'lastMatches'].map((k) => results?.[k]).find(Array.isArray) || [])
    .map((f: Any) => formGame(f, teamId)).filter((g: FormGame | null): g is FormGame => !!g && g.home === atHome)
    .sort((a: FormGame, b: FormGame) => String(b.date || '').localeCompare(String(a.date || '')));
  const goals = (g: FormGame): [number, number] => { const [x, y] = g.score.split(/\s*[-:]\s*/).map(Number); return Number.isFinite(x) && Number.isFinite(y) ? (atHome ? [x, y] : [y, x]) : [0, 0]; };
  const won = pick(`${side}LeagueW`, `${side}_league_W`, `${side}W`);
  const drawn = pick(`${side}LeagueD`, `${side}_league_D`, `${side}D`);
  const lost = pick(`${side}LeagueL`, `${side}_league_L`, `${side}L`);
  if (won !== null && drawn !== null && lost !== null) {
    return { source: 'season', played: won + drawn + lost, won, drawn, lost, goalsFor: pick(`${side}LeagueGF`, `${side}_league_GF`, `${side}GF`), goalsAgainst: pick(`${side}LeagueGA`, `${side}_league_GA`, `${side}GA`), games: games.slice(0, 5) };
  }
  if (!games.length) return null;
  const list = games.slice(0, 10);
  const count = (r: string) => list.filter((g: FormGame) => g.result === r).length;
  return { source: 'recent', played: list.length, won: count('W'), drawn: count('D'), lost: count('L'), goalsFor: list.reduce((n: number, g: FormGame) => n + goals(g)[0], 0), goalsAgainst: list.reduce((n: number, g: FormGame) => n + goals(g)[1], 0), games: list.slice(0, 5) };
}

export interface Insights { h2h: H2H | null; standings: Standings | null; form: { home: Form | null; away: Form | null } | null; venue: { home: Venue | null; away: Venue | null } | null }
export interface OurEvent { home: string; away: string; start_time: string; sport: string; covered: boolean }

// ---------- cliente GOAL API ----------
const KEY = () => (process.env.GOAL_API_KEY || '').trim();
const BASE = () => (process.env.GOAL_API_BASE_URL || 'https://api.goal-api.com/v1').replace(/\/+$/, '');
const DAILY = () => Math.max(0, Number(process.env.GOAL_API_DAILY) || 900);

const cache = new FileCache<Any>('goal-cache-v1');
const quota = new FileCache<{ day: string; used: number }>('goal-quota-v1');
const inflight = new Map<string, Promise<Any>>();
let lastError: string | null = null;
let pausedUntil = 0;

const used = () => { const r = quota.get('goal', FOREVER); return r && r.day === day(Date.now()) ? r.used : 0; };
const bumpUsed = () => quota.set('goal', { day: day(Date.now()), used: used() + 1 });

async function request(path: string): Promise<Any> {
  if (used() >= DAILY()) throw Object.assign(new Error(`limite diário de ${DAILY()} pedidos atingido`), { budget: true });
  if (Date.now() < pausedUntil) throw Object.assign(new Error('GOAL API em pausa'), { budget: true });
  bumpUsed();
  const res = await fetch(`${BASE()}${path}`, { signal: AbortSignal.timeout(12_000), headers: { Authorization: `Bearer ${KEY()}`, Accept: 'application/json' }, cache: 'no-store' });
  if (res.status === 401 || res.status === 403) { pausedUntil = Date.now() + HOUR; throw new Error(`GOAL API recusou a chave (HTTP ${res.status})`); }
  if (res.status === 429) { pausedUntil = Date.now() + 15 * 60_000; throw new Error('GOAL API: demasiados pedidos (429)'); }
  if (res.status === 404) return { data: null };
  if (!res.ok) throw new Error(`GOAL API HTTP ${res.status}`);
  const body = await res.json().catch(() => null);
  if (!body || body.success === false) throw new Error(`GOAL API: ${body?.error || body?.message || 'resposta inválida'}`);
  return body;
}

let lastPaging: Any = null;
async function fetchAll(path: string): Promise<Any[]> {
  const out: Any[] = [];
  let prevFirst: string | null = null;
  for (let page = 0, offset = 0; page < MAX_PAGES; page += 1, offset += 100) {
    const body = await request(`${path}${path.includes('?') ? '&' : '?'}limit=100&offset=${offset}`);
    const list = listOf(body.data);
    const pg = body.pagination || body.data?.pagination || body.meta || null;
    lastPaging = { pages: page + 1, items: out.length + list.length, pagination: pg };
    const first = list[0] ? JSON.stringify(list[0]).slice(0, 200) : null;
    if (!list.length || (first && first === prevFirst)) break;
    prevFirst = first;
    out.push(...list);
    const more = pg?.hasMore ?? pg?.has_more ?? pg?.hasNext ?? (Number.isFinite(Number(pg?.total)) ? offset + list.length < Number(pg.total) : Number.isFinite(Number(pg?.totalPages)) ? page + 1 < Number(pg.totalPages) : list.length >= 100);
    if (!more) break;
  }
  return out;
}

/** Resposta guardada quando ainda fresca; senão pede à GOAL API (uma antiga é melhor que nada em erro). */
function cached<T>(name: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const fresh = cache.get(name, ttl);
  if (fresh !== undefined) return Promise.resolve(fresh as T);
  if (inflight.has(name)) return inflight.get(name)!;
  const p = (async () => {
    try {
      const value = await load();
      cache.set(name, value ?? null);
      lastError = null;
      return value ?? null;
    } catch (err: Any) {
      if (!err?.budget) { lastError = err?.message ?? String(err); }
      const stale = cache.get(name, FOREVER);
      if (stale !== undefined) return stale as T;
      throw err;
    } finally { inflight.delete(name); }
  })();
  inflight.set(name, p);
  return p;
}

const fixturesOn = (date: string) => cached(`fixtures:${date}`, TTL.fixtures, async () => (await fetchAll(`/fixtures/date/${date}`)).map(compactFixture).filter(Boolean) as Fx[]);

async function candidatesFor(ev: OurEvent): Promise<Fx[]> {
  const at = Date.parse(ev.start_time);
  if (!Number.isFinite(at) || at < Date.now() - 12 * HOUR || at > Date.now() + AHEAD) return [];
  const dates = [...new Set([day(at - WINDOW), day(at), day(at + WINDOW)])];
  return (await Promise.all(dates.map(fixturesOn))).flat();
}

/** O fixture da GOAL API do nosso jogo (guardado quando encontrado), ou null. */
async function link(ev: OurEvent & { id: string }): Promise<Fx | null> {
  const name = `link:${ev.id}`;
  const hit = cache.get(name, FOREVER);
  if (hit !== undefined) return hit as Fx | null;
  const fx = findFixture(ev, await candidatesFor(ev));
  if (fx) cache.set(name, fx);
  return fx;
}

export const goalApiEnabled = () => Boolean(KEY());
/** Este jogo tem estatísticas da GOAL API? (futebol de liga grande/média — o cliente passa `covered`.) */
export const goalApiCovers = (ev: OurEvent) => goalApiEnabled() && ev?.sport === 'futebol' && ev.covered;

/** Confrontos diretos, classificação e últimos cinco jogos — só o que a GOAL API tiver. */
export async function goalApiInsights(ev: OurEvent & { id: string }): Promise<Insights> {
  const empty: Insights = { h2h: null, standings: null, form: null, venue: null };
  if (!goalApiCovers(ev)) return empty;
  const fx = await link(ev).catch(() => null);
  if (!fx) return empty;
  const safe = <T>(p: Promise<T>) => p.catch(() => null);
  const [h2h, table, home, away] = await Promise.all([
    fx.home.id && fx.away.id ? safe(cached(`h2h:${fx.home.id}:${fx.away.id}`, TTL.h2h, async () => (await request(`/h2h/${encodeURIComponent(fx.home.id!)}/${encodeURIComponent(fx.away.id!)}/direct`)).data)) : Promise.resolve(null),
    fx.leagueId ? safe(cached(`standings:${fx.leagueId}`, TTL.standings, async () => (await request(`/standings/${encodeURIComponent(fx.leagueId!)}`)).data)) : Promise.resolve(null),
    fx.home.id ? safe(cached(`form:${fx.home.id}`, TTL.form, async () => (await request(`/teams/${encodeURIComponent(fx.home.id!)}/results`)).data)) : Promise.resolve(null),
    fx.away.id ? safe(cached(`form:${fx.away.id}`, TTL.form, async () => (await request(`/teams/${encodeURIComponent(fx.away.id!)}/results`)).data)) : Promise.resolve(null),
  ]);
  const formHome = normalizeForm(home, fx.home.id);
  const formAway = normalizeForm(away, fx.away.id);
  const rowOf = (t: { id: string | null; name: string }) => (Array.isArray(table) ? table : []).find((r: Any) => (t.id && String(r.teamId || r.team?.id) === String(t.id)) || loose(r.teamName || r.team?.name) === loose(t.name)) || null;
  const venueHome = normalizeVenue(home, fx.home.id, true, rowOf(fx.home));
  const venueAway = normalizeVenue(away, fx.away.id, false, rowOf(fx.away));
  return {
    h2h: normalizeH2H(h2h, ev),
    standings: normalizeStandings(table, fx),
    form: formHome || formAway ? { home: formHome, away: formAway } : null,
    venue: venueHome || venueAway ? { home: venueHome, away: venueAway } : null,
  };
}

export function goalApiStatus() {
  return { enabled: goalApiEnabled(), usedToday: used(), daily: DAILY(), lastError, lastPaging, pausedUntil: pausedUntil > Date.now() ? new Date(pausedUntil).toISOString() : null };
}

/** Teste do admin: um pedido real (jogos de hoje), para confirmar a chave e a resposta. */
export async function goalApiProbe(): Promise<{ today: number; leagues: string[] }> {
  const list = await fixturesOn(day(Date.now()));
  const leagues = [...new Set(list.map((f) => [f.country, f.league].filter(Boolean).join('. ')).filter(Boolean))].slice(0, 12) as string[];
  return { today: list.length, leagues };
}
