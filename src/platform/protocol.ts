// Mensagens trocadas entre o painel lateral e o content script do Instagram.
// Não há chamadas a endpoints privados: o content script só lê e aciona
// controles visíveis na sessão que o próprio usuário já abriu.

export type ContentRequest =
  | { type: 'ping' }
  | { type: 'profileCounts' }
  | { type: 'removeFollower'; username: string; simulation: boolean }
  | { type: 'unfollow'; username: string; simulation: boolean }
  | { type: 'unlike'; url: string; simulation: boolean }
  | { type: 'check'; action: 'removeFollower' | 'unfollow' | 'unlike'; target: string }
  | { type: 'collectList'; kind: 'followers' | 'following'; max: number }
  | { type: 'collectLikes'; max: number }
  | { type: 'stopCollect' };

/** Progresso enviado pelo content script ao painel durante uma leitura. */
export interface CollectProgress {
  type: 'collectProgress';
  kind: 'followers' | 'following' | 'likes';
  count: number;
  total?: number;
}

export interface PingResponse {
  account: string | null;
  session: string;
  url: string;
  blocked?: string;
}

export interface ActionResponse {
  status: 'done' | 'skipped' | 'failed' | 'unverified' | 'simulated';
  clicked: boolean;
  reason?: string;
  blocked?: string;
  /** O content script precisa que a aba abra esta URL antes de tentar de novo. */
  needsNavigation?: string;
}

export interface CheckResponse {
  /** true = a ação já está feita; false = ainda não; null = não deu para saber. */
  alreadyDone: boolean | null;
  reason?: string;
  needsNavigation?: string;
  blocked?: string;
}

export interface CountsResponse {
  followers?: number;
  following?: number;
}

export interface CollectListResponse {
  items: { username: string; fullName?: string; pic?: string; iFollow?: boolean }[];
  total?: number;
  complete: boolean;
  stopped?: boolean;
  reason?: string;
  blocked?: string;
  needsNavigation?: string;
}

export interface CollectLikesResponse {
  items: { url: string; thumb?: string }[];
  complete: boolean;
  stopped?: boolean;
  reason?: string;
  blocked?: string;
  needsNavigation?: string;
}
