// Arranque do servidor (Next.js): feed e liquidação da BETBY.
// O import fica dentro do if (forma pedida pelo Next): na compilação "edge" o bloco desaparece.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Liquidação automática pela BETBY a partir do servidor (se a BETBY não o bloquear).
    const { startServerMirror } = await import('./lib/server/mirror');
    startServerMirror();
    // Feed da BETBY no servidor (validação das apostas: odd atual, suspensões, golos).
    const { startBetbyFeeds } = await import('./lib/server/betby-feed');
    startBetbyFeeds();
  }
}
