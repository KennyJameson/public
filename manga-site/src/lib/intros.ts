// 紹介文とXの感想。古い intros.json / x-posts.json と、1作品1ファイルの src/data/intros/*.json、
// Xの感想の追い足し src/data/x-extra/*.json を読む
import legacyIntros from '../data/intros.json';
import legacyX from '../data/x-posts.json';

export type Intro = { text: string; sources: { name: string; url: string }[]; updatedAt: string };
// media: 'anime' はアニメの感想、'manga' は漫画の感想。無いものはアニメ扱い（XPosts.astro の media で絞り込む）
export type XPost = { url: string; media?: 'anime' | 'manga' };
type IntroFile = Intro & { title?: string; xPosts?: XPost[] };

const files = import.meta.glob<{ default: IntroFile }>('../data/intros/*.json', { eager: true });
const extras = import.meta.glob<{ default: { xPosts?: XPost[] } }>('../data/x-extra/*.json', { eager: true });

export const intros: Record<string, Intro> = { ...((legacyIntros as any).works ?? {}) };
export const xPosts: Record<string, XPost[]> = { ...((legacyX as any).works ?? {}) };
for (const [path, mod] of Object.entries(files)) {
  const key = path.split('/').pop()!.replace(/\.json$/, '');
  const d = mod.default;
  if (d?.text) intros[key] = { text: d.text, sources: d.sources ?? [], updatedAt: d.updatedAt };
  if (d?.xPosts?.length) xPosts[key] = [...(xPosts[key] ?? []), ...d.xPosts];
}
// 追い足し分（URLの重複は表示側 XPosts.astro で除く）
for (const [path, mod] of Object.entries(extras)) {
  const key = path.split('/').pop()!.replace(/\.json$/, '');
  const xs = mod.default?.xPosts ?? [];
  if (xs.length) xPosts[key] = [...(xPosts[key] ?? []), ...xs];
}
