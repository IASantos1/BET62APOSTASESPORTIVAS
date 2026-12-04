import { NextResponse } from 'next/server';
import { isAdminAuthorized } from '../../../lib/admin-auth';
import { CONFIG_LIMITS, readConfig, writeConfig, type SiteConfig } from '../../../lib/server/config';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(await readConfig(), { headers: { 'cache-control': 'public, max-age=60' } });
}

// Só o admin muda; dimensões em pixels inteiros (null repõe o automático).
export async function POST(req: Request) {
  if (!isAdminAuthorized()) return NextResponse.json({ error: 'Sem sessão de admin.' }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as SiteConfig;
  const patch: SiteConfig = {};
  for (const [key, [min, max]] of Object.entries(CONFIG_LIMITS) as [keyof SiteConfig, readonly [number, number]][]) {
    if (!(key in body)) continue;
    const value = body[key];
    if (value === null) patch[key] = null;
    else if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max) patch[key] = value;
    else return NextResponse.json({ error: `${key} deve ser um inteiro entre ${min} e ${max}, ou vazio.` }, { status: 400 });
  }
  try {
    return NextResponse.json(await writeConfig(patch));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
