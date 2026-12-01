// O Next compila este módulo para mais de um runtime. Mantém o driver PostgreSQL
// fora do grafo de imports do instrumentation; as APIs inicializam o banco ao usar db.ts.
export async function register() {}
