import { useMemo, useState } from 'react';
import type { AccountView, Controller } from '../controller';
import { VIEW_META } from '../controller';
import { Alert, Search, fmtNum } from './ui';
import { Icon } from './icons';
import { ReadCard } from './ReadCard';

const PAGE = 100;

export function AccountsView({ c, view }: { c: Controller; view: AccountView }) {
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const meta = VIEW_META[view];
  const all = c.lists[view];
  const items = useMemo(() => (all ? c.searchAccounts(all, query) : []), [all, query, c]);
  const sel = c.selection[view];
  const action = view === 'iDontFollow' ? 'removeFollower' : view === 'notFollowingMe' ? 'unfollow' : null;
  const live = view === 'followers' ? c.ig.counts?.followers : view === 'following' ? c.ig.counts?.following : undefined;

  const toggle = (u: string) => c.setSelection((s) => ({ ...s, [view]: s[view].includes(u) ? s[view].filter((x) => x !== u) : [...s[view], u] }));
  const selectAll = (on: boolean) => c.setSelection((s) => ({ ...s, [view]: on ? [...new Set([...s[view], ...items.map((a) => a.username)])] : [] }));
  const start = () => {
    if (!action) return;
    const r = c.createBatch(action, {});
    if (!r.ok) c.setNotice(r.error);
  };

  return (
    <>
      <div className="view-head">
        <h1>{meta.title}</h1>
        <p>{meta.hint}</p>
      </div>

      <div className="row between" style={{ alignItems: 'flex-end' }}>
        <span className="bignum">
          {all ? fmtNum(all.length) : '—'}
          <small>{live !== undefined ? `de ${fmtNum(live)} no perfil` : 'contas'}</small>
        </span>
      </div>

      <ReadCard c={c} kinds={meta.needs} label={meta.needs.length > 1 ? 'Ler seguidores e seguindo' : 'Ler do Instagram'} />

      {all && view === 'iDontFollow' && !c.snap?.following && (
        <Alert tone="info">Calculado pelo botão "Seguir" que o Instagram mostra na sua lista de seguidores.</Alert>
      )}

      {all && (
        <>
          <Search value={query} onChange={(v) => { setQuery(v); setShown(PAGE); }} placeholder="Pesquisar @ ou nome" label="Pesquisar nesta lista" />
          {action && items.length > 0 && (
            <div className="row between">
              <label className="row" style={{ fontSize: 11, color: 'var(--texto-3)' }}>
                <input type="checkbox" checked={sel.length > 0 && items.every((a) => sel.includes(a.username))} onChange={(e) => selectAll(e.target.checked)} />
                Selecionar {query ? 'resultados' : 'todos'}
              </label>
              <span style={{ fontSize: 11, color: 'var(--texto-3)' }}>{sel.length ? `${fmtNum(sel.length)} selecionados` : ''}</span>
            </div>
          )}
          <div className="list">
            {items.slice(0, shown).map((a) => {
              const isProt = c.protectedList.includes(a.username);
              return (
                <div key={a.username} className="list-row">
                  {action && <input type="checkbox" aria-label={`Selecionar @${a.username}`} checked={sel.includes(a.username)} onChange={() => toggle(a.username)} />}
                  <span className="avatar" aria-hidden="true">
                    {a.pic ? <img src={a.pic} alt="" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : a.username[0]}
                  </span>
                  <span className="who">
                    <b>@{a.username}</b>
                    <small>{isProt ? 'Protegido' : a.fullName ?? ' '}</small>
                  </span>
                  <button className="icon-btn" aria-pressed={isProt} aria-label={isProt ? `Desproteger @${a.username}` : `Proteger @${a.username}`} title={isProt ? 'Protegido' : 'Proteger'} onClick={() => c.setProtection([a.username], !isProt)}>
                    <Icon name={isProt ? 'shieldCheck' : 'shield'} size={15} />
                  </button>
                  <a className="icon-btn" href={`https://www.instagram.com/${a.username}/`} target="_blank" rel="noreferrer" aria-label={`Abrir perfil de @${a.username}`}>
                    <Icon name="external" size={14} />
                  </a>
                </div>
              );
            })}
            {items.length === 0 && <div className="empty">{query ? 'Nenhuma conta encontrada.' : meta.empty}</div>}
            {items.length > shown && (
              <div className="more"><button className="btn btn-ghost btn-sm" onClick={() => setShown((s) => s + PAGE)}>Mostrar mais ({fmtNum(items.length - shown)})</button></div>
            )}
          </div>
        </>
      )}

      {action && all && all.length > 0 && (
        <div className="actionbar">
          <button className={`btn btn-block ${action === 'removeFollower' ? 'btn-danger' : 'btn-dark'}`} onClick={start} disabled={!!c.collecting}>
            <Icon name={action === 'removeFollower' ? 'userX' : 'userMinus'} /> {action === 'removeFollower' ? 'Remover seguidor' : 'Deixar de seguir'} · {fmtNum(sel.length || all.length)}
          </button>
          <span className="muted" style={{ textAlign: 'center', fontSize: 10.5 }}>
            {action === 'removeFollower' ? 'A pessoa deixa de te seguir. Você vê a prévia antes.' : 'Você deixa de seguir. Você vê a prévia antes.'}
          </span>
        </div>
      )}
    </>
  );
}
