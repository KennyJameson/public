// 制作会社ページ（/studio/<名前>/）：Wikidata のアニメ制作会社（P272）から自動で作る
import { catalog, availability, type CatalogWork } from './catalog';
import { franchiseOfAnime, indexableParent, isUpcoming, type Franchise } from './franchise';

export type StudioWork = { w: CatalogWork; f: Franchise | undefined };
export type Studio = { name: string; slug: string; works: StudioWork[]; indexableCount: number };

/** URLに使う名前（空白はハイフン、/ は取る） */
export const studioSlug = (name: string) => name.trim().replace(/\s+/g, '-').replace(/[\/?#%]/g, '');

const map = new Map<string, Studio>();
for (const w of catalog) {
  for (const name of w.studios ?? []) {
    const slug = studioSlug(name);
    if (!slug) continue;
    const s = map.get(slug) ?? (map.set(slug, { name, slug, works: [], indexableCount: 0 }), map.get(slug)!);
    s.works.push({ w, f: franchiseOfAnime.get(w.id) });
  }
}
for (const s of map.values()) {
  s.works.sort((a, b) => (b.w.start ?? '').localeCompare(a.w.start ?? ''));
  s.indexableCount = new Set(s.works.filter((x) => x.f && indexableParent(x.f)).map((x) => x.f!.key)).size;
}
/** ページを作る制作会社（3作品以上） */
export const studios = [...map.values()].filter((s) => s.works.length >= 3).sort((a, b) => b.works.length - a.works.length);
/** 検索エンジンに出す制作会社：情報のそろった（indexしている）作品が3つ以上 */
export const indexableStudio = (s: Studio) => s.indexableCount >= 3;
export const studioOf = (name: string) => map.get(studioSlug(name)) ?? null;
export const studioHref = (name: string) => {
  const s = studioOf(name);
  return s && s.works.length >= 3 ? `/studio/${s.slug}/` : null;
};
/** 放送予定（未来）と、最近始まった作品（4か月以内） */
export const recentCutoff = () => {
  const d = new Date(Date.now() + 9 * 3600 * 1000 - 120 * 86400 * 1000);
  return d.toISOString().slice(0, 10);
};
export const isVodChecked = (w: CatalogWork) => !!availability[w.id];
export { isUpcoming };
