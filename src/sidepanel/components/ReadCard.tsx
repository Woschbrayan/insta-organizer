import type { Controller, CollectKind } from '../controller';
import { Alert, fmtNum } from './ui';
import { Icon } from './icons';

/** Estado da leitura no Instagram: botão para ler, progresso e aviso de leitura parcial. */
export function ReadCard({ c, kinds, label }: { c: Controller; kinds: CollectKind[]; label: string }) {
  const col = c.collecting;
  const mine = col && (kinds.includes(col.kind) || col.queue.some((k) => kinds.includes(k)));
  const data = kinds.map((k) => (k === 'likes' ? c.snap?.likes : c.snap?.[k]));
  const read = data.every(Boolean);
  const last = data.filter(Boolean).map((d) => d!.at);
  const notes = data.filter((d) => d && (!d.complete || d.note)).map((d) => d!.note).filter(Boolean) as string[];

  if (mine && col) {
    const pct = col.total ? Math.min(100, Math.round((col.count / col.total) * 100)) : undefined;
    return (
      <section className="card">
        <div className="row between">
          <h3>Lendo {c.COLLECT_LABEL[col.kind]} no Instagram…</h3>
          <button className="btn btn-ghost btn-sm" onClick={c.stopCollecting}>Parar</button>
        </div>
        <div className="progress" role="progressbar" aria-valuenow={pct} aria-label="Andamento da leitura">
          <span style={{ width: pct !== undefined ? `${pct}%` : '35%', opacity: pct !== undefined ? 1 : 0.5 }} />
        </div>
        <span className="muted">
          {fmtNum(col.count)}{col.total ? ` de ${fmtNum(col.total)}` : ''} encontrados{col.queue.length ? ` · depois: ${col.queue.map((k) => c.COLLECT_LABEL[k]).join(', ')}` : ''}. Deixe a aba do Instagram aberta.
        </span>
      </section>
    );
  }

  return (
    <>
      {c.notice && <Alert tone="bad">{c.notice}</Alert>}
      {notes.map((n, i) => <Alert key={i} tone="warn">{n} A lista pode estar incompleta.</Alert>)}
      <div className="row between">
        <span className="muted" style={{ fontSize: 11 }}>
          {read ? `Lido ${new Date(Math.min(...last)).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : 'Ainda não lido'}
        </span>
        <button className={`btn btn-sm ${read ? 'btn-ghost' : 'btn-primary'}`} onClick={() => c.collect(kinds)} disabled={!!col || c.isRunning()}>
          <Icon name="refresh" size={14} /> {read ? 'Ler de novo' : label}
        </button>
      </div>
    </>
  );
}
