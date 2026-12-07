import { query } from './db';
import { feedEvent, prematchEvents } from './betby-feed';
import { ResultConflict, ingestResult, settleEvent, voidStale } from './settlement';
import { ODDS_TOLERANCE, resultOf } from '../betby-result';
import { refreshDemoToken } from './mirror';
import type { BetbyEvent } from '../betby-core';

// Motor de liquidação no servidor (24 h, sem o painel do admin aberto). A cada 10 s:
//  1. anula seleções sem resultado 72 h depois do início;
//  2. lê no feed ao vivo da BETBY (lido pelo servidor) o estado e o placar dos jogos com seleções
//     em aberto e liquida o que o resultado decide — também o último estado de jogos que acabaram
//     de sair do feed (a BETBY tira o jogo no mesmo instante em que o dá por terminado);
//  3. tenta de novo os jogos já terminados com seleções em aberto (falhas anteriores);
//  4. guarda as odds atuais das seleções em aberto (cash out);
//  5. confirma as odds dos bilhetes novos (ao vivo pelo feed; pré-jogo com uma leitura leve do feed
//     de pré-jogo), para que um bilhete ganho não fique em análise só por falta de confirmação.
// O painel do admin (Liquidação) continua a fazer o mesmo enquanto está aberto: tudo é idempotente.

const EVERY_MS = 10_000;
const PREMATCH_EVERY_MS = 60_000;
/** Bilhetes com odds por confirmar há mais do que isto já não são confirmados sozinhos (odds mudaram). */
const CHECK_WINDOW_MIN = 30;
/** Jogo começado há mais do que isto sem resultado final e fora do feed: precisa do operador. */
const MISSING_AFTER_H = 3;

export interface WorkerStatus {
  at: string | null;
  ok: boolean;
  error: string | null;
  lastOkAt: string | null;
  /** Jogos com seleções em aberto / vistos no feed agora. */
  events: number;
  seen: number;
  decided: number;
  voided: number;
  prices: number;
  checked: number;
  /** Jogos começados há mais de 3 h, sem resultado final e que a BETBY já não mostra. */
  missing: { eventId: string; event: string; startTime: string | null; lastScore: string | null; legs: number }[];
  prematchAt: string | null;
}

const EMPTY: WorkerStatus = { at: null, ok: false, error: null, lastOkAt: null, events: 0, seen: 0, decided: 0, voided: 0, prices: 0, checked: 0, missing: [], prematchAt: null };

export async function getWorkerStatus(): Promise<WorkerStatus> {
  const r = (await query<{ value: WorkerStatus }>(`SELECT value FROM app_settings WHERE key = 'settle_worker'`))[0];
  return { ...EMPTY, missing: [], ...(r?.value ?? {}) };
}

async function saveStatus(s: WorkerStatus) {
  await query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('settle_worker', $1, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify(s)],
  );
}

const isBetbyId = (id: string) => /^\d{3,30}$/.test(id);
const g = globalThis as unknown as { __settleWorker?: boolean; __settlePrematchAt?: number };

