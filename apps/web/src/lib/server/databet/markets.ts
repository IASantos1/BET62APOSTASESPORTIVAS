// Mapeia os mercados da DATA.BET para o modelo do site (mercado → variante → seleção → { k, b }),
// reutilizando os ids canónicos que o quadro, o boletim e o motor de liquidação já conhecem:
//   1x2 → 1 · vencedor → 186 · dupla hipótese → 10 · ambas marcam → 29 · total → 18 (casa 19 / fora 20)
//   · ímpar/par → 26 · handicap → 16 · resultado exato → 45 · próximo golo → 8 · 1.ª parte (60/68/69/70/75).
// Os restantes mercados mantêm o id da DATA.BET (nome e seleções do próprio provedor).
import type { DatabetMarket, DatabetPair } from './types';

export type DatabetOutcome = { k: string; b?: number };
/** O mesmo formato usado em todo o site (compatível com BetbyMarkets/WhBoardMarkets). */
export type DatabetMarkets = Record<string, Record<string, Record<string, DatabetOutcome>>>;

export interface MappedMarkets {
  markets: DatabetMarkets;
  /** Nome de cada mercado (id canónico). */
  marketNames: Record<string, string>;
  /** Nome de cada seleção ("mercado|variante|seleção"). */
  outcomeNames: Record<string, string>;
  /** Total de mercados do evento (o quadro só traz os principais). */
  marketCount: number;
}

/**
 * typeId DATA.BET → id canónico do site. `odds` traduz os ids de seleção da DATA.BET para os ids do
 * motor (ex.: vencedor 1/2 → 4/5; total 1/2 → 12/13; ambas marcam 1/2 → 74/76).
 */
const CANON: Record<number, { id: string; odds?: Record<string, string> }> = {
  20: { id: '1' }, // 1x2
  1: { id: '186', odds: { '1': '4', '2': '5' } }, // vencedor (2 vias)
  208: { id: '10', odds: { '1': '9', '2': '10', '3': '11' } }, // dupla hipótese
  201: { id: '29', odds: { '1': '74', '2': '76' } }, // ambas as equipas marcam
  398: { id: '18', odds: { '1': '12', '2': '13' } }, // total
  399: { id: '19', odds: { '1': '12', '2': '13' } }, // total (casa)
  400: { id: '20', odds: { '1': '12', '2': '13' } }, // total (fora)
  239: { id: '26', odds: { '1': '70', '2': '72' } }, // ímpar/par
  240: { id: '16', odds: { '1': '1714', '2': '1715' } }, // handicap
  296: { id: '45' }, // resultado exato
  356: { id: '8' }, // próximo golo
  453: { id: '60' }, // 1.ª parte - 1x2
  445: { id: '68', odds: { '1': '12', '2': '13' } }, // 1.ª parte - total
  446: { id: '69', odds: { '1': '12', '2': '13' } }, // 1.ª parte - total casa
  447: { id: '70', odds: { '1': '12', '2': '13' } }, // 1.ª parte - total fora
  508: { id: '75', odds: { '1': '74', '2': '76' } }, // 1.ª parte - ambas marcam
};

/** Variante a partir dos especificadores ("total=2.5", "hcp=-1.0|halfnr=1"); vazio sem linhas. */
function variantOf(specifiers?: DatabetPair[] | null): string {
  if (!specifiers?.length) return '';
  return specifiers
    .filter((s) => s.name && s.value !== undefined && s.value !== null)
    .map((s) => `${s.name}=${s.value}`)
    .sort()
    .join('|');
}

/** Mercados de uma DATA.BET → modelo do site. `blockedAll` suspende tudo (evento com apostas paradas). */
export function mapMarkets(raw: DatabetMarket[], blockedAll = false): MappedMarkets {
  const markets: DatabetMarkets = {};
  const marketNames: Record<string, string> = {};
  const outcomeNames: Record<string, string> = {};
  let count = 0;
  for (const m of raw) {
    if (!m?.odds?.length) continue;
    count += 1;
    const canon = CANON[m.typeId];
    const marketId = canon?.id ?? m.id;
    const variant = variantOf(m.specifiers);
    marketNames[marketId] ??= m.name;
    const suspended = blockedAll || m.status !== 'ACTIVE';
    for (const o of m.odds) {
      if (!o?.id) continue;
      const price = Number(o.value);
      if (!Number.isFinite(price) || price <= 1) continue;
      const outcomeId = canon?.odds?.[o.id] ?? o.id;
      const blocked = suspended || !o.isActive;
      const variants = (markets[marketId] ??= {});
      const outcomes = (variants[variant] ??= {});
      outcomes[outcomeId] = blocked ? { k: o.value, b: 1 } : { k: o.value };
      outcomeNames[`${marketId}|${variant}|${outcomeId}`] = o.name;
    }
  }
  return { markets, marketNames, outcomeNames, marketCount: count };
}
