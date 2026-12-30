import type { ReactNode } from 'react';
import type { ItemStatus } from '../../core/types';
import { STATUS_LABEL } from '../../core/types';
import { Icon } from './icons';

export function Pill({ tone, children }: { tone: 'ok' | 'info' | 'warn' | 'bad' | 'off'; children: ReactNode }) {
  return (
    <span className={`pill ${tone}`}>
      <i />
      {children}
    </span>
  );
}

const STATUS_TONE: Record<ItemStatus, 'ok' | 'info' | 'warn' | 'bad' | 'off'> = {
  done: 'ok', simulated: 'info', in_progress: 'info', pending: 'off', skipped: 'off', unverified: 'warn', failed: 'bad',
};

export function StatusPill({ status }: { status: ItemStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>;
}

export function Alert({ tone, children }: { tone: 'warn' | 'bad' | 'info'; children: ReactNode }) {
  return (
    <div className={`alert ${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
      <Icon name={tone === 'info' ? 'info' : 'alert'} size={15} />
      <div>{children}</div>
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

export function Search({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <div className="search">
      <Icon name="search" size={15} />
      <input className="input" type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function fmtDate(ms?: number, withDay = true): string {
  if (!ms) return 'sem data';
  return new Date(ms).toLocaleDateString('pt-BR', withDay ? { day: '2-digit', month: 'short', year: 'numeric' } : { month: 'short', year: 'numeric' });
}

export function fmtNum(n: number): string {
  return n.toLocaleString('pt-BR');
}
