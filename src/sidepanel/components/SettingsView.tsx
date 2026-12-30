import { useState } from 'react';
import type { Controller } from '../controller';
import { Switch, fmtNum } from './ui';
import { Icon } from './icons';

export function SettingsView({ c }: { c: Controller }) {
  const [confirmClear, setConfirmClear] = useState(false);
  return (
    <>
      <div className="view-head">
        <h1>Ajustes</h1>
        <p>Segurança, perfis protegidos e dados locais</p>
      </div>

      <section className="card">
        <h2>Execução</h2>
        <div className="setting">
          <span><b>Modo simulação</b><small>Confere cada item no Instagram sem clicar em nada. Desligue para executar de verdade.</small></span>
          <Switch label="Modo simulação" checked={c.settings.simulation} onChange={(v) => c.updateSettings({ simulation: v })} />
        </div>
        <div className="setting">
          <span><b>Intervalo entre ações</b><small>Pausa depois de cada ação real. Em bloqueio, o lote pausa e explica.</small></span>
          <select className="input" style={{ width: 80 }} aria-label="Intervalo entre ações" value={c.settings.intervalMs} onChange={(e) => c.updateSettings({ intervalMs: Number(e.target.value) })}>
            {[0, 1000, 1500, 3000, 5000, 10000].map((ms) => <option key={ms} value={ms}>{ms / 1000}s</option>)}
          </select>
        </div>
      </section>

      <section className="card">
        <div className="row between">
          <h2>Perfis protegidos</h2>
          <span style={{ fontSize: 11, color: 'var(--texto-3)' }}>{fmtNum(c.protectedList.length)}</span>
        </div>
        <p className="muted">Nenhuma ação é feita nesses perfis. Proteja pelo escudo nas listas ou diga ao agente "Protege @perfil".</p>
        {c.protectedList.length > 0 && (
          <div className="list">
            {c.protectedList.map((u) => (
              <div key={u} className="list-row" style={{ minHeight: 44 }}>
                <span className="who"><b>@{u}</b></span>
                <button className="icon-btn" aria-label={`Desproteger @${u}`} onClick={() => c.setProtection([u], false)}><Icon name="x" size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <h2>Dados locais</h2>
        <p className="muted">As listas lidas, a seleção, o andamento e o registro ficam só neste navegador.</p>
        {confirmClear ? (
          <div className="row">
            <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setConfirmClear(false)}>Manter</button>
            <button className="btn btn-danger" style={{ flex: 1 }} onClick={() => { c.clearData(); setConfirmClear(false); }}>Apagar tudo</button>
          </div>
        ) : (
          <button className="btn btn-ghost" onClick={() => setConfirmClear(true)} disabled={c.isRunning()}><Icon name="trash" size={14} /> Apagar dados locais</button>
        )}
      </section>
    </>
  );
}
