import { useState } from 'react';
import type { Controller } from '../controller';
import { countBatch } from '../../core/batch';
import { ACTION_LABEL, type ItemStatus } from '../../core/types';
import { Alert, Pill, StatusPill, fmtNum } from './ui';
import { Icon } from './icons';
import { OFFICIAL_SCREENS } from '../../platform/instagramBridge';

const FILTERS: { key: ItemStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'done', label: 'Concluídos' },
  { key: 'skipped', label: 'Ignorados' },
  { key: 'failed', label: 'Falharam' },
  { key: 'unverified', label: 'Não verificados' },
  { key: 'pending', label: 'Pendentes' },
];

export function RunTab({ c }: { c: Controller }) {
  const [filter, setFilter] = useState<ItemStatus | 'all'>('all');
  const b = c.batch;

  if (!b) {
    return (
      <>
        <div className="view-head"><h1>Execução</h1><p>Lotes aprovados e registro das ações</p></div>
        <div className="card">
          <h2>Nenhum lote ainda</h2>
          <p className="muted">Abra "Não sigo de volta" ou "Não me seguem" e toque no botão de ação, ou peça ao agente. Você sempre vê a prévia antes.</p>
          <button className="btn btn-primary" onClick={() => c.setView('agent')}>Falar com o agente</button>
        </div>
        <History c={c} />
      </>
    );
  }

  const counts = countBatch(b);
  const processed = counts.done + counts.skipped + counts.failed + counts.unverified + counts.simulated;
  const pct = Math.round((b.attempts / Math.max(1, b.limit)) * 100);
  const visible = b.items.filter((i) => i.status !== 'pending' || filter === 'pending').filter((i) => filter === 'all' || i.status === filter || (filter === 'pending' && i.status === 'in_progress'));
  const official = b.action === 'unlike' ? OFFICIAL_SCREENS.likes() : b.action === 'removeFollower' ? OFFICIAL_SCREENS.followers(b.account) : OFFICIAL_SCREENS.following(b.account);
  const stateTone = { running: 'info', paused: 'warn', finished: 'ok', cancelled: 'off', awaiting_confirmation: 'off' } as const;
  const stateLabel = { running: 'Em execução', paused: 'Pausado', finished: 'Finalizado', cancelled: 'Cancelado', awaiting_confirmation: 'Aguardando confirmação' };

  return (
    <>
      <section className="card">
        <div className="row between">
          <div>
            <span className="eyebrow">{b.simulation ? 'Simulação' : 'Execução real'} · @{b.account}</span>
            <h2 style={{ marginTop: 4 }}>{ACTION_LABEL[b.action]}</h2>
          </div>
          <Pill tone={stateTone[b.state]}>{stateLabel[b.state]}</Pill>
        </div>
        <p className="muted">{b.criterion}{b.startFrom ? ` · a partir de @${b.startFrom}` : ''}</p>
        <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Ações usadas do limite">
          <span style={{ width: `${pct}%` }} />
        </div>
        <div className="row between" style={{ fontSize: 11, color: 'var(--texto-3)' }}>
          <span>{fmtNum(b.attempts)} de {fmtNum(b.limit)} ações autorizadas</span>
          <span>{fmtNum(processed)} processados</span>
        </div>
        <div className="stats">
          <div className="stat"><b>{fmtNum(counts.done)}</b><span>Concluídos</span></div>
          <div className="stat"><b>{fmtNum(counts.remaining)}</b><span>Faltam</span></div>
          <div className="stat"><b>{fmtNum(counts.skipped)}</b><span>Ignorados</span></div>
          <div className="stat"><b>{fmtNum(counts.failed)}</b><span>Falharam</span></div>
          <div className="stat"><b>{fmtNum(counts.unverified)}</b><span>Não verificados</span></div>
          <div className="stat"><b>{fmtNum(counts.simulated)}</b><span>Simulados</span></div>
        </div>
        {b.pauseReason && <Alert tone={b.state === 'paused' ? 'warn' : 'info'}>{b.pauseReason}</Alert>}
        <div className="row wrap">
          {b.state === 'running' && (
            <button className="btn btn-dark" onClick={() => c.sendCommand('Pausa')}><Icon name="pause" /> Pausar</button>
          )}
          {b.state === 'paused' && (
            <button className="btn btn-primary" onClick={() => c.sendCommand('Continua de onde parou')}><Icon name="play" /> Continuar de onde parou</button>
          )}
          {(b.state === 'paused' || b.state === 'finished') && (
            <button className="btn btn-ghost" onClick={c.cancelBatch} disabled={b.state === 'finished'}>Encerrar lote</button>
          )}
          <button className="btn btn-ghost" onClick={() => c.openOfficial(official)}><Icon name="external" size={14} /> Revisar no Instagram</button>
        </div>
      </section>

      <div className="chips" role="group" aria-label="Filtrar itens">
        {FILTERS.map((f) => (
          <button key={f.key} className="chip" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>
        ))}
      </div>
      <div className="list">
        {visible.slice(0, 300).map((i) => (
          <div key={i.target} className="list-row">
            <span className="who">
              <b>{b.action === 'unlike' ? i.target.replace('https://www.instagram.com', '') : `@${i.target}`}</b>
              {i.reason && <small title={i.reason}>{i.reason}</small>}
            </span>
            <StatusPill status={i.status} />
          </div>
        ))}
        {visible.length === 0 && <div className="empty">Nada por aqui ainda.</div>}
      </div>
      <History c={c} />
    </>
  );
}

function History({ c }: { c: Controller }) {
  if (!c.log.length) return null;
  const last = [...c.log].reverse().slice(0, 50);
  return (
    <section className="card">
      <div className="row between">
        <h2>Registro local</h2>
        <span style={{ fontSize: 10.5, color: 'var(--texto-4)' }}>{fmtNum(c.log.length)} ações salvas</span>
      </div>
      <table className="table">
        <thead><tr><th>Quando</th><th>Alvo</th><th>Resultado</th></tr></thead>
        <tbody>
          {last.map((l, i) => (
            <tr key={i}>
              <td style={{ whiteSpace: 'nowrap', color: 'var(--texto-3)' }}>{new Date(l.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
              <td>{l.action === 'unlike' ? l.target.replace('https://www.instagram.com', '') : `@${l.target}`}<br /><small style={{ color: 'var(--texto-4)' }}>{ACTION_LABEL[l.action]} · @{l.account}{l.nextResume ? ` · próximo: ${l.action === 'unlike' ? 'publicação' : '@' + l.nextResume}` : ''}</small></td>
              <td><StatusPill status={l.result} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
