// 紹介文とXの感想。古い intros.json / x-posts.json と、1作品1ファイルの src/data/intros/*.json の両方を読む
import legacyIntros from '../data/intros.json';
import legacyX from '../data/x-posts.json';

export type Intro = { text: string; sources: { name: string; url: string }[]; updatedAt: string };
export type XPost = { url: string };
type IntroFile = Intro & { title?: string; xPosts?: XPost[] };

const files = import.meta.glob<{ default: IntroFile }>('../data/intros/*.json', { eager: true });

export const intros: Record<string, Intro> = { ...((legacyIntros as any).works ?? {}) };
export const xPosts: Record<string, XPost[]> = { ...((legacyX as any).works ?? {}) };
for (const [path, mod] of Object.entries(files)) {
  const key = path.split('/').pop()!.replace(/\.json$/, '');
  const d = mod.default;
  if (d?.text) intros[key] = { text: d.text, sources: d.sources ?? [], updatedAt: d.updatedAt };
  if (d?.xPosts?.length) xPosts[key] = [...(xPosts[key] ?? []), ...d.xPosts];
}
