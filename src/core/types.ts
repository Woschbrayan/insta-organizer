// Tipos compartilhados entre painel, motor de execução e integração com o Instagram.

export interface AccountRef {
  /** @username normalizado (minúsculo, sem @). É a única chave de comparação. */
  username: string;
  fullName?: string;
  /** Foto de perfil (link do CDN do Instagram; pode expirar). */
  pic?: string;
  /** Na lista de seguidores: false quando o Instagram mostra "Seguir" (você não segue). */
  iFollow?: boolean;
  timestamp?: number;
}

export interface LikedPost {
  /** Link da publicação (chave). */
  url: string;
  thumb?: string;
  author?: string;
  timestamp?: number;
}

export type ListKind = 'followers' | 'following';

/** Uma lista lida diretamente da tela do Instagram. */
export interface CollectedList {
  items: AccountRef[];
  /** Total que o perfil mostra (ex.: "1.204 seguidores"). */
  total?: number;
  /** true quando a leitura chegou ao total do perfil. */
  complete: boolean;
  note?: string;
  at: number;
}

export interface CollectedLikes {
  items: LikedPost[];
  complete: boolean;
  note?: string;
  at: number;
}

/** Tudo o que a extensão já leu de uma conta. */
export interface Snapshot {
  account: string;
  followers?: CollectedList;
  following?: CollectedList;
  likes?: CollectedLikes;
}

export interface Comparison {
  /** Me seguem e eu não sigo → ação "Remover seguidor". */
  followersNotFollowedBack: AccountRef[];
  /** Eu sigo e não me seguem → ação "Deixar de seguir". */
  followingNotFollowingBack: AccountRef[];
  mutual: AccountRef[];
  protectedAccounts: string[];
  incomplete: boolean;
}

export type ActionType = 'removeFollower' | 'unfollow' | 'unlike';

export type ItemStatus =
  | 'pending'
  | 'in_progress'
  | 'done'
  | 'skipped'
  | 'failed'
  | 'unverified'
  | 'simulated';

export interface BatchItem {
  /** @username (ações de conta) ou link da publicação (curtidas). */
  target: string;
  status: ItemStatus;
  reason?: string;
  at?: number;
}

export type RunState = 'awaiting_confirmation' | 'running' | 'paused' | 'finished' | 'cancelled';

export interface Batch {
  id: string;
  account: string;
  action: ActionType;
  criterion: string;
  limit: number;
  startFrom?: string;
  simulation: boolean;
  items: BatchItem[];
  /** Ações efetivamente tentadas no Instagram (cliques). Nunca passa de `limit`. */
  attempts: number;
  state: RunState;
  pauseReason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface LogEntry {
  at: number;
  batchId: string;
  account: string;
  action: ActionType;
  target: string;
  result: ItemStatus;
  reason?: string;
  /** Próximo ponto de retomada depois desta ação. */
  nextResume?: string;
}

export interface Settings {
  simulation: boolean;
  /** Pausa mínima entre ações reais (ms). Não é usada para contornar bloqueios. */
  intervalMs: number;
  /** Tempo máximo para a página responder antes de pausar (ms). */
  timeoutMs: number;
  expectedAccount?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  simulation: true,
  intervalMs: 1500,
  timeoutMs: 15000,
};

export const ACTION_LABEL: Record<ActionType, string> = {
  removeFollower: 'Remover seguidor',
  unfollow: 'Deixar de seguir',
  unlike: 'Descurtir',
};

export const STATUS_LABEL: Record<ItemStatus, string> = {
  pending: 'Pendente',
  in_progress: 'Em andamento',
  done: 'Concluído',
  skipped: 'Ignorado',
  failed: 'Falhou',
  unverified: 'Resultado não verificado',
  simulated: 'Simulado',
};
