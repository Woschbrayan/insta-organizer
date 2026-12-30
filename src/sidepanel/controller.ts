// Estado e regras do painel lateral. Os dados vêm da leitura ao vivo do Instagram aberto.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AccountRef, ActionType, Batch, LogEntry, Settings, Snapshot } from '../core/types';
import { ACTION_LABEL, DEFAULT_SETTINGS } from '../core/types';
import { compareLists, searchAccounts } from '../core/compare';
import { BatchRunner, countBatch, planBatch, previewTargets, type RunnerDeps } from '../core/batch';
import { parseCommand, type Command } from '../core/commands';
import { normalizeUsername } from '../core/normalize';
import { DEMO_ACCOUNT, demoLikes, demoList } from '../core/demo';
import * as store from '../platform/storage';
import {
  collectLikes, collectList, demoRunnerDeps, findInstagramTab, instagramRunnerDeps, OFFICIAL_SCREENS, openOfficial, ping, profileCounts, stopCollect,
} from '../platform/instagramBridge';
import type { CollectProgress, CountsResponse } from '../platform/protocol';

/** Opções do menu lateral. */
export type View = 'followers' | 'following' | 'notFollowingMe' | 'iDontFollow' | 'likes' | 'agent' | 'run' | 'settings';
export type AccountView = 'followers' | 'following' | 'notFollowingMe' | 'iDontFollow';
export type CollectKind = 'followers' | 'following' | 'likes';

export const VIEW_META: Record<AccountView, { title: string; hint: string; empty: string; needs: CollectKind[] }> = {
  followers: { title: 'Seguidores', hint: 'Quem segue você', empty: 'Nenhum seguidor encontrado.', needs: ['followers'] },
  following: { title: 'Seguindo', hint: 'Quem você segue', empty: 'Você não segue ninguém.', needs: ['following'] },
  notFollowingMe: { title: 'Não me seguem de volta', hint: 'Você segue, mas eles não seguem você', empty: 'Todo mundo que você segue também te segue.', needs: ['followers', 'following'] },
  iDontFollow: { title: 'Eu não sigo de volta', hint: 'Seguem você, mas você não segue', empty: 'Você segue de volta todos os seus seguidores.', needs: ['followers'] },
};

export type ChatCard =
  | { kind: 'clarify'; options: { label: string; command: Command }[] }
  | { kind: 'examples' }
  | { kind: 'goto'; view: View; label: string };

export interface ChatMsg {
  id: number;
  role: 'user' | 'agent';
  text: string;
  card?: ChatCard;
}

export interface IgStatus {
  checked: boolean;
  tabId: number | null;
  account: string | null;
  blocked?: string;
  url?: string;
  counts?: CountsResponse;
}

export interface Collecting {
  kind: CollectKind;
  count: number;
  total?: number;
  queue: CollectKind[];
}

const COLLECT_LABEL: Record<CollectKind, string> = { followers: 'seguidores', following: 'seguindo', likes: 'curtidas' };
const ACTION_VIEW: Record<'removeFollower' | 'unfollow', AccountView> = { removeFollower: 'iDontFollow', unfollow: 'notFollowingMe' };
const COMMAND_VIEW: Record<string, AccountView> = {
  followersNotFollowedBack: 'iDontFollow',
  followingNotFollowingBack: 'notFollowingMe',
  mutual: 'followers',
};

let msgId = 1;
const agent = (text: string, card?: ChatCard): ChatMsg => ({ id: msgId++, role: 'agent', text, card });

