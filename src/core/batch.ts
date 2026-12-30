// Planejamento de lotes e motor de execução sequencial com retomada.
// O motor é independente do Chrome: recebe executor, verificador e persistência
// por injeção, o que permite testá-lo com dados fictícios.

import type { ActionType, Batch, BatchItem, ItemStatus, LogEntry } from './types';
import { normalizeUsername } from './normalize';

export interface PlanInput {
  account: string;
  action: ActionType;
  criterion: string;
  /** Candidatos na ordem em que serão processados. */
  candidates: string[];
  protectedList: string[];
  limit: number;
  startFrom?: string;
  simulation: boolean;
}

export type PlanResult = { ok: true; batch: Batch } | { ok: false; error: string };

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function planBatch(input: PlanInput): PlanResult {
  if (!input.account) return { ok: false, error: 'Não identifiquei a conta ativa no Instagram.' };
  if (!Number.isFinite(input.limit) || input.limit < 1) return { ok: false, error: 'Informe uma quantidade máxima maior que zero.' };

  const isAccountAction = input.action !== 'unlike';
  const norm = (s: string) => (isAccountAction ? normalizeUsername(s) : s);
  const prot = new Set(input.protectedList.map((p) => normalizeUsername(p)).filter(Boolean));

  let list = input.candidates.map(norm).filter((s): s is string => !!s);
  let startFrom: string | undefined;
  if (input.startFrom) {
    const start = norm(input.startFrom);
    startFrom = start ?? undefined;
    const idx = start ? list.indexOf(start) : -1;
    if (idx < 0) return { ok: false, error: `O ponto inicial @${input.startFrom.replace(/^@/, '')} não está na lista de candidatos.` };
    list = list.slice(idx);
  }
  const items: BatchItem[] = list.map((target) =>
    isAccountAction && prot.has(target)
      ? { target, status: 'skipped', reason: 'Perfil protegido' }
      : { target, status: 'pending' },
  );
  const now = Date.now();
  return {
    ok: true,
    batch: {
      id: uid(),
      account: input.account,
      action: input.action,
      criterion: input.criterion,
      limit: Math.floor(input.limit),
      startFrom,
      simulation: input.simulation,
      items,
      attempts: 0,
      state: 'awaiting_confirmation',
      createdAt: now,
      updatedAt: now,
    },
  };
}

/** Itens que serão realmente processados, respeitando o limite (para a prévia). */
export function previewTargets(batch: Batch, max = batch.limit): string[] {
  return batch.items.filter((i) => i.status === 'pending').slice(0, Math.min(max, batch.limit - batch.attempts)).map((i) => i.target);
}

export interface BatchCounts {
  done: number;
  skipped: number;
  failed: number;
  unverified: number;
  simulated: number;
  pending: number;
  /** Quanto ainda falta, considerando o limite autorizado. */
  remaining: number;
}

export function countBatch(batch: Batch): BatchCounts {
  const c = { done: 0, skipped: 0, failed: 0, unverified: 0, simulated: 0, pending: 0 };
  for (const i of batch.items) {
    if (i.status === 'pending' || i.status === 'in_progress') c.pending++;
    else c[i.status]++;
  }
  const remaining = batch.state === 'finished' || batch.state === 'cancelled' ? 0 : Math.max(0, Math.min(c.pending, batch.limit - batch.attempts));
  return { ...c, remaining };
}

// ---------- Execução ----------

export interface ExecResult {
  status: Exclude<ItemStatus, 'pending' | 'in_progress'>;
  reason?: string;
  /** true se um controle do Instagram foi acionado (conta para o limite). */
  clicked: boolean;
  /** Bloqueio, verificação ou falha de carregamento: pausa o lote. */
  blocked?: string;
}

export interface PageContext {
  account: string | null;
  /** Identificador da carga atual da aba; muda quando a aba recarrega. */
  session: string | null;
}

export interface VerifyResult {
  /** true = a ação já está feita; false = ainda precisa ser feita; null = não deu para saber. */
  alreadyDone: boolean | null;
  reason?: string;
}

export interface RunnerDeps {
  execute(action: ActionType, target: string, simulation: boolean): Promise<ExecResult>;
  verify(action: ActionType, target: string): Promise<VerifyResult>;
  getContext(): Promise<PageContext>;
  /** Prepara a aba (ex.: abre o perfil). Pode recarregar a página. */
  prepare?(action: ActionType): Promise<{ ok: boolean; reason?: string }>;
  save(batch: Batch, log?: LogEntry): Promise<void>;
  onUpdate?(batch: Batch): void;
  delay?(ms: number): Promise<void>;
  intervalMs?: number;
}

const MAX_CONSECUTIVE_FAILURES = 3;

export class BatchRunner {
  private pauseRequested = false;
  private running = false;
  constructor(public batch: Batch, private deps: RunnerDeps) {}

  get isRunning() {
    return this.running;
  }

  requestPause(reason = 'Pausado por você.') {
    this.pauseRequested = true;
    this.pendingPauseReason = reason;
  }
  private pendingPauseReason = '';

