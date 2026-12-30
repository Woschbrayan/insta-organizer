// Content script: roda só em https://www.instagram.com/* na sessão já aberta.
// Lê a tela e aciona apenas controles visíveis (os mesmos que você clicaria).
// Não usa endpoints privados, não lê cookies nem credenciais.
// Quando não consegue confirmar algo com segurança, devolve "ignorado" ou
// "não verificado" em vez de arriscar.

import type { ActionResponse, CheckResponse, CollectLikesResponse, CollectListResponse, CollectProgress, ContentRequest, CountsResponse, PingResponse } from '../platform/protocol';

const SESSION = Math.random().toString(36).slice(2) + Date.now().toString(36);

const TXT = {
  remove: /^(remover|remove)$/i,
  removed: /^(removido|removed)$/i,
  following: /^(seguindo|following)$/i,
  follow: /^(seguir|follow|seguir de volta|follow back)$/i,
  requested: /^(solicitado|requested)$/i,
  unfollowConfirm: /^(deixar de seguir|unfollow)$/i,
  noResults: /(nenhum resultado|no results found|nenhuma conta encontrada)/i,
  followersTitle: /^(seguidores|followers)$/i,
  followingTitle: /^(seguindo|following)$/i,
  profileLink: /^(perfil|profile)$/i,
  like: /^(curtir|like)$/i,
  unlike: /^(descurtir|unlike)$/i,
};

const BLOCK_PATTERNS: [RegExp, string][] = [
  [/tente novamente mais tarde|try again later/i, 'O Instagram pediu para tentar mais tarde (limite de ações).'],
  [/a[cç][aã]o bloqueada|action blocked/i, 'O Instagram bloqueou a ação temporariamente.'],
  [/restringimos determinad|we restrict certain activity/i, 'O Instagram restringiu temporariamente algumas atividades.'],
  [/confirme que [eé] voc[eê]|confirm it'?s you|help us confirm/i, 'O Instagram pediu para confirmar que é você.'],
  [/suspeita|suspicious activity/i, 'O Instagram indicou atividade suspeita e pediu revisão.'],
];

// ---------- utilitários de DOM ----------

const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

function clickables(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('button, div[role="button"], a[role="button"]')];
}

function findByText(root: ParentNode, re: RegExp): HTMLElement | undefined {
  return clickables(root).find((b) => re.test(text(b)) && isVisible(b));
}

