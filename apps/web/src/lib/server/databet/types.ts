// Tipos da API DATA.BET (subconjunto que usamos). Os nomes dos campos são os do schema GraphQL.

export type DatabetEventStatus =
  | 'ABANDONED'
  | 'CANCELLED'
  | 'CLOSED'
  | 'DELAYED'
  | 'ENDED'
  | 'LIVE'
  | 'NOT_STARTED'
  | 'SUSPENDED'
  | 'UNKNOWN';

export type DatabetMarketStatus = 'ACTIVE' | 'CANCELLED' | 'DEACTIVATED' | 'RESULTED' | 'SUSPENDED';

export interface DatabetPair {
  name: string;
  value: string;
}

export interface DatabetOdd {
  id: string;
  name: string;
  shortName?: string | null;
  value: string;
  isActive: boolean;
  status?: string | null;
  probability?: string | null;
}

export interface DatabetMarket {
  id: string;
  name: string;
  shortName?: string | null;
  typeId: number;
  status: DatabetMarketStatus | string;
  isMainLine?: boolean | null;
  priority?: number | null;
  specifiers?: DatabetPair[] | null;
  meta?: DatabetPair[] | null;
  odds: DatabetOdd[];
}

export interface DatabetSport {
  id: string;
  slug: string;
  name: string;
  type: string;
}

export interface DatabetTournament {
  id: string;
  name: string;
  slug?: string | null;
  logoPath?: string | null;
  countryCode?: string | null;
}

export interface DatabetCompetitor {
  id: string;
  name: string;
  type: string;
  homeAway: 'AWAY' | 'HOME' | 'UNKNOWN' | string;
  slug?: string | null;
  logoPath?: string | null;
}

export interface DatabetFixture {
  status: DatabetEventStatus;
  matchType?: string | null;
  title: string;
  startTime: string;
  liveCoverage?: boolean | null;
  score?: string | null;
  sportId?: string | null;
  sport: DatabetSport;
  tournament?: DatabetTournament | null;
  competitors: DatabetCompetitor[];
}

export interface DatabetSportEvent {
  id: string;
  slug?: string | null;
  marketsCount: number;
  updatedAt?: string | null;
  disabled?: boolean | null;
  betStop?: boolean | null;
  version?: string | null;
  availableWidgets?: string[] | null;
  liveCoverage?: boolean | null;
  fixture: DatabetFixture;
  markets?: DatabetMarket[] | null;
}

export interface DatabetSportEventList {
  count: number;
  sportEvents: DatabetSportEvent[];
}

export interface DatabetCategorizerItem {
  field?: string | null;
  value: string;
  name?: string | null;
  count: number;
  weight?: number | null;
  meta?: DatabetPair[] | null;
  reference?: {
    __typename: string;
    id?: string | null;
    slug?: string | null;
    name?: string | null;
    logo?: string | null;
  } | null;
  children?: DatabetCategorizerItem[] | null;
}

export interface DatabetEventInfo {
  id: string;
  sport?: string | null;
  /** Tipos de widget do jogo (GENIUS, BASIC_SCOREBOARD, GAMES_STATISTICS, H2H_STATISTICS, STREAM, PITCH_TRACKER…). */
  widgets?: { type: string; features?: { widgets?: string[] | null; layouts?: string[] | null; themes?: string[] | null } | null }[] | null;
}

export interface DatabetStreamInfo {
  /** Passo pedido antes do vídeo (ex.: "LOGIN"), ou null. */
  paywallStepRequired?: string | null;
  blocked?: boolean | null;
  streams: {
    id: string;
    locale?: string | null;
    priority?: number | null;
    /** HLS, IFRAME… */
    type: string;
    link?: string | null;
    allowFullscreen?: boolean | null;
  }[];
}
