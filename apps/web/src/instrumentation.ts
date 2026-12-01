// O sportsbook e o casino usam as APIs e o iframe da Softbet sem processos de feed locais.
// Inicializa o esquema antes da primeira callback financeira para cumprir os timeouts do fornecedor.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.DATABASE_URL) return;
  const { query } = await import('./lib/server/db');
  try {
    await query('SELECT 1 AS ready');
  } catch (error) {
    console.error('[database startup]', error);
  }
}