function isVisible(el: Element): boolean {
  const r = (el as HTMLElement).getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/** Espera uma condição ficar verdadeira observando a página, sem espera fixa. */
function waitFor<T>(fn: () => T | null | undefined | false, timeout = 8000): Promise<T | null> {
  return new Promise((resolve) => {
    const first = fn();
    if (first) return resolve(first);
    let done = false;
    const finish = (v: T | null) => {
      if (done) return;
      done = true;
      obs.disconnect();
      clearInterval(iv);
      clearTimeout(to);
      resolve(v);
    };
    const check = () => {
      const v = fn();
      if (v) finish(v);
      else {
        const b = detectBlock();
        if (b) finish(null);
      }
    };
    const obs = new MutationObserver(check);
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
    const iv = setInterval(check, 150);
    const to = setTimeout(() => finish(null), timeout);
  });
}

function detectBlock(): string | undefined {
  const path = location.pathname;
  if (path.startsWith('/challenge')) return 'O Instagram pediu uma verificação de segurança.';
  if (path.startsWith('/accounts/login')) return 'A sessão do Instagram não está conectada.';
  const dialogs = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')];
  const scope = dialogs.length ? dialogs.map(text).join(' ') : '';
  for (const [re, msg] of BLOCK_PATTERNS) if (re.test(scope)) return msg;
  return undefined;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

// ---------- conta ativa ----------

function activeAccount(): string | null {
  // Link "Perfil" da navegação lateral/inferior aponta para /seu_usuario/.
  const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')];
  for (const a of links) {
    if (TXT.profileLink.test(text(a)) || TXT.profileLink.test(a.getAttribute('aria-label') ?? '')) {
      const m = a.getAttribute('href')!.match(/^\/([A-Za-z0-9._]{1,30})\/?$/);
      if (m) return m[1].toLowerCase();
    }
  }
  return null;
}

// ---------- diálogos de seguidores / seguindo ----------

type ListDialog = 'followers' | 'following';

function listDialog(kind: ListDialog): HTMLElement | null {
  const re = kind === 'followers' ? TXT.followersTitle : TXT.followingTitle;
  for (const d of document.querySelectorAll<HTMLElement>('[role="dialog"]')) {
    const heading = [...d.querySelectorAll('h1, h2, div[role="heading"], span')].find((h) => re.test(text(h)));
    if (heading && d.querySelector('input')) return d;
  }
  return null;
}

async function closeDialogs() {
  for (let i = 0; i < 3 && document.querySelector('[role="dialog"]'); i++) {
    const close = [...document.querySelectorAll<HTMLElement>('[role="dialog"] svg[aria-label]')].find((s) =>
      /^(fechar|close)$/i.test(s.getAttribute('aria-label') ?? ''),
    );
    const btn = close?.closest<HTMLElement>('button, div[role="button"]');
    if (btn) btn.click();
    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await waitFor(() => !document.querySelector('[role="dialog"]'), 2000);
  }
}

async function openListDialog(kind: ListDialog, me: string): Promise<{ dialog?: HTMLElement; needsNavigation?: string; reason?: string }> {
  const existing = listDialog(kind);
  if (existing) return { dialog: existing };
  await closeDialogs();
  const link = document.querySelector<HTMLAnchorElement>(`a[href="/${me}/${kind}/"], a[href="/${me}/${kind}"]`);
  if (!link) return { needsNavigation: `https://www.instagram.com/${me}/` };
  link.click();
  const dialog = await waitFor(() => listDialog(kind), 8000);
  if (!dialog) return { reason: 'A lista não abriu a tempo.' };
  return { dialog };
}

/** Pesquisa o @ exato no diálogo e devolve a linha correspondente (ou null se não estiver na lista). */
async function findRow(dialog: HTMLElement, username: string): Promise<{ row: HTMLElement | null; certain: boolean }> {
  const input = dialog.querySelector<HTMLInputElement>('input');
  if (!input) return { row: null, certain: false };
  input.focus();
  setInputValue(input, '');
  // Evita ler um "Nenhum resultado" que sobrou da pesquisa anterior.
  await waitFor(() => !TXT.noResults.test(text(dialog)), 3000);
  setInputValue(input, username);
  const selector = `a[href="/${username}/"], a[href="/${username}"]`;
  let noResultsSince = 0;
  const result = await waitFor(() => {
    const link = [...dialog.querySelectorAll<HTMLAnchorElement>(selector)].find(
      (a) => text(a).toLowerCase() === username || a.querySelector('img'),
    );
    if (link) {
      // Sobe até a linha que contém o botão de ação.
      let el: HTMLElement | null = link;
      while (el && el !== dialog && clickables(el).filter((b) => !b.contains(link)).length === 0) el = el.parentElement;
      return el && el !== dialog ? { row: el } : null;
    }
    // "Nenhum resultado" só vale se continuar na tela por um instante.
    if (TXT.noResults.test(text(dialog))) {
      noResultsSince ||= Date.now();
      if (Date.now() - noResultsSince > 700) return { row: null };
    } else noResultsSince = 0;
    return null;
  }, 8000);
  if (!result) return { row: null, certain: false };
  return { row: result.row, certain: true };
}

// ---------- ações ----------

async function confirmIn(re: RegExp): Promise<boolean> {
  const btn = await waitFor(() => {
    const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].reverse();
    for (const d of dialogs) {
      const b = findByText(d, re);
      if (b) return b;
    }
    return null;
  }, 5000);
  if (!btn) return false;
  btn.click();
  return true;
}

async function removeFollower(username: string, simulation: boolean): Promise<ActionResponse> {
  const me = activeAccount();
  if (!me) return { status: 'failed', clicked: false, reason: 'Conta ativa não identificada.', blocked: 'Não consegui identificar a conta ativa.' };
  const open = await openListDialog('followers', me);
  if (open.needsNavigation) return { status: 'skipped', clicked: false, needsNavigation: open.needsNavigation };
  if (!open.dialog) return { status: 'failed', clicked: false, reason: open.reason, blocked: detectBlock() ?? 'O Instagram parou de carregar a lista de seguidores.' };

  const { row, certain } = await findRow(open.dialog, username);
  if (!certain) return { status: 'skipped', clicked: false, reason: 'A pesquisa não terminou; resultado ambíguo.', blocked: detectBlock() };
  if (!row) return { status: 'skipped', clicked: false, reason: 'O @ não consta mais entre seus seguidores.' };

  const removeBtn = findByText(row, TXT.remove);
  if (!removeBtn) return { status: 'skipped', clicked: false, reason: 'Botão "Remover" não encontrado na linha.' };
  // Seguidores que você não segue mostram um "Seguir" ao lado do nome.
  const followMarker = findByText(row, TXT.follow);
  const followingMarker = findByText(row, TXT.following);
  if (followingMarker || !followMarker) {
    return { status: 'skipped', clicked: false, reason: 'A interface não indica com clareza que você não segue este perfil.' };
  }
  if (simulation) return { status: 'simulated', clicked: false, reason: 'Verificado: consta como seguidor e você não segue. Nenhum clique feito.' };

  removeBtn.click();
  const confirmed = await confirmIn(TXT.remove);
  if (!confirmed) {
    const b = detectBlock();
    return { status: 'failed', clicked: true, reason: 'A confirmação "Remover" não apareceu.', blocked: b };
  }
  const ok = await waitFor(() => !row.isConnected || !!findByText(row, TXT.removed) || !findByText(row, TXT.remove), 8000);
  const blocked = detectBlock();
  if (blocked) return { status: 'unverified', clicked: true, reason: blocked, blocked };
  return ok
    ? { status: 'done', clicked: true, reason: 'O Instagram marcou como removido.' }
    : { status: 'unverified', clicked: true, reason: 'Sem indicação clara de que a remoção terminou.' };
}

async function unfollow(username: string, simulation: boolean): Promise<ActionResponse> {
  const me = activeAccount();
  if (!me) return { status: 'failed', clicked: false, reason: 'Conta ativa não identificada.', blocked: 'Não consegui identificar a conta ativa.' };

  // 1) Confere se a pessoa ainda NÃO te segue (estado atual, não a exportação).
  const fol = await openListDialog('followers', me);
  if (fol.needsNavigation) return { status: 'skipped', clicked: false, needsNavigation: fol.needsNavigation };
  if (!fol.dialog) return { status: 'failed', clicked: false, reason: fol.reason, blocked: detectBlock() ?? 'O Instagram parou de carregar a lista.' };
  const inFollowers = await findRow(fol.dialog, username);
  if (!inFollowers.certain) return { status: 'skipped', clicked: false, reason: 'Não deu para confirmar se o perfil te segue.', blocked: detectBlock() };
  if (inFollowers.row) return { status: 'skipped', clicked: false, reason: 'Este perfil agora te segue.' };

  // 2) Procura na lista "Seguindo".
  const ing = await openListDialog('following', me);
  if (ing.needsNavigation) return { status: 'skipped', clicked: false, needsNavigation: ing.needsNavigation };
  if (!ing.dialog) return { status: 'failed', clicked: false, reason: ing.reason, blocked: detectBlock() ?? 'O Instagram parou de carregar a lista.' };
  const { row, certain } = await findRow(ing.dialog, username);
  if (!certain) return { status: 'skipped', clicked: false, reason: 'A pesquisa não terminou; resultado ambíguo.', blocked: detectBlock() };
  if (!row) return { status: 'skipped', clicked: false, reason: 'Você já não segue este @.' };
  const followingBtn = findByText(row, TXT.following);
  if (!followingBtn) return { status: 'skipped', clicked: false, reason: 'Botão "Seguindo" não encontrado.' };
  if (simulation) return { status: 'simulated', clicked: false, reason: 'Verificado: você segue e ele não te segue. Nenhum clique feito.' };

  followingBtn.click();
  const confirmed = await confirmIn(TXT.unfollowConfirm);
  if (!confirmed) return { status: 'failed', clicked: true, reason: 'A confirmação "Deixar de seguir" não apareceu.', blocked: detectBlock() };
  const ok = await waitFor(() => !row.isConnected || !!findByText(row, TXT.follow), 8000);
  const blocked = detectBlock();
  if (blocked) return { status: 'unverified', clicked: true, reason: blocked, blocked };
  return ok
    ? { status: 'done', clicked: true, reason: 'O botão mudou para "Seguir".' }
    : { status: 'unverified', clicked: true, reason: 'Sem indicação clara de que deixou de seguir.' };
}

// ---------- curtidas ----------

function postCode(url: string): string | null {
  return url.match(/\/(p|reel|tv)\/([A-Za-z0-9_-]+)/)?.[2] ?? null;
}

/** Ícone de curtida principal da publicação (24px), ignorando os corações de comentários. */
function mainLikeIcon(): SVGElement | null {
  const icons = [...document.querySelectorAll<SVGElement>('main svg[aria-label], article svg[aria-label]')].filter((s) => {
    const label = s.getAttribute('aria-label') ?? '';
    const size = Number(s.getAttribute('height') ?? s.getBoundingClientRect().height);
    return (TXT.like.test(label) || TXT.unlike.test(label)) && size >= 20;
  });
  return icons[0] ?? null;
}

async function unlike(url: string, simulation: boolean): Promise<ActionResponse> {
  const code = postCode(url);
  if (!code || !location.pathname.includes(`/${code}`)) {
    return { status: 'skipped', clicked: false, needsNavigation: url };
  }
  const icon = await waitFor(() => mainLikeIcon(), 8000);
  if (!icon) return { status: 'skipped', clicked: false, reason: 'Botão de curtida não encontrado nesta publicação.', blocked: detectBlock() };
  if (TXT.like.test(icon.getAttribute('aria-label') ?? '')) return { status: 'skipped', clicked: false, reason: 'A publicação já não estava curtida.' };
  if (simulation) return { status: 'simulated', clicked: false, reason: 'Verificado: está curtida. Nenhum clique feito.' };
  const btn = icon.closest<HTMLElement>('button, div[role="button"], span[role="button"]') ?? (icon.parentElement as HTMLElement);
  btn.click();
  const ok = await waitFor(() => {
    const now = mainLikeIcon();
    return now && TXT.like.test(now.getAttribute('aria-label') ?? '');
  }, 6000);
  const blocked = detectBlock();
  if (blocked) return { status: 'unverified', clicked: true, reason: blocked, blocked };
  return ok ? { status: 'done', clicked: true, reason: 'O ícone voltou para "Curtir".' } : { status: 'unverified', clicked: true, reason: 'Sem confirmação visual.' };
}

// ---------- leitura das listas (coleta) ----------

let stopRequested = false;

function sendProgress(p: Omit<CollectProgress, 'type'>) {
  try {
    chrome.runtime.sendMessage({ type: 'collectProgress', ...p } satisfies CollectProgress).catch(() => undefined);
  } catch {
    /* painel fechado */
  }
}

/** Elemento rolável dentro do diálogo (a lista em si). */
function scrollerIn(root: HTMLElement): HTMLElement | null {
  const els = [root, ...root.querySelectorAll<HTMLElement>('div')];
  let best: HTMLElement | null = null;
  for (const el of els) {
    const st = getComputedStyle(el);
    if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 10) {
      if (!best || el.scrollHeight > best.scrollHeight) best = el;
    }
  }
  return best;
}