/** Um ciclo. `force` ignora o contrato (botão "Correr agora" do admin). */
export async function settleCycle(owner: string, force = false) {
  if (!force) {
    const lease = (
      await query<{ owner: string }>(
        `INSERT INTO wh_state (key, owner, until) VALUES ('settle_lease', $1, now() + interval '30 seconds')
         ON CONFLICT (key) DO UPDATE SET owner = $1, until = now() + interval '30 seconds', updated_at = now()
           WHERE wh_state.owner = $1 OR wh_state.until IS NULL OR wh_state.until < now()
         RETURNING owner`,
        [owner],
      )
    )[0];
    if (lease?.owner !== owner) return null;
  }
  const prev = await getWorkerStatus();
  const st: WorkerStatus = { ...EMPTY, missing: [], prematchAt: prev.prematchAt, lastOkAt: prev.lastOkAt };
  try {
    st.voided = await voidStale('engine');

    // 2 + 3. Resultados.
    const open = await query<{ event_id: string; event_name: string; start_time: Date | null; legs: string; r_status: string | null; home_score: number | null; away_score: number | null }>(
      `SELECT l.event_id, MIN(l.event_name) AS event_name, MIN(l.start_time) AS start_time, COUNT(*) AS legs,
              r.status AS r_status, r.home_score, r.away_score
         FROM bet_legs l JOIN bets b ON b.id = l.bet_id LEFT JOIN event_results r ON r.event_id = l.event_id
        WHERE l.status = 'open' AND b.status IN ('open', 'review')
        GROUP BY l.event_id, r.status, r.home_score, r.away_score LIMIT 1000`,
    );
    st.events = open.length;
    for (const e of open) {
      if (!isBetbyId(e.event_id)) continue;
      const f = feedEvent(e.event_id);
      const started = e.start_time ? new Date(e.start_time).getTime() : null;
      if (f && f.event.score) {
        const res = resultOf(f.event);
        // Último estado de um jogo que saiu do feed ainda "ao vivo": não serve de resultado.
        if (!(f.where === 'gone' && res.status === 'live')) {
          st.seen += 1;
          try {
            st.decided += await ingestResult({ ...res, sport: null }, 'betby-server');
          } catch (err) {
            if (!(err instanceof ResultConflict)) throw err;
          }
          continue;
        }
      } else if (f && f.where !== 'gone') {
        st.seen += 1;
      }
      if (e.r_status === 'finished' || e.r_status === 'cancelled') {
        st.decided += await settleEvent(e.event_id, 'betby-server');
      } else if (started && Date.now() - started > MISSING_AFTER_H * 3600_000 && (!f || f.where === 'gone')) {
        st.missing.push({
          eventId: e.event_id,
          event: e.event_name,
          startTime: e.start_time ? new Date(e.start_time).toISOString() : null,
          lastScore: e.home_score !== null && e.away_score !== null ? `${e.home_score}-${e.away_score}` : null,
          legs: Number(e.legs),
        });
      }
    }

    // 4. Odds atuais das seleções em aberto (cash out).
    const legs = await query<{ event_id: string; market_id: string; variant: string; outcome_id: string }>(
      `SELECT DISTINCT l.event_id, l.market_id, l.variant, l.outcome_id FROM bet_legs l JOIN bets b ON b.id = l.bet_id
        WHERE l.status = 'open' AND b.status = 'open' LIMIT 3000`,
    );
    const priced = legs.flatMap((l) => {
      const f = isBetbyId(l.event_id) ? feedEvent(l.event_id) : null;
      if (!f || f.where === 'gone') return [];
      const o = f.event.markets[l.market_id]?.[l.variant]?.[l.outcome_id];
      const k = Number(o?.k);
      return [{ ...l, odds: k > 1 && k < 10000 ? k : null, active: !!o && o.b !== 1 && k > 1 }];
    });
    if (priced.length) {
      await query(
        `INSERT INTO leg_prices (event_id, market_id, variant, outcome_id, odds, active, at)
         SELECT *, now() FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::numeric[], $6::boolean[])
         ON CONFLICT (event_id, market_id, variant, outcome_id) DO UPDATE SET odds = EXCLUDED.odds, active = EXCLUDED.active, at = now()`,
        [
          priced.map((p) => p.event_id),
          priced.map((p) => p.market_id),
          priced.map((p) => p.variant),
          priced.map((p) => p.outcome_id),
          priced.map((p) => p.odds),
          priced.map((p) => p.active),
        ],
      );
    }
    st.prices = priced.length;

    // 5. Odds dos bilhetes novos.
    const checks = await query<{ id: string; legs: { eventId: string; marketId: string; variant: string; outcomeId: string; odds: string }[] }>(
      `SELECT b.id, json_agg(json_build_object('eventId', l.event_id, 'marketId', l.market_id, 'variant', l.variant, 'outcomeId', l.outcome_id, 'odds', l.odds)) AS legs
         FROM bets b JOIN bet_legs l ON l.bet_id = b.id
        WHERE b.odds_check = 'pending' AND b.status IN ('open', 'review') AND b.created_at > now() - make_interval(mins => $1)
        GROUP BY b.id LIMIT 300`,
      [CHECK_WINDOW_MIN],
    );
    const fromFeed = (id: string): BetbyEvent | null => {
      const f = feedEvent(id);
      return f && f.where !== 'gone' ? f.event : null;
    };
    // Pré-jogo: só as páginas necessárias, no máximo uma vez por minuto.
    const missingIds = new Set(checks.flatMap((c) => c.legs.map((l) => l.eventId)).filter((id) => isBetbyId(id) && !fromFeed(id)));
    let pre = new Map<string, BetbyEvent>();
    if (missingIds.size && Date.now() - (g.__settlePrematchAt ?? 0) > PREMATCH_EVERY_MS) {
      g.__settlePrematchAt = Date.now();
      pre = await prematchEvents(missingIds).catch(() => new Map());
      st.prematchAt = new Date().toISOString();
    }
    for (const ch of checks) {
      const now: { k: number; taken: number; label: string }[] = [];
      for (const l of ch.legs) {
        const ev = fromFeed(l.eventId) ?? pre.get(l.eventId) ?? null;
        const k = Number(ev?.markets[l.marketId]?.[l.variant]?.[l.outcomeId]?.k);
        if (!(k > 1)) break;
        now.push({ k, taken: Number(l.odds), label: `${l.marketId}/${l.outcomeId}` });
      }
      if (now.length !== ch.legs.length) continue; // sem preço de todas agora: tenta no próximo ciclo
      const bad = now.filter((x) => x.taken > x.k * ODDS_TOLERANCE + 0.005);
      const detail = bad.map((x) => `${x.label}: apostada ${x.taken.toFixed(2)}, BETBY ${x.k.toFixed(2)}`).join('; ') || 'Confirmadas pelo servidor';
      const upd = await query("UPDATE bets SET odds_check = $2, odds_check_note = $3 WHERE id = $1 AND odds_check = 'pending' RETURNING id", [ch.id, bad.length ? 'mismatch' : 'ok', detail.slice(0, 300)]);
      if (!upd.length) continue;
      st.checked += 1;
      if (bad.length) {
        await query("UPDATE bets SET status = 'review', note = 'Odd acima da BETBY ao apostar' WHERE id = $1 AND status = 'open'", [ch.id]);
        await query('INSERT INTO settlements (bet_id, action, detail, source) VALUES ($1, $2, $3, $4)', [ch.id, 'odds_mismatch', detail.slice(0, 300), 'betby-server']);
      }
    }

    // Bilhetes ganhos que ficaram em análise só por falta de confirmação e entretanto confirmados: pagar.
    st.decided += await releaseConfirmed();
    // Mantém a chave da conta demo viva sozinha (renova pela BETBY, sem reCAPTCHA). Auto-limitado.
    await refreshDemoToken().catch(() => undefined);
    st.ok = true;
    st.lastOkAt = new Date().toISOString();
  } catch (e) {
    st.ok = false;
    st.error = e instanceof Error ? e.message : String(e);
  }
  st.at = new Date().toISOString();
  await saveStatus(st).catch(() => undefined);
  return st;
}