export function useController() {
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>('followers');
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot>>({});
  const [protectedList, setProtected] = useState<string[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [likeSelection, setLikeSelection] = useState<string[]>([]);
  const [ig, setIg] = useState<IgStatus>({ checked: false, tabId: null, account: null });
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [selection, setSelection] = useState<Record<AccountView, string[]>>({ followers: [], following: [], notFollowingMe: [], iDontFollow: [] });
  const [collecting, setCollecting] = useState<Collecting | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const runnerRef = useRef<BatchRunner | null>(null);
  const protectedRef = useRef<string[]>([]);
  protectedRef.current = protectedList;
  const stopRef = useRef(false);

  const hasChrome = typeof chrome !== 'undefined' && !!chrome.tabs;
  const demoMode = !hasChrome;

  // ---------- carga inicial ----------
  useEffect(() => {
    store.loadAll().then((s) => {
      setSnapshots(s.snapshots ?? {});
      setProtected(s.protected);
      setSettings({ ...DEFAULT_SETTINGS, ...s.settings });
      if (s.batch?.state === 'running') {
        s.batch = { ...s.batch, state: 'paused', pauseReason: 'O painel foi fechado durante a execução. Os itens pendentes serão verificados antes de continuar.' };
        store.save('batch', s.batch);
      }
      setBatch(s.batch);
      setLog(s.log);
      setLikeSelection(s.likeSelection);
      setChat([agent('Olá! Eu leio as listas direto do Instagram aberto e executo só o que você aprovar. O que vamos ver?', { kind: 'examples' })]);
      setLoaded(true);
    });
  }, []);

  // ---------- conta ativa ----------
  const refreshIg = useCallback(async (): Promise<IgStatus> => {
    if (demoMode) {
      const s = { checked: true, tabId: null, account: DEMO_ACCOUNT };
      setIg(s);
      return s;
    }
    const t = await findInstagramTab();
    if (!t?.id) {
      const s = { checked: true, tabId: null, account: null };
      setIg(s);
      return s;
    }
    const p = await ping(t.id);
    const counts = p?.account ? await profileCounts(t.id) : undefined;
    const s: IgStatus = { checked: true, tabId: t.id, account: p?.account ?? null, blocked: p?.blocked, url: p?.url ?? t.url, counts };
    setIg((old) => ({ ...s, counts: counts && (counts.followers !== undefined || counts.following !== undefined) ? counts : old.account === s.account ? old.counts : undefined }));
    return s;
  }, [demoMode]);

  useEffect(() => {
    refreshIg();
    const iv = setInterval(() => {
      if (!runnerRef.current?.isRunning && !collectingRef.current) refreshIg();
    }, 5000);
    return () => clearInterval(iv);
  }, [refreshIg]);

  // Progresso enviado pelo content script.
  const collectingRef = useRef<Collecting | null>(null);
  collectingRef.current = collecting;
  useEffect(() => {
    if (!hasChrome) return;
    const onMsg = (m: CollectProgress) => {
      if (m?.type !== 'collectProgress') return;
      setCollecting((c) => (c && c.kind === m.kind ? { ...c, count: m.count, total: m.total ?? c.total } : c));
    };
    chrome.runtime.onMessage.addListener(onMsg);
    return () => chrome.runtime.onMessage.removeListener(onMsg);
  }, [hasChrome]);

  const account = ig.account;
  const snap: Snapshot | undefined = account ? snapshots[account] : undefined;

  const saveSnapshot = useCallback(async (acc: string, patch: Partial<Snapshot>) => {
    setSnapshots((all) => {
      const next = { ...all, [acc]: { ...(all[acc] ?? { account: acc }), ...patch, account: acc } };
      store.save('snapshots', next);
      return next;
    });
  }, []);

  // ---------- leitura no Instagram ----------
  const collect = useCallback(
    async (kinds: CollectKind[]) => {
      if (collectingRef.current || runnerRef.current?.isRunning) return;
      const s = await refreshIg();
      if (!s.account) {
        setNotice(s.tabId ? 'Não identifiquei sua conta. Deixe o Instagram aberto e conectado.' : 'Abra o Instagram em uma aba, já conectado, para eu poder ler.');
        return;
      }
      setNotice(null);
      stopRef.current = false;
      const acc = s.account;
      for (let i = 0; i < kinds.length; i++) {
        const kind = kinds[i];
        if (stopRef.current) break;
        setCollecting({ kind, count: 0, total: kind === 'likes' ? undefined : s.counts?.[kind], queue: kinds.slice(i + 1) });
        try {
          if (demoMode) {
            await new Promise((r) => setTimeout(r, 600));
            await saveSnapshot(acc, kind === 'likes' ? { likes: demoLikes() } : { [kind]: demoList(kind) });
            continue;
          }
          if (kind === 'likes') {
            const r = await collectLikes(s.tabId!, settings.timeoutMs);
            await saveSnapshot(acc, { likes: { items: r.items, complete: r.complete, note: r.blocked ?? r.reason, at: Date.now() } });
            if (r.blocked) setNotice(r.blocked);
            else if (r.reason && !r.items.length) setNotice(r.reason);
          } else {
            const r = await collectList(s.tabId!, kind, settings.timeoutMs);
            const items: AccountRef[] = r.items.map((x) => ({ ...x, username: normalizeUsername(x.username) ?? x.username }));
            const note = r.blocked ?? (r.stopped ? 'Leitura interrompida por você.' : r.reason);
            await saveSnapshot(acc, { [kind]: { items, total: r.total, complete: r.complete, note, at: Date.now() } });
            if (r.blocked) {
              setNotice(r.blocked);
              break;
            }
          }
        } catch (err) {
          setNotice(`A leitura parou: ${(err as Error).message}`);
          break;
        }
      }
      setCollecting(null);
      refreshIg();
    },
    [refreshIg, demoMode, saveSnapshot, settings.timeoutMs],
  );

  const stopCollecting = useCallback(async () => {
    stopRef.current = true;
    if (ig.tabId) await stopCollect(ig.tabId);
  }, [ig.tabId]);

  // ---------- listas derivadas ----------
  const lists = useMemo(() => {
    const followers = snap?.followers?.items;
    const following = snap?.following?.items;
    const prot = new Set(protectedList);
    let iDontFollow: AccountRef[] | null = null;
    let notFollowingMe: AccountRef[] | null = null;
    if (followers && following) {
      const c = compareLists(followers, following, protectedList);
      iDontFollow = c.followersNotFollowedBack;
      notFollowingMe = c.followingNotFollowingBack;
    } else if (followers) {
      // Sem a lista "Seguindo", usa o "Seguir" que o Instagram mostra em cada seguidor.
      iDontFollow = followers.filter((a) => a.iFollow === false && !prot.has(a.username));
    }
    return {
      followers: followers ?? null,
      following: following ?? null,
      iDontFollow,
      notFollowingMe,
    } as Record<AccountView, AccountRef[] | null>;
  }, [snap, protectedList]);

  const incomplete = (v: AccountView) => VIEW_META[v].needs.some((k) => k !== 'likes' && snap?.[k] && !snap[k]!.complete);

  const say = useCallback((m: ChatMsg) => setChat((c) => [...c, m]), []);

  // ---------- persistência ----------
  const persistBatch = useCallback(async (b: Batch | null, entry?: LogEntry) => {
    await store.save('batch', b);
    if (entry) {
      await store.appendLog(entry);
      setLog((l) => [...l, entry].slice(-5000));
    }
  }, []);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      store.save('settings', next);
      return next;
    });
  }, []);

  // ---------- proteção (sempre prevalece) ----------
  const setProtection = useCallback(
    async (usernames: string[], on: boolean) => {
      const norm = usernames.map((u) => normalizeUsername(u)).filter((u): u is string => !!u);
      const next = on ? [...new Set([...protectedRef.current, ...norm])] : protectedRef.current.filter((p) => !norm.includes(p));
      protectedRef.current = next;
      setProtected(next);
      await store.save('protected', next);
      if (on) {
        const live = runnerRef.current?.batch ?? batch;
        if (live && live.action !== 'unlike') {
          let changed = false;
          for (const it of live.items) {
            if (it.status === 'pending' && norm.includes(it.target)) {
              it.status = 'skipped';
              it.reason = 'Perfil protegido';
              changed = true;
            }
          }
          if (changed) {
            const copy = { ...live, items: [...live.items] };
            setBatch(copy);
            await store.save('batch', copy);
          }
        }
      }
      return norm;
    },
    [batch],
  );

  // ---------- lotes ----------
  const createBatch = useCallback(
    (action: ActionType, opts: { limit?: number; startFrom?: string } = {}): { ok: true; batch: Batch } | { ok: false; error: string } => {
      if (runnerRef.current?.isRunning) return { ok: false, error: 'Já existe um lote em execução. Pause ou espere terminar.' };
      if (collectingRef.current) return { ok: false, error: 'Espere a leitura terminar.' };
      if (!account) return { ok: false, error: 'Abra o Instagram em uma aba, já conectado.' };
      let candidates: string[];
      let criterion: string;
      if (action === 'unlike') {
        candidates = likeSelection;
        criterion = `Publicações marcadas (${likeSelection.length})`;
        if (!candidates.length) return { ok: false, error: 'Nenhuma publicação marcada. Marque em "Curtidas".' };
      } else {
        const v = ACTION_VIEW[action];
        const list = lists[v];
        if (!list) return { ok: false, error: `Primeiro leia ${VIEW_META[v].needs.map((k) => COLLECT_LABEL[k]).join(' e ')} no Instagram (em "${VIEW_META[v].title}").` };
        const sel = selection[v];
        candidates = sel.length ? list.map((a) => a.username).filter((u) => sel.includes(u)) : list.map((a) => a.username);
        criterion = `${VIEW_META[v].title}${sel.length ? ` · ${sel.length} selecionados` : ''}`;
        if (!candidates.length) return { ok: false, error: `A lista "${VIEW_META[v].title}" está vazia.` };
      }
      const limit = opts.limit ?? Math.min(candidates.length, action === 'unlike' ? candidates.length : 50);
      const r = planBatch({ account, action, criterion, candidates, protectedList: protectedRef.current, limit, startFrom: opts.startFrom, simulation: settings.simulation });
      if (!r.ok) return r;
      setBatch(r.batch);
      persistBatch(r.batch);
      return r;
    },
    [account, likeSelection, lists, selection, settings.simulation, persistBatch],
  );

  const runBatch = useCallback(
    async (b: Batch) => {
      if (!b.simulation && demoMode) {
        say(agent('Para executar de verdade, use a extensão no Chrome com o Instagram aberto.'));
        return;
      }
      const base = demoMode ? demoRunnerDeps(b.account) : instagramRunnerDeps({ timeoutMs: settings.timeoutMs, intervalMs: settings.intervalMs });
      const deps: RunnerDeps = {
        ...base,
        // Última barreira: um perfil protegido nunca chega ao Instagram.
        execute: async (action, target, simulation) => {
          if (action !== 'unlike' && protectedRef.current.includes(target)) return { status: 'skipped', clicked: false, reason: 'Perfil protegido' };
          return base.execute(action, target, simulation);
        },
        save: persistBatch,
        onUpdate: (nb) => setBatch(nb),
      };
      const runner = new BatchRunner(structuredClone(b), deps);
      runnerRef.current = runner;
      setView('run');
      const end = await runner.run();
      const c = countBatch(end);
      if (end.state === 'paused') say(agent(`Lote pausado: ${end.pauseReason}\nConcluídos: ${c.done} · faltam: ${c.remaining}.`));
      else if (end.state === 'finished') {
        say(agent(`Lote finalizado (${ACTION_LABEL[end.action]}${end.simulation ? ', simulação' : ''}). Concluídos: ${c.done} · simulados: ${c.simulated} · ignorados: ${c.skipped} · falharam: ${c.failed} · não verificados: ${c.unverified}.`));
        // Tira das listas o que foi concluído, para refletir o estado atual.
        if (!end.simulation && account) {
          const done = new Set(end.items.filter((i) => i.status === 'done').map((i) => i.target));
          if (done.size) {
            const s = snapshots[account];
            if (end.action === 'removeFollower' && s?.followers) saveSnapshot(account, { followers: { ...s.followers, items: s.followers.items.filter((a) => !done.has(a.username)) } });
            if (end.action === 'unfollow' && s?.following) saveSnapshot(account, { following: { ...s.following, items: s.following.items.filter((a) => !done.has(a.username)) } });
            if (end.action === 'unlike' && s?.likes) {
              saveSnapshot(account, { likes: { ...s.likes, items: s.likes.items.filter((l) => !done.has(l.url)) } });
              setLikeSelection((sel) => sel.filter((u) => !done.has(u)));
            }
          }
        }
      }
      refreshIg();
    },
    [demoMode, settings.timeoutMs, settings.intervalMs, persistBatch, say, refreshIg, account, snapshots, saveSnapshot],
  );

  const confirmBatch = useCallback(async () => {
    if (!batch || batch.state !== 'awaiting_confirmation') return;
    const s = await refreshIg();
    if (s.account !== batch.account) {
      setNotice(s.account ? `A conta ativa mudou para @${s.account}. Gere a prévia de novo.` : 'Não identifiquei a conta ativa. Abra o Instagram conectado.');
      return;
    }
    setNotice(null);
    await runBatch(batch);
  }, [batch, refreshIg, runBatch]);

  const cancelBatch = useCallback(async () => {
    if (!batch || runnerRef.current?.isRunning) return;
    const next = batch.state === 'awaiting_confirmation' ? null : { ...batch, state: 'cancelled' as const, updatedAt: Date.now() };
    setBatch(next);
    await store.save('batch', next);
  }, [batch]);

  const pause = useCallback(() => {
    if (runnerRef.current?.isRunning) {
      runnerRef.current.requestPause('Pausado por você.');
      return true;
    }
    return false;
  }, []);

  const resume = useCallback(async () => {
    if (!batch || batch.state !== 'paused') return false;
    await runBatch(batch);
    return true;
  }, [batch, runBatch]);

  const updatePendingBatch = useCallback(
    (patch: { limit?: number; startFrom?: string }) => {
      if (!batch || batch.state !== 'awaiting_confirmation') return null;
      const r = createBatch(batch.action, { limit: patch.limit ?? batch.limit, startFrom: patch.startFrom === undefined ? batch.startFrom : patch.startFrom || undefined });
      setNotice(r.ok ? null : r.error);
      return r;
    },
    [batch, createBatch],
  );

  const clearData = useCallback(async () => {
    if (runnerRef.current?.isRunning) return;
    await store.clearAll();
    setSnapshots({});
    setProtected([]);
    setBatch(null);
    setLog([]);
    setLikeSelection([]);
    setSettings(DEFAULT_SETTINGS);
  }, []);

  // ---------- curtidas ----------
  const toggleLike = useCallback((url: string) => {
    setLikeSelection((s) => {
      const next = s.includes(url) ? s.filter((u) => u !== url) : [...s, url];
      store.save('likeSelection', next);
      return next;
    });
  }, []);

  const setLikesSelected = useCallback((urls: string[], on: boolean) => {
    setLikeSelection((s) => {
      const next = on ? [...new Set([...s, ...urls])] : s.filter((u) => !urls.includes(u));
      store.save('likeSelection', next);
      return next;
    });
  }, []);

  // ---------- agente ----------
  const execCommand = useCallback(
    async (cmd: Command): Promise<ChatMsg> => {
      switch (cmd.type) {
        case 'help':
          return agent('Posso fazer isto (tudo interpretado aqui no navegador):', { kind: 'examples' });
        case 'unknown':
          return agent('Não entendi. Experimente um destes:', { kind: 'examples' });
        case 'show': {
          if (cmd.list === 'protected') return agent(`Perfis protegidos: ${protectedList.length ? protectedList.map((p) => '@' + p).join(', ') : 'nenhum'}.`, { kind: 'goto', view: 'settings', label: 'Ver protegidos' });
          const v = COMMAND_VIEW[cmd.list];
          setView(v);
          const list = lists[v];
          return list
            ? agent(`${VIEW_META[v].title}: ${list.length} ${list.length === 1 ? 'conta' : 'contas'}.`)
            : agent(`Abri "${VIEW_META[v].title}". Toque em "Ler do Instagram" para eu buscar os dados.`);
        }
        case 'clarify':
          return agent(cmd.question, { kind: 'clarify', options: cmd.options });
        case 'protect': {
          const done = await setProtection(cmd.usernames, cmd.on);
          return agent(cmd.on ? `Protegido: ${done.map((u) => '@' + u).join(', ')}. Nenhum lote vai agir nesse perfil.` : `Proteção removida: ${done.map((u) => '@' + u).join(', ')}.`);
        }
        case 'batch': {
          const r = createBatch(cmd.action, { limit: cmd.limit, startFrom: cmd.startFrom });
          if (!r.ok) return agent(r.error, { kind: 'goto', view: ACTION_VIEW[cmd.action], label: `Abrir "${VIEW_META[ACTION_VIEW[cmd.action]].title}"` });
          return agent(`Prévia pronta: ${ACTION_LABEL[cmd.action]} em até ${r.batch.limit}. ${previewTargets(r.batch).length} na fila. Confira e confirme.`);
        }
        case 'setStart': {
          if (batch?.state === 'awaiting_confirmation') {
            const r = updatePendingBatch({ startFrom: cmd.username });
            return agent(r?.ok ? `Ponto inicial: @${cmd.username}.` : r?.error ?? 'Não consegui ajustar.');
          }
          if (batch && batch.action !== 'unlike' && batch.state !== 'running') {
            const left = batch.limit - batch.attempts;
            const r = createBatch(batch.action, { limit: left > 0 ? left : batch.limit, startFrom: cmd.username });
            return agent(r.ok ? `Novo lote a partir de @${cmd.username}. Confira a prévia.` : r.error);
          }
          return agent(`Qual ação deve começar em @${cmd.username}?`, {
            kind: 'clarify',
            options: [
              { label: 'Remover seguidor (me segue e eu não sigo)', command: { type: 'batch', action: 'removeFollower', startFrom: cmd.username } },
              { label: 'Deixar de seguir (eu sigo e não me segue)', command: { type: 'batch', action: 'unfollow', startFrom: cmd.username } },
            ],
          });
        }
        case 'showLikes':
          setView('likes');
          return agent(snap?.likes ? `Abri suas curtidas: ${snap.likes.items.length} publicações lidas. Marque as que quer descurtir.` : 'Abri "Curtidas". Toque em "Ler do Instagram" para eu buscar.');
        case 'unlikeSelected': {
          const r = createBatch('unlike', { limit: likeSelection.length });
          if (!r.ok) return agent(r.error, { kind: 'goto', view: 'likes', label: 'Abrir curtidas' });
          return agent(`Prévia pronta: descurtir ${likeSelection.length} ${likeSelection.length === 1 ? 'publicação marcada' : 'publicações marcadas'}.`);
        }
        case 'pause':
          if (collectingRef.current) {
            stopCollecting();
            return agent('Parando a leitura…');
          }
          return agent(pause() ? 'Pausando depois do item atual…' : 'Nada em execução agora.');
        case 'resume': {
          if (batch?.state === 'paused') {
            setTimeout(() => resume(), 0);
            const c = countBatch(batch);
            return agent(`Retomando: ${c.done} concluídos, faltam ${c.remaining}. Itens interrompidos são conferidos antes.`);
          }
          return agent('Não há lote pausado.');
        }
      }
    },
    [protectedList, lists, setProtection, createBatch, batch, updatePendingBatch, snap, likeSelection, pause, resume, stopCollecting],
  );

  const sendCommand = useCallback(
    async (input: string | Command, displayText?: string) => {
      const cmd = typeof input === 'string' ? parseCommand(input) : input;
      const text = typeof input === 'string' ? input : displayText ?? '';
      if (text) say({ id: msgId++, role: 'user', text });
      say(await execCommand(cmd));
    },
    [execCommand, say],
  );

  return {
    loaded, view, setView, snap, account, protectedList, settings, batch, log, likeSelection, ig, chat, selection, setSelection,
    collecting, notice, setNotice, lists, incomplete, demoMode,
    refreshIg, collect, stopCollecting, updateSettings, setProtection, createBatch, confirmBatch, cancelBatch, pause, resume,
    updatePendingBatch, clearData, toggleLike, setLikesSelected, sendCommand, searchAccounts,
    isRunning: () => !!runnerRef.current?.isRunning,
    openOfficial, OFFICIAL_SCREENS, COLLECT_LABEL,
  };
}

export type Controller = ReturnType<typeof useController>;