function rowOf(link: HTMLElement, stop: HTMLElement): HTMLElement | null {
  let el: HTMLElement | null = link;
  while (el && el !== stop && clickables(el).filter((b) => !b.contains(link)).length === 0) el = el.parentElement;
  return el && el !== stop ? el : null;
}

const PROFILE_HREF = /^\/([A-Za-z0-9._]{1,30})\/?$/;

const SUGGESTIONS = /^(sugest(õ|o)es para voc(ê|e)|suggested for you|sugest(õ|o)es)$/i;

function harvestRows(dialog: HTMLElement, me: string, into: Map<string, CollectListResponse['items'][number]>, kind: ListDialog) {
  // Tudo abaixo de "Sugestões para você" não faz parte da lista.
  const suggestions = [...dialog.querySelectorAll<HTMLElement>('h1, h2, h3, h4, span, div')].find((el) => el.children.length <= 1 && SUGGESTIONS.test(text(el)));
  for (const a of dialog.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')) {
    if (suggestions && suggestions.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) continue;
    const m = a.getAttribute('href')!.match(PROFILE_HREF);
    if (!m) continue;
    const username = m[1].toLowerCase();
    if (username === me || into.has(username)) continue;
    const row = rowOf(a, dialog);
    if (!row) continue;
    const img = row.querySelector<HTMLImageElement>('img');
    // Nome de exibição: o texto da linha que não é o @ nem um botão.
    const buttonTexts = new Set(clickables(row).map(text));
    const spans = [...row.querySelectorAll('span')].map(text).filter((t) => t && t !== username && t !== '·' && !buttonTexts.has(t) && !TXT.follow.test(t) && !TXT.following.test(t) && !TXT.remove.test(t));
    const item: CollectListResponse['items'][number] = { username, fullName: spans.find((t) => t.toLowerCase() !== username), pic: img?.src };
    if (kind === 'followers') {
      // Na sua lista de seguidores, quem você não segue aparece com "Seguir".
      item.iFollow = !findByText(row, TXT.follow);
    } else {
      item.iFollow = true;
    }
    into.set(username, item);
  }
}

