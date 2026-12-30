import { useMemo, useState } from 'react';
import type { Controller } from '../controller';
import { Search, fmtNum } from './ui';
import { Icon } from './icons';
import { ReadCard } from './ReadCard';

const PAGE = 100;

export function LikesView({ c }: { c: Controller }) {
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const all = c.snap?.likes?.items;
  const items = useMemo(() => (all ?? []).filter((l) => !query || l.url.toLowerCase().includes(query.toLowerCase())), [all, query]);
  const selectedVisible = items.filter((l) => c.likeSelection.includes(l.url)).length;

  return (
    <>
      <div className="view-head">
        <h1>Curtidas</h1>
        <p>Publicações que você curtiu (Sua atividade)</p>
      </div>
      <span className="bignum">{all ? fmtNum(all.length) : '—'}<small>publicações</small></span>
      <ReadCard c={c} kinds={['likes']} label="Ler do Instagram" />

      {all && (
        <>
          <Search value={query} onChange={(v) => { setQuery(v); setShown(PAGE); }} placeholder="Pesquisar pelo link" label="Pesquisar curtidas" />
          {items.length > 0 && (
            <div className="row between">
              <label className="row" style={{ fontSize: 11, color: 'var(--texto-3)' }}>
                <input type="checkbox" checked={selectedVisible === items.length} onChange={(e) => c.setLikesSelected(items.map((l) => l.url), e.target.checked)} />
                Marcar todas
              </label>
              <span style={{ fontSize: 11, color: 'var(--texto-3)' }}>{fmtNum(c.likeSelection.length)} marcadas</span>
            </div>
          )}
          <div className="list">
            {items.slice(0, shown).map((l) => (
              <label key={l.url} className="list-row" style={{ cursor: 'pointer' }}>
                <input type="checkbox" checked={c.likeSelection.includes(l.url)} onChange={() => c.toggleLike(l.url)} />
                <span className="thumb" aria-hidden="true">
                  {l.thumb ? <img src={l.thumb} alt="" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : <Icon name="heart" size={16} />}
                </span>
                <span className="who">
                  <b>{l.url.includes('/reel/') ? 'Reel' : 'Publicação'}</b>
                  <small>{l.url.replace('https://www.instagram.com', '')}</small>
                </span>
                <a className="icon-btn" href={l.url} target="_blank" rel="noreferrer" aria-label="Abrir publicação" onClick={(e) => e.stopPropagation()}>
                  <Icon name="external" size={14} />
                </a>
              </label>
            ))}
            {items.length === 0 && <div className="empty">Nenhuma curtida encontrada.</div>}
            {items.length > shown && <div className="more"><button className="btn btn-ghost btn-sm" onClick={() => setShown((s) => s + PAGE)}>Mostrar mais</button></div>}
          </div>
        </>
      )}

      <button className="btn btn-ghost btn-sm" onClick={() => c.openOfficial(c.OFFICIAL_SCREENS.likes())}>
        <Icon name="external" size={14} /> Abrir no Instagram
      </button>

      {c.likeSelection.length > 0 && (
        <div className="actionbar">
          <button className="btn btn-danger btn-block" onClick={() => c.sendCommand('Descurte só as publicações que eu marquei')}>
            <Icon name="heartOff" /> Descurtir marcadas · {fmtNum(c.likeSelection.length)}
          </button>
        </div>
      )}
    </>
  );
}
