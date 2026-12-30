import { useEffect, useRef } from 'react';
import logo from './logo.png';
import { useController, type View } from './controller';
import { Pill } from './components/ui';
import { Icon, type IconName } from './components/icons';
import { AgentTab, Composer } from './components/AgentTab';
import { AccountsView } from './components/AccountsView';
import { LikesView } from './components/LikesView';
import { RunTab } from './components/RunTab';
import { SettingsView } from './components/SettingsView';
import { PreviewSheet } from './components/PreviewSheet';

const MENU: { key: View; label: string; icon: IconName }[] = [
  { key: 'followers', label: 'Seguidores', icon: 'users' },
  { key: 'following', label: 'Seguindo', icon: 'userPlus' },
  { key: 'notFollowingMe', label: 'Não me seguem', icon: 'userMinus' },
  { key: 'iDontFollow', label: 'Não sigo de volta', icon: 'userX' },
  { key: 'likes', label: 'Curtidas', icon: 'heart' },
];
const MENU_2: { key: View; label: string; icon: IconName }[] = [
  { key: 'agent', label: 'Agente', icon: 'chat' },
  { key: 'run', label: 'Execução', icon: 'activity' },
  { key: 'settings', label: 'Ajustes', icon: 'gear' },
];

export function App() {
  const c = useController();
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (c.view !== 'agent') mainRef.current?.scrollTo({ top: 0 });
  }, [c.view]);
  if (!c.loaded) return null;

  const count = (v: View): number | undefined => {
    if (v === 'likes') return c.snap?.likes?.items.length;
    if (v === 'agent' || v === 'run' || v === 'settings') return undefined;
    return c.lists[v]?.length;
  };
  const item = (m: { key: View; label: string; icon: IconName }) => {
    const n = count(m.key);
    return (
      <button key={m.key} className="rail-item" aria-current={c.view === m.key ? 'page' : undefined} onClick={() => c.setView(m.key)}>
        <Icon name={m.icon} size={19} />
        {m.label}
        {n !== undefined && <span className="badge">{n > 999 ? `${Math.floor(n / 1000)}k` : n}</span>}
        {m.key === 'run' && c.batch?.state === 'running' && <span className="dot" />}
      </button>
    );
  };

  return (
    <div className="app">
      <header className="header">
        <div>
          <span className="brand">
            <img src={logo} alt="" />
            <span className="brand-name"><b>Wosch</b><span>Software</span></span>
          </span>
          <span className="brand-sub">INSTA ORGANIZER</span>
        </div>
        <div className="header-right">
          {c.account ? <Pill tone="ok">@{c.account}</Pill> : c.ig.tabId ? <Pill tone="warn">Instagram sem conta</Pill> : <Pill tone="off">Instagram fechado</Pill>}
          {c.settings.simulation ? <Pill tone="info">Simulação</Pill> : <Pill tone="bad">Modo real</Pill>}
        </div>
      </header>

      <div className="body">
        <nav className="rail" aria-label="Menu">
          {MENU.map(item)}
          <span className="rail-sep" />
          {MENU_2.map(item)}
        </nav>
        <div className="content">
          <main className="main" ref={mainRef}>
            {(c.view === 'followers' || c.view === 'following' || c.view === 'notFollowingMe' || c.view === 'iDontFollow') && <AccountsView c={c} view={c.view} />}
            {c.view === 'likes' && <LikesView c={c} />}
            {c.view === 'agent' && <AgentTab c={c} />}
            {c.view === 'run' && <RunTab c={c} />}
            {c.view === 'settings' && <SettingsView c={c} />}
          </main>
          {c.view === 'agent' && <Composer c={c} />}
        </div>
      </div>
      {c.batch?.state === 'awaiting_confirmation' && <PreviewSheet c={c} />}
    </div>
  );
}
