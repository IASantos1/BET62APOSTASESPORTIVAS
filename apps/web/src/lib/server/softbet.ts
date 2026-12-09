import { createHmac, randomBytes, timingSafeEqual, randomUUID } from 'node:crypto';
import { InsufficientFunds, moveBalance } from './wallet';
import { tx } from './db';

const API_ROOT = 'https://api.softbet.io';
const key = () => (process.env.SOFTBET_API_KEY || '').trim();
const secret = () => (process.env.SOFTBET_API_SECRET || '').trim();
const keyPrefix = () => key().split('_').slice(0, 3).join('_');

export class SoftbetError extends Error {}

export function softbetConfigured() {
  return Boolean(key() && secret());
}

export function softbetEurUsdRate() {
  const rate = (process.env.SOFTBET_EUR_USD_RATE || '').trim();
  if (!/^\d+(?:\.\d{1,8})?$/.test(rate) || !(Number(rate) > 0) || Number(rate) > 1_000_000_000) {
    throw new SoftbetError('Defina SOFTBET_EUR_USD_RATE com a referência EUR/USD atual usada pela sua operação.');
  }
  return rate;
}

export function softbetEurUsdRateConfigured() {
  try { softbetEurUsdRate(); return true; } catch { return false; }
}

function encode(value: unknown) {
  return encodeURIComponent(String(value)).replace(/%20/g, '+').replace(/[!*'()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function canonical(fields: Record<string, string>) {
  return Object.keys(fields).sort().map((name) => `${encode(name)}=${encode(fields[name])}`).join('&');
}

function sign(fields: Record<string, string>, apiKey: string, timestamp: string, nonce: string, signingSecret = secret()) {
  const all = { ...fields, 'X-API-Key': apiKey, 'X-Timestamp': timestamp, 'X-Nonce': nonce };
  return createHmac('sha1', signingSecret).update(canonical(all), 'utf8').digest('hex');
}

export async function softbetCall<T>(method: 'GET' | 'POST' | 'DELETE', path: string, fields: Record<string, string>, playerHeaders?: HeadersInit): Promise<T> {
  if (!softbetConfigured()) throw new SoftbetError('A integração Softbet ainda não está configurada no servidor.');
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(12).toString('hex');
  const headers = new Headers({
    'X-API-Key': key(),
    'X-Timestamp': timestamp,
    'X-Nonce': nonce,
    'X-Sign': sign(fields, key(), timestamp, nonce),
    Accept: 'application/json',
  });
  new Headers(playerHeaders).forEach((value, name) => headers.set(name, value));
  let url = API_ROOT + path;
  let body: string | undefined;
  if (method === 'GET' || method === 'DELETE') {
    const query = new URLSearchParams(fields).toString();
    if (query) url += `?${query}`;
  } else {
    headers.set('Content-Type', 'application/x-www-form-urlencoded');
    body = new URLSearchParams(fields).toString();
  }
  const response = await fetch(url, { method, headers, body, cache: 'no-store', signal: AbortSignal.timeout(8_000) });
  const envelope = await response.json().catch(() => null) as { ok?: boolean; data?: T; error?: { code?: string; message?: string } } | null;
  if (!response.ok || !envelope?.ok) {
    const code = envelope?.error?.code;
    throw new SoftbetError(code ? `Softbet recusou o pedido (${code}).` : 'Não foi possível contactar a Softbet.');
  }
  return envelope.data as T;
}

export function verifySoftbetCallback(fields: Record<string, string>, headers: Headers) {
  const apiKey = headers.get('x-api-key') || '';
  const timestamp = headers.get('x-timestamp') || '';
  const nonce = headers.get('x-nonce') || '';
  const supplied = (headers.get('x-sign') || '').toLowerCase();
  let callbackSecret = apiKey === keyPrefix() ? secret() : '';
  if (!callbackSecret) {
    try {
      const previous = JSON.parse(process.env.SOFTBET_CALLBACK_KEYS || '{}') as Record<string, unknown>;
      if (typeof previous[apiKey] === 'string') callbackSecret = previous[apiKey] as string;
    } catch { /* invalid optional key map: reject the callback below */ }
  }
  if (!callbackSecret || !timestamp || !nonce || !supplied) return false;
  const ts = Number(timestamp);
  if (!Number.isInteger(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const expected = sign(fields, apiKey, timestamp, nonce, callbackSecret);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(supplied, 'hex');
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

/** Origem do site configurada no Sportsbook Studio (opcional quando só existe uma). */
export function softbetSportsbookOrigin() {
  const origin = (process.env.SOFTBET_SPORTSBOOK_ORIGIN || '').trim().replace(/\/+$/, '');
  return /^https:\/\/[^/\s]+$/i.test(origin) ? origin : '';
}

type SportsbookSession = { session_token: string; expires_at?: string };

/** Sessão de jogador do sportsbook Softbet (guia 3.1): moeda EUR com referência USD assinada. */
export async function softbetSportsbookSession(player: { id: string; name: string }, ip: string | null, userAgent: string) {
  const fields: Record<string, string> = {
    player_id: String(player.id),
    currency: 'EUR',
    usd_rate: softbetEurUsdRate(),
    wallet_id: `betflex-eur-${player.id}`,
    display_name: player.name.slice(0, 120) || 'Jogador',
    user_agent: userAgent.slice(0, 500),
    ttl_minutes: '60',
  };
  if (ip) fields.ip = ip;
  const origin = softbetSportsbookOrigin();
  if (origin) fields.origin = origin;
  const data = await softbetCall<SportsbookSession>('POST', '/api/v1/sportsbook/sessions', fields);
  if (!data?.session_token) throw new SoftbetError('A Softbet não devolveu a sessão do sportsbook.');
  return { session_token: data.session_token, expires_at: data.expires_at };
}

/** Sessão de visitante (guia 3.4): só navegação, sem apostas. */
export async function softbetSportsbookGuest(ip: string, origin: string) {
  const data = await softbetCall<{ session_token?: string; token?: string; expires_at?: string }>(
    'POST', '/api/v1/sportsbook/sessions/guest', { origin, ip, ttl_minutes: '15' },
  );
  const token = data?.session_token || data?.token;
  if (!token) throw new SoftbetError('A Softbet não devolveu a sessão de visitante.');
  return { session_token: token, expires_at: data.expires_at };
}

/** Termina as sessões do sportsbook de um jogador (guia 3.2), por exemplo ao terminar sessão no site. */
export async function softbetRevokeSportsbook(playerId: string) {
  return softbetCall<{ revoked: number }>('DELETE', '/api/v1/sportsbook/sessions', { player_id: String(playerId) });
}

export function newSoftbetSessionId() {
  return randomUUID().replace(/-/g, '');
}

const toCents = (amount: string) => {
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(amount)) return null;
  const [whole, fraction = ''] = amount.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
};

type WalletReply = { status: string; balance?: string; currency?: string; transaction_id?: string; error_description?: string };
const refusal = (status: string, error_description?: string): WalletReply => ({ status, ...(error_description ? { error_description } : {}) });

function ok(balanceCents: string | number, transactionId?: string): WalletReply {
  return { status: 'RC_OK', balance: (Number(balanceCents) / 100).toFixed(2), currency: 'EUR', ...(transactionId ? { transaction_id: transactionId } : {}) };
}

/** Processes both Softbet's slots and sportsbook callback dialects in the wallet's currency. */
export async function handleSoftbetWallet(fields: Record<string, string>, nonce: string): Promise<WalletReply> {
  const action = fields.action || '';
  const rawPlayerId = fields.player_id || '';
  const playerId = rawPlayerId === 'softbet_test_player' ? (process.env.SOFTBET_TEST_USER_ID || '') : rawPlayerId;
  const transactionId = fields.transaction_id || '';
  const isBalance = action === 'balance' || action === 'sportsbook.balance';
  const isDebit = action === 'bet' || action === 'sportsbook.debit';
  const isCredit = action === 'win' || action === 'refund' || action === 'sportsbook.credit' || action === 'sportsbook.refund';
  const isRollback = action === 'rollback' || action === 'sportsbook.rollback';
  if (!/^\d{1,18}$/.test(playerId) || !['EUR'].includes((fields.currency || '').toUpperCase())) return refusal('RC_INVALID_CURRENCY');
  if (!isBalance && !transactionId) return refusal('RC_INVALID_REQUEST');
  const cents = isBalance || (isRollback && !fields.amount) ? 0 : toCents(fields.amount || '');
  if (cents === null) return refusal('RC_INVALID_AMOUNT');
  const amountCents = cents;

  return tx(async (client) => {
    if (transactionId) await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [transactionId]);
    const duplicate = transactionId
      ? (await client.query<{ user_id: string; action: string; amount_cents: string; status: string }>(
          'SELECT user_id, action, amount_cents, status FROM softbet_transactions WHERE transaction_id = $1', [transactionId],
        )).rows[0]
      : undefined;
    if (duplicate) {
      if (duplicate.user_id !== playerId || duplicate.action !== action || Number(duplicate.amount_cents) !== amountCents) return refusal('RC_INVALID_REQUEST');
      const current = (await client.query<{ balance_cents: string; status: string }>('SELECT balance_cents, status FROM users WHERE id = $1', [playerId])).rows[0];
      if (!current) return refusal('RC_PLAYER_NOT_FOUND');
      return duplicate.status === 'RC_OK' ? ok(current.balance_cents, transactionId) : refusal(duplicate.status);
    }

    const nonceInsert = await client.query('INSERT INTO softbet_nonces (nonce) VALUES ($1) ON CONFLICT DO NOTHING RETURNING nonce', [nonce]);
    if (!nonceInsert.rowCount) return refusal('RC_INVALID_SIGN');
    await client.query("DELETE FROM softbet_nonces WHERE created_at < now() - interval '15 minutes'");
    const player = (await client.query<{ balance_cents: string; status: string; excluded_until: Date | null }>(
      'SELECT balance_cents, status, excluded_until FROM users WHERE id = $1 FOR UPDATE', [playerId],
    )).rows[0];
    if (!player) return refusal('RC_PLAYER_NOT_FOUND');
    if (player.status !== 'active' && (isDebit || isBalance)) return refusal('RC_PLAYER_LOCKED');

    if (isBalance) return ok(player.balance_cents);
    if (!isDebit && !isCredit && !isRollback) return refusal('RC_INVALID_REQUEST');
    if (isDebit && player.excluded_until && new Date(player.excluded_until).getTime() > Date.now()) return refusal('RC_PLAYER_LOCKED');

    let response: WalletReply;
    let storedAmount = amountCents;
    if (isDebit) {
      const voided = (await client.query('SELECT 1 FROM softbet_voided_debits WHERE transaction_id = $1', [transactionId])).rowCount > 0;
      if (voided) response = refusal('RC_OPERATION_NOT_ALLOWED', 'Débito já cancelado.');
      else {
        try {
          const balance = amountCents === 0 ? Number(player.balance_cents) : await moveBalance(client, playerId, 'bet', -amountCents, { reference: transactionId, note: 'Softbet bet' });
          response = ok(balance, transactionId);
        } catch (error) {
          if (!(error instanceof InsufficientFunds)) throw error;
          response = refusal('RC_INSUFFICIENT_FUNDS');
        }
      }
    } else if (isCredit) {
      if (action === 'refund') {
        const parentId = fields.bet_transaction_id || fields.parent_transaction_id || '';
        const parent = parentId
          ? (await client.query<{ action: string; status: string; amount_cents: string; reversed_at: Date | null }>('SELECT action, status, amount_cents, reversed_at FROM softbet_transactions WHERE transaction_id = $1 AND user_id = $2 FOR UPDATE', [parentId, playerId])).rows[0]
          : undefined;
        if (!parent) {
          if (parentId) await client.query('INSERT INTO softbet_voided_debits (transaction_id) VALUES ($1) ON CONFLICT DO NOTHING', [parentId]);
          response = ok(player.balance_cents, transactionId);
          await client.query('INSERT INTO softbet_transactions (transaction_id, user_id, action, amount_cents, status) VALUES ($1, $2, $3, $4, $5)', [transactionId, playerId, action, amountCents, response.status]);
          return response;
        }
        if (parent.action !== 'bet' || parent.status !== 'RC_OK' || parent.reversed_at || amountCents > Number(parent.amount_cents)) {
          response = ok(player.balance_cents, transactionId);
          await client.query('INSERT INTO softbet_transactions (transaction_id, user_id, action, amount_cents, status) VALUES ($1, $2, $3, $4, $5)', [transactionId, playerId, action, amountCents, response.status]);
          return response;
        }
      }
      const voided = (await client.query('SELECT 1 FROM softbet_voided_debits WHERE transaction_id = $1', [transactionId])).rowCount > 0;
      if (voided) {
        response = refusal('RC_OPERATION_NOT_ALLOWED', 'Movimento já cancelado.');
        await client.query('INSERT INTO softbet_transactions (transaction_id, user_id, action, amount_cents, status) VALUES ($1, $2, $3, $4, $5)', [transactionId, playerId, action, amountCents, response.status]);
        return response;
      }
      const txType = action === 'refund' || action === 'sportsbook.refund' ? 'refund' : 'payout';
      const balance = amountCents === 0 ? Number(player.balance_cents) : await moveBalance(client, playerId, txType, amountCents, { reference: transactionId, note: `Softbet ${action}` });
      if (action === 'refund') await client.query('UPDATE softbet_transactions SET reversed_at = now() WHERE transaction_id = $1', [fields.bet_transaction_id || fields.parent_transaction_id]);
      // Reembolso total (void) de uma aposta desportiva: um rollback posterior do mesmo débito não devolve outra vez.
      if (action === 'sportsbook.refund' && fields.original_transaction_id) {
        await client.query(
          "UPDATE softbet_transactions SET reversed_at = now() WHERE transaction_id = $1 AND user_id = $2 AND action = 'sportsbook.debit' AND status = 'RC_OK' AND reversed_at IS NULL AND amount_cents = $3",
          [fields.original_transaction_id, playerId, amountCents],
        );
      }
      response = ok(balance, transactionId);
    } else {
      // Rollbacks of a sportsbook debit and slot transactions are idempotent even if they arrive first.
      const rollbackIds = Object.entries(fields)
        .map(([name, value]) => ({ match: /^rollback_transactions\[(\d+)\]\[transaction_id\]$/.exec(name), value }))
        .filter((entry): entry is { match: RegExpExecArray; value: string } => Boolean(entry.match))
        .sort((a, b) => Number(a.match[1]) - Number(b.match[1]))
        .map((entry) => entry.value);
      const originalIds = rollbackIds.length ? rollbackIds : [fields.original_transaction_id || fields.parent_transaction_id || ''].filter(Boolean);
      if (originalIds.length) {
        let delta = 0;
        const toMark: string[] = [];
        for (const originalId of originalIds) {
          const original = (await client.query<{ action: string; amount_cents: string; status: string; reversed_at: Date | null }>(
            'SELECT action, amount_cents, status, reversed_at FROM softbet_transactions WHERE transaction_id = $1 AND user_id = $2 FOR UPDATE', [originalId, playerId],
          )).rows[0];
          if (original && original.status === 'RC_OK' && !original.reversed_at) {
            const originalWasDebit = original.action === 'bet' || original.action === 'sportsbook.debit';
            delta += Number(original.amount_cents) * (originalWasDebit ? 1 : -1);
            toMark.push(originalId);
          } else if (!original) {
            await client.query('INSERT INTO softbet_voided_debits (transaction_id) VALUES ($1) ON CONFLICT DO NOTHING', [originalId]);
          }
        }
        try {
          if (delta) await moveBalance(client, playerId, delta > 0 ? 'refund' : 'bet', delta, { reference: transactionId, note: `Softbet rollback ${originalIds.join(',').slice(0, 100)}` });
          if (toMark.length) await client.query('UPDATE softbet_transactions SET reversed_at = now() WHERE transaction_id = ANY($1)', [toMark]);
          response = ok(Number(player.balance_cents) + delta, transactionId);
        } catch (error) {
          if (!(error instanceof InsufficientFunds)) throw error;
          response = refusal('RC_INSUFFICIENT_FUNDS');
        }
      } else {
        response = ok(player.balance_cents, transactionId);
      }
      storedAmount = amountCents;
    }

    if (response.status !== 'RC_INSUFFICIENT_FUNDS' || !isRollback) {
      await client.query(
        'INSERT INTO softbet_transactions (transaction_id, user_id, action, amount_cents, status) VALUES ($1, $2, $3, $4, $5)',
        [transactionId, playerId, action, storedAmount, response.status],
      );
    }
    return response;
  });
}
