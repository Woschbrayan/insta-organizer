// Normalização de @username. Nunca use nome de exibição para comparar contas.

const USERNAME_RE = /^[a-z0-9._]{1,30}$/;

/** Converte "@Fulano", "fulano " ou um link de perfil no @ canônico (minúsculo, sem @). */
export function normalizeUsername(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let s = String(raw).trim();
  const fromUrl = usernameFromHref(s);
  if (fromUrl) return fromUrl;
  s = s.replace(/^@+/, '').toLowerCase();
  return USERNAME_RE.test(s) ? s : null;
}

const RESERVED = new Set([
  'p', 'reel', 'reels', 'stories', 'explore', 'accounts', 'direct', 'tv', 'your_activity', '_u', 'about', 'legal',
]);

/** Extrai o @ de links como https://www.instagram.com/fulano/ ou https://www.instagram.com/_u/fulano. */
export function usernameFromHref(href: string | undefined | null): string | null {
  if (!href) return null;
  const m = String(href).match(/instagram\.com\/(?:_u\/)?([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/);
  if (!m) return null;
  const u = m[1].toLowerCase();
  if (RESERVED.has(u)) return null;
  return USERNAME_RE.test(u) ? u : null;
}

/** Remove acentos e baixa a caixa (útil para comandos e buscas). */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
