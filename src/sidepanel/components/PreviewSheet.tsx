import { useState } from 'react';
import type { Controller } from '../controller';
import { countBatch, previewTargets } from '../../core/batch';
import { ACTION_LABEL } from '../../core/types';
import { Alert, fmtNum } from './ui';
import { Icon } from './icons';

/** Prévia obrigatória: uma confirmação por lote. */
export function PreviewSheet({ c }: { c: Controller }) {
  const b = c.batch!;
  const [limit, setLimit] = useState(String(b.limit));
  const [start, setStart] = useState(b.startFrom ?? '');
  const isAccount = b.action !== 'unlike';
  const targets = previewTargets(b);
  const counts = countBatch(b);
  const protectedSkipped = b.items.filter((i) => i.reason === 'Perfil protegido').length;
  const confirmLabel = b.simulation ? `Simular ${ACTION_LABEL[b.action].toLowerCase()}` : `Confirmar: ${ACTION_LABEL[b.action]}`;

  const apply = () => c.updatePendingBatch({ limit: Number(limit) || b.limit, startFrom: start.trim() });

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="preview-title">
      <div className="sheet">
        <div>
          <span className="eyebrow">Prévia do lote · confirmação única</span>
          <h2 id="preview-title">{ACTION_LABEL[b.action]}</h2>
        </div>

        {b.simulation ? (
          <Alert tone="info">Modo simulação: a extensão confere cada item no Instagram, mas não clica em nada.</Alert>
        ) : (
          <Alert tone="bad">Modo real: as ações serão executadas no Instagram, uma por vez, até o limite abaixo.</Alert>
        )}
        {c.demoMode && <Alert tone="warn">Pré-visualização fora do Chrome: dados fictícios.</Alert>}
        {isAccount && <Alert tone="info">Antes de cada ação, o @ é conferido de novo no Instagram. Se algo mudou, ele é pulado.</Alert>}
        {c.notice && <Alert tone="bad">{c.notice}</Alert>}

        <div className="card">
          <div className="kv">
            <div><span>Conta ativa</span><b>@{b.account}</b></div>
            <div><span>Critério</span><b>{b.criterion}</b></div>
            <div><span>Quantidade máxima</span><b>{fmtNum(b.limit)}</b></div>
            {isAccount && <div><span>Ponto inicial</span><b>{b.startFrom ? `@${b.startFrom}` : 'Início da lista'}</b></div>}
            <div><span>Na fila</span><b>{fmtNum(counts.pending)}{protectedSkipped ? ` · ${protectedSkipped} protegidos fora` : ''}</b></div>
          </div>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label className="field" style={{ flex: 1 }}>
              Quantidade máxima
              <input className="input" type="number" min={1} value={limit} onChange={(e) => setLimit(e.target.value)} />
            </label>
            {isAccount && (
              <label className="field" style={{ flex: 1.4 }}>
                Começar a partir de
                <input className="input" placeholder="@username" value={start} onChange={(e) => setStart(e.target.value)} />
              </label>
            )}
            <button className="btn btn-ghost" onClick={apply}>Aplicar</button>
          </div>
        </div>

        <div className="stack">
          <h3 style={{ fontSize: 12, margin: 0 }}>Os primeiros {Math.min(targets.length, 12)} de {fmtNum(targets.length)} que serão processados</h3>
          <div className="list">
            {targets.slice(0, 12).map((t, i) => (
              <div key={t} className="list-row" style={{ minHeight: 40, padding: '6px 12px' }}>
                <span style={{ fontSize: 10.5, color: 'var(--texto-4)', width: 18 }}>{i + 1}</span>
                <span className="who"><b>{isAccount ? `@${t}` : t.replace('https://www.instagram.com', '')}</b></span>
              </div>
            ))}
            {targets.length === 0 && <div className="empty">Nenhum item elegível com estas opções.</div>}
          </div>
        </div>

        <div className="row">
          <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => { c.setNotice(null); c.cancelBatch(); }}>
            Cancelar
          </button>
          <button
            className={`btn ${b.simulation ? 'btn-primary' : b.action === 'unfollow' ? 'btn-dark' : 'btn-danger'}`}
            style={{ flex: 2 }}
            disabled={targets.length === 0}
            onClick={c.confirmBatch}
          >
            <Icon name="check" /> {confirmLabel} · {fmtNum(targets.length)}
          </button>
        </div>
      </div>
    </div>
  );
}
