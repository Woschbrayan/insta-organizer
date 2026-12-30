import type { LikedPost } from './types';
import { fold } from './normalize';

export interface LikeFilter {
  query?: string;
  months?: number[];
  year?: number;
}

/** Filtra curtidas por texto (@ autor ou link) e por mês/ano quando houver data. */
export function filterLikes(likes: LikedPost[], f: LikeFilter): LikedPost[] {
  const q = fold(f.query ?? '').trim().replace(/^@/, '');
  return likes.filter((l) => {
    if (q && !fold(`${l.author ?? ''} ${l.url}`).includes(q)) return false;
    if (f.months?.length || f.year) {
      if (!l.timestamp) return false;
      const d = new Date(l.timestamp);
      if (f.months?.length && !f.months.includes(d.getMonth())) return false;
      if (f.year && d.getFullYear() !== f.year) return false;
    }
    return true;
  });
}

/** Se o comando não disse o ano, usa o ano mais recente que tem curtidas naqueles meses. */
export function inferYear(likes: LikedPost[], months?: number[]): number | undefined {
  const years = likes
    .filter((l) => l.timestamp && (!months?.length || months.includes(new Date(l.timestamp).getMonth())))
    .map((l) => new Date(l.timestamp!).getFullYear());
  return years.length ? Math.max(...years) : undefined;
}

export const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