  private async commit(log?: LogEntry) {
    this.batch = { ...this.batch, items: [...this.batch.items], updatedAt: Date.now() };
    await this.deps.save(this.batch, log);
    this.deps.onUpdate?.(this.batch);
  }

  private async pause(reason: string) {
    this.batch.state = 'paused';
    this.batch.pauseReason = reason;
    await this.commit();
  }

  private nextPendingTarget(): string | undefined {
    return this.batch.items.find((i) => i.status === 'pending')?.target;
  }

  private async record(item: BatchItem, status: ItemStatus, reason?: string) {
    item.status = status;
    item.reason = reason;
    item.at = Date.now();
    await this.commit({
      at: item.at,
      batchId: this.batch.id,
      account: this.batch.account,
      action: this.batch.action,
      target: item.target,
      result: status,
      reason,
      nextResume: this.nextPendingTarget(),
    });
  }

  /** Executa (ou retoma) o lote até terminar, pausar ou atingir o limite. */
  async run(): Promise<Batch> {
    if (this.running) return this.batch;
    if (this.batch.state === 'finished' || this.batch.state === 'cancelled') return this.batch;
    this.running = true;
    this.pauseRequested = false;
    this.batch.state = 'running';
    this.batch.pauseReason = undefined;
    await this.commit();

    try {
      if (this.deps.prepare) {
        const prep = await this.deps.prepare(this.batch.action);
        if (!prep.ok) {
          await this.pause(prep.reason ?? 'Não foi possível preparar a aba do Instagram.');
          return this.batch;
        }
      }
      const ctx0 = await this.deps.getContext();
      if (!ctx0.account) {
        await this.pause('Não consegui identificar a conta ativa no Instagram.');
        return this.batch;
      }
      if (ctx0.account !== this.batch.account) {
        await this.pause(`A conta ativa agora é @${ctx0.account}, mas o lote é de @${this.batch.account}.`);
        return this.batch;
      }
      let session = ctx0.session;

      // Retomada: confere itens interrompidos antes de repetir qualquer ação.
      for (const item of this.batch.items.filter((i) => i.status === 'in_progress')) {
        const v = await this.deps.verify(this.batch.action, item.target);
        if (v.alreadyDone === true) await this.record(item, 'done', 'Verificado na retomada: a ação já estava feita.');
        else if (v.alreadyDone === false) {
          item.status = 'pending';
          await this.commit();
        } else await this.record(item, 'unverified', v.reason ?? 'Não foi possível verificar o estado na retomada.');
      }

      let consecutiveFailures = 0;
      while (true) {
        if (this.pauseRequested) {
          await this.pause(this.pendingPauseReason || 'Pausado por você.');
          return this.batch;
        }
        if (this.batch.attempts >= this.batch.limit) break;
        const item = this.batch.items.find((i) => i.status === 'pending');
        if (!item) break;

        const ctx = await this.deps.getContext();
        if (!ctx.account || ctx.account !== this.batch.account) {
          await this.pause(ctx.account ? `A conta ativa mudou para @${ctx.account}.` : 'A sessão do Instagram não está mais identificada.');
          return this.batch;
        }
        // Curtidas abrem cada publicação, então a troca de página é esperada.
        if (this.batch.action !== 'unlike' && session && ctx.session && ctx.session !== session) {
          await this.pause('A aba do Instagram recarregou. Confira a tela e retome quando quiser.');
          return this.batch;
        }

        item.status = 'in_progress';
        await this.commit();

        let res: ExecResult;
        try {
          res = await this.deps.execute(this.batch.action, item.target, this.batch.simulation);
        } catch (err) {
          res = { status: 'unverified', clicked: false, reason: `Erro de comunicação: ${(err as Error).message}`, blocked: 'A aba do Instagram não respondeu.' };
        }

        if (res.clicked || res.status === 'simulated') this.batch.attempts++;

        if (res.blocked && !res.clicked && res.status !== 'skipped') {
          // Nada foi feito: o item volta para a fila e o lote pausa.
          item.status = 'pending';
          await this.pause(res.blocked);
          return this.batch;
        }
        await this.record(item, res.status, res.reason);
        if (res.blocked) {
          await this.pause(res.blocked);
          return this.batch;
        }

        consecutiveFailures = res.status === 'failed' || res.status === 'unverified' ? consecutiveFailures + 1 : 0;
        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          await this.pause(`${MAX_CONSECUTIVE_FAILURES} itens seguidos sem confirmação. Revise a tela do Instagram antes de continuar.`);
          return this.batch;
        }
        if (this.batch.action !== 'unlike') session = (await this.deps.getContext()).session ?? session;
        if (res.clicked && !this.batch.simulation && this.deps.intervalMs && this.deps.delay) {
          await this.deps.delay(this.deps.intervalMs);
        }
      }

      this.batch.state = 'finished';
      this.batch.pauseReason =
        this.batch.attempts >= this.batch.limit && this.batch.items.some((i) => i.status === 'pending')
          ? `Limite autorizado de ${this.batch.limit} atingido.`
          : undefined;
      await this.commit();
      return this.batch;
    } finally {
      this.running = false;
    }
  }
}
