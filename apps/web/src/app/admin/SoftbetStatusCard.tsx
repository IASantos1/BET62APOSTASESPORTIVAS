'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, ExternalLink, Loader2, XCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

type State = { configured: boolean; eurUsdRateConfigured: boolean; testPlayerConfigured: boolean };

export function SoftbetStatusCard() {
  const [state, setState] = React.useState<State | null>(null);
  React.useEffect(() => {
    fetch('/api/health', { cache: 'no-store' }).then((response) => response.json()).then((data) => setState(data.softbet)).catch(() => setState({ configured: false, eurUsdRateConfigured: false, testPlayerConfigured: false }));
  }, []);
  const row = (label: string, value: boolean | undefined) => (
    <div className="flex items-center gap-2 text-sm">
      {value ? <CheckCircle2 size={16} className="text-emerald-400" /> : <XCircle size={16} className="text-amber-400" />}
      <span className="text-white/75">{label}</span>
      <span className={cn('ml-auto text-xs font-semibold', value ? 'text-emerald-400' : 'text-amber-400')}>{value ? 'configurado' : 'em falta'}</span>
    </div>
  );
  return (
    <section className="max-w-3xl rounded-xl border border-bet62-border bg-bet62-surface p-5">
      <h2 className="text-base font-bold">Softbet</h2>
      <p className="mt-1 text-sm text-white/55">Conexão de sportsbook, casino e carteira. Os segredos são mantidos no ambiente do servidor.</p>
      <div className="mt-5 space-y-3">
        {state ? <>{row('Chave e segredo da API', state.configured)}{row('Referência EUR/USD', state.eurUsdRateConfigured)}{row('Conta interna de teste da carteira', state.testPlayerConfigured)}</> : <p className="flex items-center gap-2 text-sm text-white/50"><Loader2 className="animate-spin" size={16} /> A verificar configuração…</p>}
      </div>
      <p className="mt-5 rounded-lg border border-bet62-border bg-bet62-bg p-3 text-xs leading-relaxed text-white/55">Complete a allowlist dos IPs, a origem HTTPS e a callback `/api/softbet/wallet` no painel Softbet. No Sportsbook Studio, ative o livro (Visão geral → Ativar), execute o teste da carteira e peça a entrada em produção. O sportsbook fica na página `/sportsbook`.</p>
      <Link href="https://softbet.io/docs/#quickstart" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-bet62-primary">Documentação oficial Softbet <ExternalLink size={14} /></Link>
    </section>
  );
}
