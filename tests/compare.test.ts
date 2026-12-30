import { describe, expect, it } from 'vitest';
import { compareLists, searchAccounts } from '../src/core/compare';
import { normalizeUsername, usernameFromHref } from '../src/core/normalize';

const acc = (...u: string[]) => u.map((username) => ({ username }));

describe('normalização de @', () => {
  it('ignora @, caixa e espaços e lê links de perfil', () => {
    expect(normalizeUsername(' @Madu.Marinhoo ')).toBe('madu.marinhoo');
    expect(usernameFromHref('https://www.instagram.com/_u/wesley_souza_wss')).toBe('wesley_souza_wss');
    expect(usernameFromHref('https://www.instagram.com/p/ABC123/')).toBeNull();
  });
  it('rejeita nomes de exibição', () => {
    expect(normalizeUsername('Maria Eduarda Marinho')).toBeNull();
  });
});

describe('comparação das listas', () => {
  const followers = acc('ana', 'bruno', 'carla', 'Diego');
  const following = acc('ana', 'carla', 'eva', 'fabio');

  it('separa as três listas pelo @username', () => {
    const c = compareLists(followers, following);
    expect(c.followersNotFollowedBack.map((a) => a.username)).toEqual(['bruno', 'diego']);
    expect(c.followingNotFollowingBack.map((a) => a.username)).toEqual(['eva', 'fabio']);
    expect(c.mutual.map((a) => a.username)).toEqual(['ana', 'carla']);
  });

  it('não confunde contas com o mesmo nome de exibição', () => {
    const c = compareLists([{ username: 'joao.silva' }], [{ username: 'joao_silva' }]);
    expect(c.mutual).toHaveLength(0);
    expect(c.followersNotFollowedBack).toHaveLength(1);
    expect(c.followingNotFollowingBack).toHaveLength(1);
  });

  it('remove duplicados entre partes', () => {
    const c = compareLists(acc('ana', 'ANA', '@ana'), acc());
    expect(c.followersNotFollowedBack).toHaveLength(1);
  });

  it('busca por parte do @', () => {
    expect(searchAccounts(acc('madu.marinhoo', 'bruno'), '@madu').map((a) => a.username)).toEqual(['madu.marinhoo']);
  });
});

describe('proteção de perfis', () => {
  it('perfis protegidos saem das listas de ação', () => {
    const c = compareLists(acc('bruno', 'wesley_souza_wss'), acc('eva'), ['@Wesley_Souza_WSS', 'eva']);
    expect(c.followersNotFollowedBack.map((a) => a.username)).toEqual(['bruno']);
    expect(c.followingNotFollowingBack).toHaveLength(0);
    expect(c.protectedAccounts).toEqual(['eva', 'wesley_souza_wss']);
  });
});