async function collectList(kind: ListDialog, max: number): Promise<CollectListResponse> {
  stopRequested = false;
  const me = activeAccount();
  if (!me) return { items: [], complete: false, blocked: 'Não identifiquei a conta conectada no Instagram.' };
  if (!new RegExp(`^/${me}/?$`, 'i').test(location.pathname) && !listDialog(kind)) {
    return { items: [], complete: false, needsNavigation: `https://www.instagram.com/${me}/` };
  }
  const total = profileCounts()[kind];
  const open = await openListDialog(kind, me);
  if (open.needsNavigation) return { items: [], complete: false, needsNavigation: open.needsNavigation };
  if (!open.dialog) return { items: [], complete: false, blocked: detectBlock() ?? 'A lista não abriu no Instagram.' };
  const dialog = open.dialog;

  const found = new Map<string, CollectListResponse['items'][number]>();
  await waitFor(() => dialog.querySelector('a[href^="/"] img'), 10000);
  let stale = 0;
  while (true) {
    harvestRows(dialog, me, found, kind);
    sendProgress({ kind, count: found.size, total });
    const blocked = detectBlock();
    if (blocked) return { items: [...found.values()], total, complete: false, blocked };
    if (stopRequested) return { items: [...found.values()], total, complete: false, stopped: true };
    if (found.size >= max) return { items: [...found.values()], total, complete: total !== undefined && found.size >= total, reason: `Leitura limitada a ${max}.` };
    if (total !== undefined && found.size >= total) break;

    const scroller = scrollerIn(dialog);
    if (!scroller) break;
    const before = found.size;
    const linksBefore = dialog.querySelectorAll('a[href^="/"]').length;
    scroller.scrollTop = scroller.scrollHeight;
    // Espera o Instagram carregar mais linhas (sem espera fixa).
    const grew = await waitFor(() => dialog.querySelectorAll('a[href^="/"]').length > linksBefore, 7000);
    harvestRows(dialog, me, found, kind);
    stale = grew || found.size > before ? 0 : stale + 1;
    if (stale >= 3) break;
  }
  const complete = total === undefined ? true : found.size >= total;
  return {
    items: [...found.values()],
    total,
    complete,
    reason: complete ? undefined : `O Instagram mostrou ${found.size} de ${total}. Algumas contas podem não aparecer na lista.`,
  };
}

