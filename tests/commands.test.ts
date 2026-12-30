import { describe, expect, it } from 'vitest';
import { parseCommand } from '../src/core/commands';

describe('comandos em português', () => {
  it('mostra quem não me segue de volta', () => {
    expect(parseCommand('Mostra quem não me segue de volta.')).toEqual({ type: 'show', list: 'followingNotFollowingBack' });
  });
  it('remove seguidores com limite', () => {
    expect(parseCommand('Remove até 200 seguidores que eu não sigo de volta.')).toEqual({
      type: 'batch', action: 'removeFollower', limit: 200, startFrom: undefined,
    });
  });
  it('deixar de seguir nunca vira remover seguidor', () => {
    const c = parseCommand('Deixa de seguir até 50 que não me seguem');
    expect(c).toMatchObject({ type: 'batch', action: 'unfollow', limit: 50 });
  });
  it('pergunta quando o comando é ambíguo', () => {
    const c = parseCommand('Remove quem não me segue de volta');
    expect(c.type).toBe('clarify');
    if (c.type === 'clarify') {
      expect(c.options.map((o) => (o.command as { action: string }).action)).toEqual(['removeFollower', 'unfollow']);
    }
  });
  it('ponto inicial', () => {
    expect(parseCommand('Continua a partir da @madu.marinhoo.')).toEqual({ type: 'setStart', username: 'madu.marinhoo' });
  });
  it('protege perfil', () => {
    expect(parseCommand('Protege @wesley_souza_wss.')).toEqual({ type: 'protect', usernames: ['wesley_souza_wss'], on: true });
    expect(parseCommand('Desprotege @wesley_souza_wss')).toEqual({ type: 'protect', usernames: ['wesley_souza_wss'], on: false });
  });
  it('curtidas por mês', () => {
    expect(parseCommand('Mostra minhas curtidas de janeiro e fevereiro.')).toEqual({ type: 'showLikes', months: [0, 1], year: undefined });
    expect(parseCommand('curtidas de março a maio de 2025')).toEqual({ type: 'showLikes', months: [2, 3, 4], year: 2025 });
  });
  it('descurtir só a seleção', () => {
    expect(parseCommand('Descurte só as publicações que eu marquei.')).toEqual({ type: 'unlikeSelected' });
  });
  it('pausa e retomada', () => {
    expect(parseCommand('Pausa.')).toEqual({ type: 'pause' });
    expect(parseCommand('Continua de onde parou.')).toEqual({ type: 'resume' });
  });
  it('lista mútua e protegidos', () => {
    expect(parseCommand('mostra quem me segue e eu também sigo')).toEqual({ type: 'show', list: 'mutual' });
    expect(parseCommand('mostra os protegidos')).toEqual({ type: 'show', list: 'protected' });
  });
});
