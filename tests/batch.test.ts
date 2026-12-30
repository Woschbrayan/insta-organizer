import { describe, expect, it } from 'vitest';
import { BatchRunner, countBatch, planBatch, type ExecResult, type RunnerDeps } from '../src/core/batch';
import type { ActionType, Batch, LogEntry } from '../src/core/types';

function plan(over: Partial<Parameters<typeof planBatch>[0]> = {}): Batch {
  const r = planBatch({
    account: 'conta.demo',
    action: 'removeFollower',
    criterion: 'Seguidores que eu não sigo',
    candidates: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'],
    protectedList: [],
    limit: 10,
    simulation: false,
    ...over,
  });
  if (!r.ok) throw new Error(r.error);
  return r.batch;
}

interface Fake extends RunnerDeps {
  clicks: { action: ActionType; target: string }[];
  saved: Batch[];
  logs: LogEntry[];
}

function fakeDeps(opts: { result?: (t: string) => ExecResult; account?: () => string | null; session?: () => string } = {}): Fake {
  const f: Fake = {
    clicks: [],
    saved: [],
    logs: [],
    async execute(action, target, simulation) {
      if (simulation) return { status: 'simulated', clicked: false };
      const r = opts.result?.(target) ?? { status: 'done', clicked: true };
      if (r.clicked) f.clicks.push({ action, target });
      return r;
    },
    async verify() {
      return { alreadyDone: null };
    },
    async getContext() {
      return { account: opts.account ? opts.account() : 'conta.demo', session: opts.session ? opts.session() : 's1' };
    },
    async save(b, log) {
      f.saved.push(structuredClone(b));
      if (log) f.logs.push(log);
    },
  };
  return f;
}

describe('limite autorizado', () => {
  it('nunca aciona mais ações que o limite', async () => {
    const deps = fakeDeps();
    const b = await new BatchRunner(plan({ limit: 3 }), deps).run();
    expect(deps.clicks).toHaveLength(3);
    expect(b.attempts).toBe(3);
    expect(b.state).toBe('finished');
    expect(countBatch(b).done).toBe(3);
    expect(b.pauseReason).toContain('Limite');
  });

  it('itens ignorados não consomem o limite', async () => {
    const deps = fakeDeps({ result: (t) => (t === 'a1' || t === 'a2' ? { status: 'skipped', clicked: false, reason: 'Já me segue' } : { status: 'done', clicked: true }) });
    const b = await new BatchRunner(plan({ limit: 2 }), deps).run();
    expect(deps.clicks.map((c) => c.target)).toEqual(['a3', 'a4']);
    expect(countBatch(b)).toMatchObject({ done: 2, skipped: 2 });
  });

  it('simulação não clica e respeita o limite', async () => {
    const deps = fakeDeps();
    const b = await new BatchRunner(plan({ limit: 4, simulation: true }), deps).run();
    expect(deps.clicks).toHaveLength(0);
    expect(countBatch(b)).toMatchObject({ simulated: 4, done: 0 });
  });

  it('só conta concluído com confirmação clara', async () => {
    const deps = fakeDeps({ result: (t) => (t === 'a2' ? { status: 'unverified', clicked: true, reason: 'Sem confirmação' } : { status: 'done', clicked: true }) });
    const b = await new BatchRunner(plan({ limit: 3 }), deps).run();
    expect(countBatch(b)).toMatchObject({ done: 2, unverified: 1 });
  });
});

describe('proteção no lote', () => {
  it('perfil protegido nunca é executado', async () => {
    const deps = fakeDeps();
    const batch = plan({ protectedList: ['@A2'], limit: 10 });
    expect(batch.items.find((i) => i.target === 'a2')?.status).toBe('skipped');
    await new BatchRunner(batch, deps).run();
    expect(deps.clicks.map((c) => c.target)).not.toContain('a2');
  });

  it('ponto inicial inexistente impede o lote', () => {
    const r = planBatch({ account: 'x', action: 'unfollow', criterion: '', candidates: ['a'], protectedList: [], limit: 1, startFrom: '@zzz', simulation: false });
    expect(r.ok).toBe(false);
  });

  it('começa a partir do @ indicado', () => {
    const b = plan({ startFrom: '@A4' });
    expect(b.items.map((i) => i.target)).toEqual(['a4', 'a5', 'a6']);
    expect(b.startFrom).toBe('a4');
  });
});

describe('retomada', () => {
  it('pausa a pedido e retoma de onde parou sem repetir', async () => {
    const deps = fakeDeps();
    const runner = new BatchRunner(plan({ limit: 10 }), deps);
    const orig = deps.execute;
    deps.execute = async (a, t, s) => {
      const r = await orig(a, t, s);
      if (t === 'a2') runner.requestPause();
      return r;
    };
    let b = await runner.run();
    expect(b.state).toBe('paused');
    expect(deps.clicks.map((c) => c.target)).toEqual(['a1', 'a2']);
    expect(deps.logs.at(-1)?.nextResume).toBe('a3');

    b = await new BatchRunner(b, deps).run();
    expect(b.state).toBe('finished');
    expect(deps.clicks.map((c) => c.target)).toEqual(['a1', 'a2', 'a3', 'a4', 'a5', 'a6']);
  });

  it('verifica item interrompido antes de repetir', async () => {
    const deps = fakeDeps();
    const batch = plan({ limit: 10 });
    batch.items[0].status = 'in_progress';
    batch.state = 'paused';
    deps.verify = async (_a, t) => ({ alreadyDone: t === 'a1' ? true : null });
    const b = await new BatchRunner(batch, deps).run();
    expect(deps.clicks.map((c) => c.target)).not.toContain('a1');
    expect(b.items[0]).toMatchObject({ status: 'done' });
  });

  it('item interrompido sem verificação vira "não verificado" e não é repetido', async () => {
    const deps = fakeDeps();
    const batch = plan({ limit: 10 });
    batch.items[0].status = 'in_progress';
    const b = await new BatchRunner(batch, deps).run();
    expect(b.items[0].status).toBe('unverified');
    expect(deps.clicks.map((c) => c.target)).not.toContain('a1');
  });

  it('pausa se a conta mudar', async () => {
    let n = 0;
    const deps = fakeDeps({ account: () => (n++ < 3 ? 'conta.demo' : 'outra.conta') });
    const b = await new BatchRunner(plan(), deps).run();
    expect(b.state).toBe('paused');
    expect(b.pauseReason).toContain('outra.conta');
  });

  it('pausa se a aba recarregar', async () => {
    let n = 0;
    const deps = fakeDeps({ session: () => (n++ < 3 ? 's1' : 's2') });
    const b = await new BatchRunner(plan(), deps).run();
    expect(b.state).toBe('paused');
    expect(b.pauseReason).toContain('recarregou');
  });

  it('pausa em bloqueio sem perder o item', async () => {
    const deps = fakeDeps({ result: (t) => (t === 'a3' ? { status: 'failed', clicked: false, blocked: 'O Instagram pediu verificação.' } : { status: 'done', clicked: true }) });
    const b = await new BatchRunner(plan(), deps).run();
    expect(b.state).toBe('paused');
    expect(b.pauseReason).toContain('verificação');
    expect(b.items[2].status).toBe('pending');
  });

  it('salva o andamento depois de cada ação', async () => {
    const deps = fakeDeps();
    await new BatchRunner(plan({ limit: 3 }), deps).run();
    expect(deps.logs).toHaveLength(3);
    expect(deps.logs.map((l) => l.result)).toEqual(['done', 'done', 'done']);
  });
});
