import type { AccountRef, Comparison } from './types';
import { normalizeUsername } from './normalize';

function dedupe(list: AccountRef[]): Map<string, AccountRef> {
  const map = new Map<string, AccountRef>();
  for (const a of list) {
    const u = normalizeUsername(a.username);
    if (!u || map.has(u)) continue;
    map.set(u, { ...a, username: u });
  }
  return map;
}

/**
 * Compara seguidores e seguindo exclusivamente pelo @username.
 * Perfis protegidos saem das listas de ação e aparecem só na lista "Protegidos".
 */
export function compareLists(
  followers: AccountRef[],
  following: AccountRef[],
  protectedList: string[] = [],
  incomplete = false,
): Comparison {
  const fol = dedupe(followers);
  const ing = dedupe(following);
  const prot = new Set(protectedList.map((p) => normalizeUsername(p)).filter((p): p is string => !!p));

  const followersNotFollowedBack: AccountRef[] = [];
  const mutual: AccountRef[] = [];
  for (const [u, a] of fol) {
    if (ing.has(u)) mutual.push(a);
    else if (!prot.has(u)) followersNotFollowedBack.push(a);
  }
  const followingNotFollowingBack: AccountRef[] = [];
  for (const [u, a] of ing) {
    if (!fol.has(u) && !prot.has(u)) followingNotFollowingBack.push(a);
  }
  const byName = (a: AccountRef, b: AccountRef) => a.username.localeCompare(b.username);
  return {
    followersNotFollowedBack: followersNotFollowedBack.sort(byName),
    followingNotFollowingBack: followingNotFollowingBack.sort(byName),
    mutual: mutual.sort(byName),
    protectedAccounts: [...prot].sort(),
    incomplete,
  };
}

export function searchAccounts(list: AccountRef[], query: string): AccountRef[] {
  const q = query.trim().replace(/^@/, '').toLowerCase();
  if (!q) return list;
  return list.filter((a) => a.username.includes(q));
}
