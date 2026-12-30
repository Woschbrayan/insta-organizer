// Interpretação local (sem serviços externos) dos comandos em português do agente.

import { fold, normalizeUsername } from './normalize';

export type ListView = 'followersNotFollowedBack' | 'followingNotFollowingBack' | 'mutual' | 'protected';

export type Command =
  | { type: 'show'; list: ListView }
  | { type: 'batch'; action: 'removeFollower' | 'unfollow'; limit?: number; startFrom?: string }
  | { type: 'clarify'; question: string; options: { label: string; command: Command }[] }
  | { type: 'setStart'; username: string }
  | { type: 'protect'; usernames: string[]; on: boolean }
  | { type: 'showLikes'; months?: number[]; year?: number }
  | { type: 'unlikeSelected' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'help' }
  | { type: 'unknown'; text: string };

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const NUMBER_WORDS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, cinco: 5, dez: 10, quinze: 15, vinte: 20, trinta: 30,
  quarenta: 40, cinquenta: 50, sessenta: 60, cem: 100, duzentos: 200, trezentos: 300, quinhentos: 500, mil: 1000,
};

const RE = {
  unfollow: /\b(deix\w* de seguir|par\w* de seguir|dessegu\w*|unfollow\w*)\b/,
  removeVerb: /\b(remov\w*|tir[ae]\w*|apag\w*|exclu\w*|limp\w*|elimin\w*)\b/,
  followerWord: /\bseguidor(es|a|as)?\b/,
  notFollowMe: /\bnao (me )?seguem?\b|\bnao me segue\b/,
  iDontFollow: /\b(eu )?nao sigo\b|\bque nao sigo\b/,
  mutual: /\bmutu\w*|\bse seguem\b|\bnos dois\b|\btambem sigo\b|\bme seguem? e (que )?eu sigo\b|\bsigo e (que )?me seguem?\b/,
  protectedList: /\bprotegid\w*/,
  unprotect: /\b(desproteg\w*|tir\w* da protec\w*|remov\w* da protec\w*)\b/,
  protect: /\b(proteg\w*|nao mex\w* n\w*|preserv\w*|mant\w*)\b/,
  likes: /\bcurtid\w*|\blikes?\b/,
  unlike: /\b(descurt\w*|remov\w* (a |as )?curtid\w*|tir\w* (a |as )?curtid\w*|unlike)\b/,
  pause: /^(pausa\w*|pause|pare|para|parar|stop|espera\w*)\b/,
  resume: /\b(continu\w* de onde parou|retom\w*|continu\w*|prossig\w*|segue de onde parou)\b/,
  startFrom: /\b(a partir d[aoe]s?|comecando (em|n[ao]|por|pel[ao])|come[cç]\w* (em|n[ao]|por|pel[ao]))\b/,
  help: /\b(ajuda|help|o que (voce )?(sabe|faz|consegue))\b/,
};

function extractHandles(original: string): string[] {
  const handles = [...original.matchAll(/@([A-Za-z0-9._]{1,30})/g)]
    .map((m) => normalizeUsername(m[1]))
    .filter((u): u is string => !!u);
  return [...new Set(handles.map((h) => h.replace(/\.$/, '')))];
}

export function extractLimit(text: string): number | undefined {
  const t = fold(text);
  const digit = t.match(/\b(ate|no maximo|maximo|max|limite( de)?|so|apenas|primeir[oa]s?)\s*(\d{1,6})\b/) ?? t.match(/\b(\d{1,6})\s*(primeir[oa]s?|seguidores|contas|perfis|pessoas|publicac\w*|curtidas)\b/);
  if (digit) return Number(digit[3] ?? digit[1]);
  const word = t.match(/\b(ate|no maximo|maximo)\s+([a-z]+)\b/);
  if (word && NUMBER_WORDS[word[2]]) return NUMBER_WORDS[word[2]];
  const any = t.match(/\b(\d{1,6})\b/);
  return any && !/\b20\d{2}\b/.test(any[1]) ? Number(any[1]) : undefined;
}

export function extractMonths(text: string): { months?: number[]; year?: number } {
  const t = fold(text);
  const year = t.match(/\b(20\d{2})\b/);
  const found: number[] = [];
  const range = t.match(new RegExp(`\\b(${MONTHS.join('|')})\\b\\s+(?:a|ate)\\s+\\b(${MONTHS.join('|')})\\b`));
  if (range) {
    const a = MONTHS.indexOf(range[1]);
    const b = MONTHS.indexOf(range[2]);
    for (let i = a; i <= (b >= a ? b : b + 12); i++) found.push(i % 12);
  } else {
    MONTHS.forEach((m, i) => {
      if (new RegExp(`\\b${m}\\b`).test(t)) found.push(i);
    });
  }
  return { months: found.length ? found : undefined, year: year ? Number(year[1]) : undefined };
}

