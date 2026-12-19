// 紹介文とXの感想。古い intros.json / x-posts.json と、1作品1ファイルの src/data/intros/*.json の両方を読む
// 2026-12-19〜 紹介文は「5パート（見出しつき）」の sections 形式（INTRO_GUIDE.md）。古い text だけの紹介文もそのまま表示できる
import legacyIntros from '../data/intros.json';
import legacyX from '../data/x-posts.json';
import pvData from '../data/pv.json';
import songData from '../data/theme-songs.json';

/** 見出し候補（種類）。ラベルは見出しの上に小さく出す */
export const sectionLabels = {
  story: 'あらすじ',
  creators: '作った人たち',
  visuals: '作画・映像の評判',
  awards: '受賞・評価',
  history: '作品の歴史',
  breakout: '流行ったきっかけ',
  cast: 'キャラクターと声優',
  music: '主題歌・音楽',
  original: '原作との違い',
  recommend: 'こんな人におすすめ',
  world: '世界観・設定',
  global: '海外での人気',
} as const;
export type SectionType = keyof typeof sectionLabels;
export const awardIcons = ['grand-prize', 'category-prize', 'ranking', 'rank-1', 'rank-2', 'rank-3', 'selected'] as const;
export type Visual =
  | { kind: 'staff'; rows: { role: string; name: string }[] }
  | { kind: 'numbers'; items: { value: string; unit?: string; label: string }[] }
  | { kind: 'award'; icon: (typeof awardIcons)[number]; title: string; note?: string }
  | { kind: 'tags'; items: string[] }
  | { kind: 'youtube'; id: string; title: string };
export type IntroSection = { type: SectionType; heading: string; text: string; visuals?: Visual[] };

export type Intro = { text: string; sources: { name: string; url: string }[]; updatedAt: string; sections?: IntroSection[] };
export type XPost = { url: string };
type IntroFile = Partial<Intro> & { title?: string; xPosts?: XPost[] };

const files = import.meta.glob<{ default: IntroFile }>('../data/intros/*.json', { eager: true });

export const intros: Record<string, Intro> = { ...((legacyIntros as any).works ?? {}) };
export const xPosts: Record<string, XPost[]> = { ...((legacyX as any).works ?? {}) };
for (const [path, mod] of Object.entries(files)) {
  const key = path.split('/').pop()!.replace(/\.json$/, '');
  const d = mod.default;
  const sections = d?.sections?.length ? d.sections : undefined;
  // sections 形式でも、説明文（meta description など）用に本文をつないだ text を持たせる
  const text = sections ? sections.map((s) => s.text).join('\n\n') : d?.text;
  if (text) intros[key] = { text, sources: d.sources ?? [], updatedAt: d.updatedAt ?? '', sections };
  if (d?.xPosts?.length) xPosts[key] = [...(xPosts[key] ?? []), ...d.xPosts];
}

/** 公式YouTube（pv.json・theme-songs.json）にある動画だけ紹介文に出せる。id → チャンネル名 */
export const officialVideos = new Map<string, string>();
for (const e of Object.values((pvData as any).works ?? {}) as any[]) for (const v of e.videos ?? []) officialVideos.set(v.id, v.channel);
for (const e of Object.values((songData as any).works ?? {}) as any[])
  for (const g of e.groups ?? []) for (const s of g.songs ?? []) if (s.mv?.id) officialVideos.set(s.mv.id, s.mv.channel);
