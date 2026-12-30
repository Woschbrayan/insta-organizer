// Ponte entre o painel lateral e a aba do Instagram (via content script).
import type { ActionType } from '../core/types';
import type { ExecResult, PageContext, RunnerDeps, VerifyResult } from '../core/batch';
import type { ActionResponse, CheckResponse, CollectLikesResponse, CollectListResponse, ContentRequest, CountsResponse, PingResponse } from './protocol';

const hasChrome = typeof chrome !== 'undefined' && !!chrome.tabs;
const IG = 'https://www.instagram.com/';

export const OFFICIAL_SCREENS = {
  followers: (me: string) => `${IG}${me}/followers/`,
  following: (me: string) => `${IG}${me}/following/`,
  likes: () => `${IG}your_activity/interactions/likes/`,
  download: () => 'https://accountscenter.instagram.com/info_and_permissions/dyi/',
};

export async function findInstagramTab(): Promise<chrome.tabs.Tab | null> {
  if (!hasChrome) return null;
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true, url: `${IG}*` });
  if (active) return active;
  const all = await chrome.tabs.query({ url: `${IG}*` });
  return all[0] ?? null;
}

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
}

export async function sendToTab<T>(tabId: number, msg: ContentRequest, timeoutMs = 30000): Promise<T> {
  return withTimeout(chrome.tabs.sendMessage(tabId, msg) as Promise<T>, timeoutMs, 'A aba do Instagram não respondeu a tempo.');
}

export async function ping(tabId: number): Promise<PingResponse | null> {
  try {
    return await sendToTab<PingResponse>(tabId, { type: 'ping' }, 3000);
  } catch {
    return null;
  }
}

/** Abre uma URL na aba e espera o content script responder com a nova carga. */
export async function navigate(tabId: number, url: string, timeoutMs: number): Promise<PingResponse | null> {
  const before = await ping(tabId);
  await chrome.tabs.update(tabId, { url });
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 300));
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return null;
    if (tab.status !== 'complete') continue;
    const p = await ping(tabId);
    if (p && p.session !== before?.session && p.account) return p;
    if (p?.blocked) return p;
  }
  return null;
}

export async function openOfficial(url: string) {
  if (hasChrome) await chrome.tabs.create({ url });
  else window.open(url, '_blank', 'noopener');
}

export async function profileCounts(tabId: number): Promise<CountsResponse> {
  try {
    return await sendToTab<CountsResponse>(tabId, { type: 'profileCounts' }, 3000);
  } catch {
    return {};
  }
}

const LONG = 60 * 60 * 1000;

/** Executa uma leitura; se o content script pedir outra tela, abre e tenta de novo. */
async function withPage<T extends { needsNavigation?: string; blocked?: string }>(tabId: number, msg: ContentRequest, timeoutMs: number): Promise<T> {
  let res = await sendToTab<T>(tabId, msg, LONG);
  if (res.needsNavigation) {
    const p = await navigate(tabId, res.needsNavigation, timeoutMs);
    if (!p) return { ...res, needsNavigation: undefined, blocked: 'A página do Instagram não carregou a tempo.' };
    if (p.blocked) return { ...res, needsNavigation: undefined, blocked: p.blocked };
    res = await sendToTab<T>(tabId, msg, LONG);
    if (res.needsNavigation) return { ...res, needsNavigation: undefined, blocked: 'Não consegui abrir a tela necessária no Instagram.' };
  }
  return res;
}

export function collectList(tabId: number, kind: 'followers' | 'following', timeoutMs: number, max = 50000) {
  return withPage<CollectListResponse>(tabId, { type: 'collectList', kind, max }, timeoutMs);
}

export function collectLikes(tabId: number, timeoutMs: number, max = 5000) {
  return withPage<CollectLikesResponse>(tabId, { type: 'collectLikes', max }, timeoutMs);
}

export async function stopCollect(tabId: number) {
  await sendToTab(tabId, { type: 'stopCollect' }, 3000).catch(() => undefined);
}

/** Dependências reais do motor de lotes, ligadas à aba do Instagram. */
export function instagramRunnerDeps(opts: { timeoutMs: number; intervalMs: number }): Omit<RunnerDeps, 'save' | 'onUpdate'> {
  let tabId: number | null = null;
  const tab = async () => {
    if (tabId != null) {
      const t = await chrome.tabs.get(tabId).catch(() => null);
      if (t) return tabId;
    }
    const t = await findInstagramTab();
    tabId = t?.id ?? null;
    if (tabId == null) throw new Error('Nenhuma aba do Instagram aberta.');
    return tabId;
  };

  const actionMsg = (action: ActionType, target: string, simulation: boolean): ContentRequest =>
    action === 'unlike' ? { type: 'unlike', url: target, simulation } : { type: action, username: target, simulation };

  async function withNavigation<T extends { needsNavigation?: string; blocked?: string }>(
    run: (id: number) => Promise<T>,
  ): Promise<T> {
    const id = await tab();
    let res = await run(id);
    if (res.needsNavigation) {
      const p = await navigate(id, res.needsNavigation, opts.timeoutMs);
      if (!p) return { ...res, needsNavigation: undefined, blocked: 'A página do Instagram parou de carregar.' };
      if (p.blocked) return { ...res, needsNavigation: undefined, blocked: p.blocked };
      res = await run(id);
      if (res.needsNavigation) return { ...res, needsNavigation: undefined, blocked: 'Não consegui abrir a tela necessária no Instagram.' };
    }
    return res;
  }

  return {
    intervalMs: opts.intervalMs,
    delay: (ms) => new Promise((r) => setTimeout(r, ms)),
    async getContext(): Promise<PageContext> {
      const p = await ping(await tab());
      return { account: p?.account ?? null, session: p?.session ?? null };
    },
    async prepare() {
      try {
        const p = await ping(await tab());
        if (!p) return { ok: false, reason: 'O Instagram aberto não respondeu. Recarregue a aba do Instagram e tente de novo.' };
        if (p.blocked) return { ok: false, reason: p.blocked };
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: (err as Error).message };
      }
    },
    async execute(action, target, simulation): Promise<ExecResult> {
      const res = await withNavigation((id) => sendToTab<ActionResponse>(id, actionMsg(action, target, simulation), opts.timeoutMs * 3));
      return { status: res.status, clicked: res.clicked, reason: res.reason, blocked: res.blocked };
    },
    async verify(action, target): Promise<VerifyResult> {
      const res = await withNavigation((id) => sendToTab<CheckResponse>(id, { type: 'check', action, target }, opts.timeoutMs * 2));
      return { alreadyDone: res.blocked ? null : res.alreadyDone, reason: res.blocked ?? res.reason };
    },
  };
}

/** Executor fictício para o modo de demonstração (sem aba do Instagram). */
export function demoRunnerDeps(account: string): Omit<RunnerDeps, 'save' | 'onUpdate'> {
  return {
    async getContext() {
      return { account, session: 'demo' };
    },
    async execute() {
      await new Promise((r) => setTimeout(r, 250));
      return { status: 'simulated', clicked: false, reason: 'Modo demonstração: nenhum clique feito.' };
    },
    async verify() {
      return { alreadyDone: null, reason: 'Modo demonstração.' };
    },
  };
}