const removeFollowerOpt = (limit?: number, startFrom?: string): { label: string; command: Command } => ({
  label: 'Remover seguidor (quem me segue e eu não sigo)',
  command: { type: 'batch', action: 'removeFollower', limit, startFrom },
});
const unfollowOpt = (limit?: number, startFrom?: string): { label: string; command: Command } => ({
  label: 'Deixar de seguir (quem eu sigo e não me segue)',
  command: { type: 'batch', action: 'unfollow', limit, startFrom },
});

export function parseCommand(input: string): Command {
  const original = input.trim();
  const t = fold(original).replace(/[!?.,;]+(\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return { type: 'unknown', text: input };

  const handles = extractHandles(original);

  if (RE.help.test(t)) return { type: 'help' };

  // Curtidas antes de "remover", para "remove as curtidas" não virar ação de seguidor.
  if (RE.unlike.test(t)) return { type: 'unlikeSelected' };

  // Proteção vem antes de qualquer ação: ela sempre prevalece.
  if (handles.length && RE.unprotect.test(t)) return { type: 'protect', usernames: handles, on: false };
  if (handles.length && RE.protect.test(t) && !RE.startFrom.test(t)) return { type: 'protect', usernames: handles, on: true };

  const wantsUnfollow = RE.unfollow.test(t);
  const wantsRemove = RE.removeVerb.test(t);
  const limit = wantsUnfollow || wantsRemove ? extractLimit(t) : undefined;
  const startFrom = RE.startFrom.test(t) ? handles[0] : undefined;

  if (wantsUnfollow) {
    if (RE.iDontFollow.test(t) && !RE.notFollowMe.test(t)) {
      return {
        type: 'clarify',
        question: '"Deixar de seguir" só vale para quem você segue. Quis dizer remover seguidores que você não segue de volta?',
        options: [unfollowOpt(limit, startFrom), removeFollowerOpt(limit, startFrom)],
      };
    }
    return { type: 'batch', action: 'unfollow', limit, startFrom };
  }

  if (wantsRemove) {
    const mentionsFollower = RE.followerWord.test(t);
    const saysIDontFollow = RE.iDontFollow.test(t);
    const saysNotFollowMe = RE.notFollowMe.test(t);
    if (mentionsFollower && saysIDontFollow && !saysNotFollowMe) {
      return { type: 'batch', action: 'removeFollower', limit, startFrom };
    }
    if (mentionsFollower && !saysNotFollowMe && !saysIDontFollow) {
      return {
        type: 'clarify',
        question: 'Quais seguidores devo remover? Só posso agir em quem te segue e você não segue de volta.',
        options: [removeFollowerOpt(limit, startFrom)],
      };
    }
    // "remove quem não me segue de volta", "limpa a lista" etc. → ambíguo.
    return {
      type: 'clarify',
      question: 'Esse comando pode significar duas ações diferentes. Qual você quer?',
      options: [removeFollowerOpt(limit, startFrom), unfollowOpt(limit, startFrom)],
    };
  }

  if (RE.pause.test(t)) return { type: 'pause' };

  if (RE.startFrom.test(t) && handles[0]) return { type: 'setStart', username: handles[0] };
  if (RE.resume.test(t)) return { type: 'resume' };

  if (RE.likes.test(t)) return { type: 'showLikes', ...extractMonths(t) };

  if (RE.protectedList.test(t)) return { type: 'show', list: 'protected' };
  if (RE.mutual.test(t)) return { type: 'show', list: 'mutual' };
  if (RE.notFollowMe.test(t)) return { type: 'show', list: 'followingNotFollowingBack' };
  if (RE.iDontFollow.test(t)) return { type: 'show', list: 'followersNotFollowedBack' };

  return { type: 'unknown', text: input };
}

export const COMMAND_EXAMPLES = [
  'Mostra quem não me segue de volta',
  'Mostra seguidores que eu não sigo',
  'Remove até 200 seguidores que eu não sigo de volta',
  'Deixa de seguir até 50 que não me seguem',
  'Continua a partir da @madu.marinhoo',
  'Protege @wesley_souza_wss',
  'Mostra minhas curtidas de janeiro e fevereiro',
  'Descurte só as publicações que eu marquei',
  'Pausa',
  'Continua de onde parou',
];
