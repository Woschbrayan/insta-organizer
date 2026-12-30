// Armazenamento 100% local (chrome.storage.local). Fora da extensão — por
// exemplo no `npm run dev` — usa localStorage para permitir pré-visualizar a interface.
import type { Batch, LogEntry, Settings, Snapshot } from '../core/types';
import { DEFAULT_SETTINGS } from '../core/types';

export interface StoreShape {
  /** Leituras feitas no Instagram, por conta. */
  snapshots: Record<string, Snapshot>;
  protected: string[];
  settings: Settings;
  batch: Batch | null;
  log: LogEntry[];
  likeSelection: string[];
}

const DEFAULTS: StoreShape = {
  snapshots: {},
  protected: [],
  settings: DEFAULT_SETTINGS,
  batch: null,
  log: [],
  likeSelection: [],
};

const hasChrome = typeof chrome !== 'undefined' && !!chrome.storage?.local;
const MAX_LOG = 5000;

export async function load<K extends keyof StoreShape>(key: K): Promise<StoreShape[K]> {
  if (hasChrome) {
    const r = await chrome.storage.local.get(key);
    return (r[key] ?? structuredClone(DEFAULTS[key])) as StoreShape[K];
  }
  const raw = localStorage.getItem(`wio:${key}`);
  return raw ? (JSON.parse(raw) as StoreShape[K]) : structuredClone(DEFAULTS[key]);
}

export async function save<K extends keyof StoreShape>(key: K, value: StoreShape[K]): Promise<void> {
  if (key === 'log') value = (value as LogEntry[]).slice(-MAX_LOG) as StoreShape[K];
  if (hasChrome) await chrome.storage.local.set({ [key]: value });
  else localStorage.setItem(`wio:${key}`, JSON.stringify(value));
}

export async function appendLog(entry: LogEntry): Promise<void> {
  const log = await load('log');
  log.push(entry);
  await save('log', log);
}

export async function loadAll(): Promise<StoreShape> {
  const keys = Object.keys(DEFAULTS) as (keyof StoreShape)[];
  const out = {} as Record<string, unknown>;
  for (const k of keys) out[k] = await load(k);
  return out as unknown as StoreShape;
}

export async function clearAll(): Promise<void> {
  if (hasChrome) await chrome.storage.local.clear();
  else Object.keys(localStorage).filter((k) => k.startsWith('wio:')).forEach((k) => localStorage.removeItem(k));
}
