// Estatísticas pré-jogo (futebol) pela GOAL API: confrontos diretos, classificação e forma.
// O cliente envia o jogo (id, equipas, hora de início) e se é liga coberta (grande/média, resolvido
// por leagueApiId no cliente). As estatísticas ao vivo continuam a vir da BETBY.
import { NextRequest, NextResponse } from 'next/server';
import { goalApiInsights } from '../../../../lib/server/goalapi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const id = (sp.get('id') || '').trim();
  const home = (sp.get('home') || '').trim();
  const away = (sp.get('away') || '').trim();
  const start = (sp.get('start') || '').trim();
  const covered = sp.get('covered') === '1';
  if (!id || !home || !away || !start) return NextResponse.json({ h2h: null, standings: null, form: null, venue: null }, { status: 400 });
  try {
    const data = await goalApiInsights({ id, home, away, start_time: start, sport: 'futebol', covered });
    return NextResponse.json(data, { headers: { 'cache-control': 'public, s-maxage=600, stale-while-revalidate=1800' } });
  } catch {
    return NextResponse.json({ h2h: null, standings: null, form: null, venue: null }, { status: 200 });
  }
}
