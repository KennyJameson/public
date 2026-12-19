// アニメの主題歌（theme-songs.json）。曲名・歌手は公式発表の事実だけ、MVは公式YouTubeチャンネルの動画IDだけ。
import data from '../data/theme-songs.json';
import { animeOf, type Franchise } from './franchise';

export type Song = { type: string; title: string; artist: string; mv?: { id: string; channel: string } };
export type SongGroup = { label: string; date?: string; songs: Song[] };
type Entry = { checkedAt: string; groups: SongGroup[] };
const works = (data as unknown as { works: Record<string, Entry> }).works;

/** 作品（シリーズ全体）の主題歌を古い順に。無ければ [] */
export const themeSongsOf = (f: Franchise): { groups: SongGroup[]; checkedAt: string | null } => {
  const entries = animeOf(f).map((w) => works[w.id] ?? (w.officialKey ? works[w.officialKey] : undefined)).filter((e): e is Entry => !!e);
  const groups = entries.flatMap((e) => e.groups).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  const checkedAt = entries.map((e) => e.checkedAt).sort().pop() ?? null;
  return { groups, checkedAt };
};
