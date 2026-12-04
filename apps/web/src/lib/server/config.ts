import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { hasDatabase, one, query } from './db';

// Configuração do site escolhida no admin (vale para todos os visitantes). Guardada na base de dados
// (app_settings, chave "site_config"), que sobrevive aos deploys; sem base de dados, num ficheiro.
export interface SiteConfig {
  /** Largura da coluna do boletim no PC quando mostra o minicampo (px). */
  trackerDesktopWidthPx?: number | null;
  /** Altura do minicampo no PC, ao lado do boletim (px); null = automática. */
  pitchDesktopHeightPx?: number | null;
  /** Altura do minicampo no telemóvel/tablet, na aba Minicampo (px); null = automática. */
  pitchMobileHeightPx?: number | null;
  /** Altura das estatísticas Genius no separador Estatísticas (px); null = 520. */
  statsHeightPx?: number | null;
  /** Modo percentagem do minicampo: zoom do campo (%), altura visível (% cortado em baixo) e corte em cima (%). */
  pitchScalePct?: number | null;
  pitchVisiblePct?: number | null;
  pitchCropTopPct?: number | null;
}

export const CONFIG_LIMITS = {
  trackerDesktopWidthPx: [240, 900],
  pitchDesktopHeightPx: [160, 900],
  pitchMobileHeightPx: [160, 900],
  statsHeightPx: [200, 1400],
  pitchScalePct: [50, 200],
  pitchVisiblePct: [30, 100],
  pitchCropTopPct: [0, 60],
} as const satisfies Record<keyof SiteConfig, readonly [number, number]>;

const KEYS = Object.keys(CONFIG_LIMITS) as (keyof SiteConfig)[];
const KEY = 'site_config';
const FILE = path.join(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || '/tmp/bet62-data', 'site-config.json');

const normalize = (saved: SiteConfig): SiteConfig => Object.fromEntries(KEYS.map((k) => [k, saved[k] ?? null]));

function readFile(): SiteConfig {
  try {
    return JSON.parse(readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
}

export async function readConfig(): Promise<SiteConfig> {
  if (hasDatabase()) {
    try {
      const row = await one<{ value: SiteConfig }>('SELECT value FROM app_settings WHERE key = $1', [KEY]);
      return normalize({ ...readFile(), ...(row?.value ?? {}) });
    } catch {
      // base de dados indisponível: usa o ficheiro
    }
  }
  return normalize(readFile());
}

export async function writeConfig(patch: SiteConfig): Promise<SiteConfig> {
  const next = normalize({ ...(await readConfig()), ...patch });
  if (hasDatabase()) {
    await query(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [KEY, JSON.stringify(next)],
    );
  } else {
    mkdirSync(path.dirname(FILE), { recursive: true });
    writeFileSync(FILE, JSON.stringify(next, null, 2));
  }
  return next;
}