/** Bilhetes em análise com a nota "Ganha, com as odds por confirmar" cujas odds o servidor já confirmou. */
async function releaseConfirmed() {
  const { tx } = await import('./db');
  const { finalizeBet } = await import('./settlement');
  const ids = await query<{ id: string }>(
    "SELECT id FROM bets WHERE status = 'review' AND odds_check = 'ok' AND note = 'Ganha, com as odds por confirmar' LIMIT 100",
  );
  let n = 0;
  for (const { id } of ids) {
    const done = await tx(async (c) => {
      const r = await c.query("UPDATE bets SET status = 'open', note = NULL WHERE id = $1 AND status = 'review' RETURNING id", [id]);
      return r.rowCount ? finalizeBet(c, id, 'betby-server') : false;
    });
    if (done) n += 1;
  }
  return n;
}

/** Arranca o motor (instrumentation.ts). */
export function startSettleWorker() {
  if (g.__settleWorker || !process.env.DATABASE_URL) return;
  g.__settleWorker = true;
  const owner = `${process.pid}-${Math.random().toString(36).slice(2)}`;
  const tick = async () => {
    try {
      await settleCycle(owner);
    } catch (e) {
      console.error('Liquidação (servidor):', (e as Error).message);
    }
    setTimeout(tick, EVERY_MS).unref?.();
  };
  setTimeout(tick, 15_000).unref?.();
}
