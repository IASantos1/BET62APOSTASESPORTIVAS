// Arranque do servidor (Next.js). O Next compila este módulo também para o runtime "edge": o import
// fica dentro do if (forma pedida pelo Next) e só traz o feed do DATA.BET, que não usa o PostgreSQL.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Feed ao vivo do DATA.BET no servidor (a cada 5 s): odds e suspensões para validar as apostas.
    const { startDatabetFeeds } = await import('./lib/server/databet/feed');
    startDatabetFeeds();
  }
}