async function collectLikes(max: number): Promise<CollectLikesResponse> {
  stopRequested = false;
  if (!location.pathname.startsWith('/your_activity/interactions/likes')) {
    return { items: [], complete: false, needsNavigation: 'https://www.instagram.com/your_activity/interactions/likes/' };
  }
  const found = new Map<string, { url: string; thumb?: string }>();
  await waitFor(() => document.querySelector('a[href*="/p/"], a[href*="/reel/"], img[src*="cdninstagram"], div[role="button"] img'), 12000);
  let stale = 0;
  const harvest = () => {
    // Na tela "Sua atividade" cada miniatura leva à publicação; algumas versões usam link, outras só a imagem.
    for (const a of document.querySelectorAll<HTMLAnchorElement>('main a[href*="/p/"], main a[href*="/reel/"]')) {
      const code = postCode(a.href);
      if (!code) continue;
      const url = `https://www.instagram.com/${a.href.includes('/reel/') ? 'reel' : 'p'}/${code}/`;
      if (!found.has(url)) found.set(url, { url, thumb: a.querySelector('img')?.src });
    }
  };
  while (true) {
    harvest();
    sendProgress({ kind: 'likes', count: found.size });
    const blocked = detectBlock();
    if (blocked) return { items: [...found.values()], complete: false, blocked };
    if (stopRequested) return { items: [...found.values()], complete: false, stopped: true };
    if (found.size >= max) return { items: [...found.values()], complete: false, reason: `Leitura limitada a ${max}.` };
    const before = found.size;
    const scroller = scrollerIn(document.querySelector('main') ?? document.body) ?? (document.scrollingElement as HTMLElement);
    scroller.scrollTop = scroller.scrollHeight;
    const grew = await waitFor(() => {
      harvest();
      return found.size > before;
    }, 7000);
    stale = grew ? 0 : stale + 1;
    if (stale >= 3) break;
  }
  if (found.size === 0) {
    return { items: [], complete: false, reason: 'Não encontrei publicações nesta tela. Se as curtidas aparecem na tela do Instagram, ela pode ter mudado de formato: use "Abrir no Instagram".' };
  }
  return { items: [...found.values()], complete: true };
}

