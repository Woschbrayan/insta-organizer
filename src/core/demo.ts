// Dados 100% fictícios, usados só quando a interface roda fora do Chrome (npm run dev).
import type { CollectedLikes, CollectedList } from './types';

export const DEMO_ACCOUNT = 'conta.demo';

const followers = ['ana.ficticia', 'bruno_teste', 'carla.exemplo', 'diego.demo', 'madu.marinhoo', 'edu_ficticio', 'fernanda.demo', 'gabi.teste', 'wesley_souza_wss', 'helena.exemplo', 'igor_demo', 'julia.ficticia'];
const following = ['ana.ficticia', 'carla.exemplo', 'gabi.teste', 'loja.exemplo', 'marca_demo', 'perfil.antigo', 'wesley_souza_wss', 'zeca.teste'];

const name = (u: string) => u.split(/[._]/)[0].replace(/^\w/, (c) => c.toUpperCase()) + ' (fictício)';

export function demoList(kind: 'followers' | 'following'): CollectedList {
  const list = kind === 'followers' ? followers : following;
  return {
    items: list.map((username) => ({ username, fullName: name(username), iFollow: kind === 'following' || following.includes(username) })),
    total: list.length,
    complete: true,
    at: Date.now(),
  };
}

export function demoLikes(): CollectedLikes {
  return {
    items: ['C1aaaaaaaa1', 'C1bbbbbbbb2', 'C1cccccccc3', 'C1dddddddd4', 'C1eeeeeeee5', 'C1ffffffff6'].map((c) => ({ url: `https://www.instagram.com/p/${c}/` })),
    complete: true,
    at: Date.now(),
  };
}
