import { NextResponse } from 'next/server';
import { softbetCall } from '../../../../lib/server/softbet';

export const dynamic = 'force-dynamic';

interface SoftbetGame {
  uuid: string;
  name: string;
  provider?: string;
  image_url?: string | null;
  image?: string | null;
  type?: string;
  category?: string;
  has_freespins?: boolean;
  is_mobile?: boolean;
}

type CasinoGameView = { id: string; name: string; provider: string; image: string | null; type: string; category: string };
let cachedGames: { games: CasinoGameView[]; until: number } | null = null;
let loadingGames: Promise<CasinoGameView[]> | null = null;

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams;
  const category = search.get('category') || '';
  const q = search.get('q') || '';
  const provider = search.get('provider') || '';
  const isDefault = !category && !q && !provider;
  if (isDefault && cachedGames && cachedGames.until > Date.now()) return NextResponse.json({ enabled: true, games: cachedGames.games }, { headers: { 'cache-control': 'public, max-age=120' } });
  try {
    if (isDefault && loadingGames) {
      const games = await loadingGames;
      return NextResponse.json({ enabled: true, games }, { headers: { 'cache-control': 'public, max-age=120' } });
    }
    const load = async () => {
      const items: SoftbetGame[] = [];
      for (let page = 1; page <= 100; page += 1) {
        const fields: Record<string, string> = { page: String(page), per_page: '100', sort: 'name', currency: 'EUR' };
        if (category && ['slots', 'table', 'live', 'other', 'bonus_buys'].includes(category)) fields.category = category;
        if (q) fields.q = q.slice(0, 80);
        if (provider) fields.provider = provider.slice(0, 80);
        const result = await softbetCall<{ items?: SoftbetGame[]; total?: number }>('GET', '/api/v1/games/catalog', fields);
        const batch = Array.isArray(result.items) ? result.items : [];
        items.push(...batch);
        if (!batch.length || items.length >= Number(result.total || 0)) break;
      }
      return items.map((game) => ({
        id: game.uuid,
        name: game.name,
        provider: game.provider || '',
        image: game.image_url || game.image || null,
        type: game.type || game.category || 'slots',
        category: game.category || game.type || 'slots',
      }));
    };
    if (isDefault) loadingGames = load();
    const games = isDefault ? await loadingGames! : await load();
    if (isDefault) cachedGames = { games, until: Date.now() + 10 * 60_000 };
    return NextResponse.json({ enabled: true, games }, { headers: { 'cache-control': 'public, max-age=120' } });
  } catch (error) {
    return NextResponse.json({ enabled: false, games: [], error: error instanceof Error ? error.message : 'Softbet indisponível.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  } finally {
    if (isDefault) loadingGames = null;
  }
}
