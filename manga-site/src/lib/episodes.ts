// 各話リスト（episodes.json）。話数・サブタイトル・放送日の事実だけ（あらすじは載せない）。
import data from '../data/episodes.json';
import { animeOf, type Franchise } from './franchise';

export type Episode = { no: number; title: string; date?: string };
export type EpSeason = { label: string; broadcastNote?: string; episodes: Episode[] };
type Entry = { checkedAt: string; source: { name: string; url: string }; seasons: EpSeason[] };
const works = (data as unknown as { works: Record<string, Entry> }).works;

export const episodesOf = (f: Franchise) =>
  animeOf(f).map((w) => works[w.id] ?? (w.officialKey ? works[w.officialKey] : undefined)).filter((e): e is Entry => !!e);
