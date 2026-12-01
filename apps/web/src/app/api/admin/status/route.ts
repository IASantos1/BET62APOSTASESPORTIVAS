import { NextResponse } from 'next/server';
import { isAdminAuthorized } from '../../../../lib/admin-auth';
import { apiCall, apiSportsStatus, logoCacheStatus, warmLeaguePacks } from '../../../../lib/server/apisports';
import { hasDatabase, one } from '../../../../lib/server/db';
import { softbetConfigured, softbetEurUsdRateConfigured } from '../../../../lib/server/softbet';

export const dynamic = 'force-dynamic';

// Estado das integrações do servidor (chaves e um teste a cada uma). Só para o admin.
export async function GET(req: Request) {
  if (!isAdminAuthorized()) return NextResponse.json({ error: 'Sem sessão de admin.' }, { status: 401 });
  const test = new URL(req.url).searchParams.get('test') === '1';
  if (test) warmLeaguePacks();
  const apiFootball: Record<string, unknown> = { ...apiSportsStatus(), logos: logoCacheStatus() };
  if (test) {
    try {
      const r = (await apiCall<Record<string, unknown>>('football', 'status')) as unknown;
      apiFootball.test = { ok: true, account: r };
    } catch (e) {
      apiFootball.test = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  // Base de dados (contas e carteira): sempre testada, é barato.
  const database: Record<string, unknown> = { configured: hasDatabase() };
  if (hasDatabase()) {
    try {
      const r = await one<{ users: string; bets: string }>('SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM bets) AS bets');
      database.test = { ok: true, users: Number(r?.users ?? 0), bets: Number(r?.bets ?? 0) };
    } catch (e) {
      database.test = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return NextResponse.json({
    database,
    apiFootball,
    softbet: { configured: softbetConfigured(), eurUsdRateConfigured: softbetEurUsdRateConfigured() },
    env: {
      API_FOOTBALL_KEY: !!process.env.API_FOOTBALL_KEY,
      SOFTBET_API_KEY: !!process.env.SOFTBET_API_KEY,
      SOFTBET_API_SECRET: !!process.env.SOFTBET_API_SECRET,
      SOFTBET_EUR_USD_RATE: softbetEurUsdRateConfigured(),
      ADMIN_PASSWORD: !!process.env.ADMIN_PASSWORD,
      DATABASE_URL: !!process.env.DATABASE_URL,
      DATA_DIR: process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || '/tmp/bet62-data',
    },
  });
}