// ---------- verificação (retomada) ----------

async function check(action: 'removeFollower' | 'unfollow' | 'unlike', target: string): Promise<CheckResponse> {
  const blocked = detectBlock();
  if (blocked) return { alreadyDone: null, blocked };
  if (action === 'unlike') {
    const code = postCode(target);
    if (!code || !location.pathname.includes(`/${code}`)) return { alreadyDone: null, needsNavigation: target };
    const icon = await waitFor(() => mainLikeIcon(), 8000);
    if (!icon) return { alreadyDone: null, reason: 'Não encontrei o botão de curtida.' };
    return { alreadyDone: TXT.like.test(icon.getAttribute('aria-label') ?? '') };
  }
  const me = activeAccount();
  if (!me) return { alreadyDone: null, reason: 'Conta ativa não identificada.' };
  const kind: ListDialog = action === 'removeFollower' ? 'followers' : 'following';
  const open = await openListDialog(kind, me);
  if (open.needsNavigation) return { alreadyDone: null, needsNavigation: open.needsNavigation };
  if (!open.dialog) return { alreadyDone: null, reason: open.reason };
  const { row, certain } = await findRow(open.dialog, target);
  if (!certain) return { alreadyDone: null, reason: 'Pesquisa sem resposta clara.' };
  if (!row) return { alreadyDone: true };
  if (action === 'removeFollower' && findByText(row, TXT.removed)) return { alreadyDone: true };
  if (action === 'unfollow' && findByText(row, TXT.follow) && !findByText(row, TXT.following)) return { alreadyDone: true };
  return { alreadyDone: false };
}

// ---------- contadores do perfil ----------

function parseCount(s: string): number | undefined {
  const t = s.toLowerCase().replace(/\s/g, '');
  const m = t.match(/([\d.,]+)(mil|k|mi|m)?/);
  if (!m) return undefined;
  if (m[2]) {
    const n = Number(m[1].replace(',', '.'));
    return Math.round(n * (m[2] === 'mil' || m[2] === 'k' ? 1e3 : 1e6));
  }
  return Number(m[1].replace(/[.,]/g, ''));
}

function profileCounts(): CountsResponse {
  const me = activeAccount();
  if (!me) return {};
  const read = (kind: ListDialog) => {
    const a = document.querySelector<HTMLAnchorElement>(`a[href="/${me}/${kind}/"]`);
    if (!a) return undefined;
    const titled = a.querySelector('[title]')?.getAttribute('title');
    return parseCount(titled ?? text(a));
  };
  return { followers: read('followers'), following: read('following') };
}

// ---------- roteador ----------

chrome.runtime.onMessage.addListener((msg: ContentRequest, _sender, sendResponse) => {
  const reply = (p: Promise<unknown> | unknown) => {
    Promise.resolve(p)
      .then(sendResponse)
      .catch((err: Error) => sendResponse({ status: 'failed', clicked: false, reason: err.message, alreadyDone: null }));
  };
  switch (msg.type) {
    case 'ping':
      reply({ account: activeAccount(), session: SESSION, url: location.href, blocked: detectBlock() } satisfies PingResponse);
      break;
    case 'profileCounts':
      reply(profileCounts());
      break;
    case 'removeFollower':
      reply(removeFollower(msg.username, msg.simulation));
      break;
    case 'unfollow':
      reply(unfollow(msg.username, msg.simulation));
      break;
    case 'unlike':
      reply(unlike(msg.url, msg.simulation));
      break;
    case 'check':
      reply(check(msg.action, msg.target));
      break;
    case 'collectList':
      reply(collectList(msg.kind, msg.max));
      break;
    case 'collectLikes':
      reply(collectLikes(msg.max));
      break;
    case 'stopCollect':
      stopRequested = true;
      reply({ ok: true });
      break;
    default:
      return false;
  }
  return true; // resposta assíncrona
});
