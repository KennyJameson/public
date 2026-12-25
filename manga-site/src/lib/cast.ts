// アニメのキャスト（声優・役名）と声優ページ（/seiyu/<slug>/）。
// データ：Wikidata（scripts/fetch-cast.mjs → catalog/cast.json）。公式サイトで確認したキャスト（official.json）があればそちらを優先。
import castData from '../data/catalog/cast.json';
import { animeFranchises, animeOf, indexableAnime, type Franchise } from './franchise';
import { officialOf } from './official';
import indexFreeze from '../data/index-freeze.json';
import type { CatalogWork } from './catalog';
import { recentViewsOf } from './extras';

type Person = { name: string; kana: string | null; en: string | null };
const data = castData as unknown as { works: Record<string, { va: string; role: string | null }[]>; people: Record<string, Person> };
const people = data.people ?? {};
const castWorks = data.works ?? {};

export type Seiyu = { id: string; slug: string; name: string; kana: string | null; works: { f: Franchise; roles: string[]; start: string | null; first: string | null }[]; famous: Franchise | null };

/** 声優ページを作る最低出演作品数（薄いページを作らない） */
export const SEIYU_MIN_WORKS = 3;

const slugify = (s: string) =>
  s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// 声優ID → 出演した作品（シリーズ単位）
const byPerson = new Map<string, Map<string, { f: Franchise; roles: Set<string>; start: string | null; first: string | null }>>();
const nameToId = new Map<string, string>();
for (const [id, p] of Object.entries(people)) nameToId.set(p.name.replace(/\s/g, ''), id);

const starts = (ws: CatalogWork[]) => ws.map((w) => w.start).filter((d): d is string => !!d).sort();
for (const f of animeFranchises) {
  const ws = animeOf(f);
  for (const w of ws) {
    for (const c of castWorks[w.id] ?? []) {
      const m = byPerson.get(c.va) ?? new Map();
      byPerson.set(c.va, m);
      const st = starts(ws);
      const e = m.get(f.key) ?? { f, roles: new Set<string>(), start: st[st.length - 1] ?? null, first: st[0] ?? null };
      if (c.role) e.roles.add(c.role);
      m.set(f.key, e);
    }
  }
}

const usedSlugs = new Set<string>();
export const seiyuList: Seiyu[] = [...byPerson.entries()]
  .filter(([, m]) => m.size >= SEIYU_MIN_WORKS)
  .map(([id, m]) => {
    const p = people[id];
    let slug = (p.en && slugify(p.en)) || id.toLowerCase();
    if (usedSlugs.has(slug)) slug = `${slug}-${id.toLowerCase()}`;
    usedSlugs.add(slug);
    const works = [...m.values()]
      .map((e) => ({ f: e.f, roles: [...e.roles], start: e.start, first: e.first }))
      .sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''));
    // 代表作：日本語版Wikipediaで今いちばん見られている作品
    const famous = [...works].sort((a, b) => recentViewsOf(b.f) - recentViewsOf(a.f))[0]?.f ?? null;
    return { id, slug, name: p.name, kana: p.kana, works, famous };
  })
  .sort((a, b) => b.works.length - a.works.length);
const seiyuById = new Map(seiyuList.map((s) => [s.id, s]));
export const seiyuHref = (s: Seiyu) => `/seiyu/${s.slug}/`;

/** 名前から読みがなと声優ページを引く（公式サイトのキャスト表記 → Wikidata の人物） */
export const seiyuPersonOf = (name: string): { kana: string | null; page: Seiyu | null } => {
  const id = nameToId.get(name.replace(/\s/g, ''));
  return { kana: (id && people[id]?.kana) || null, page: (id && seiyuById.get(id)) || null };
};

export type CastRow = { role: string | null; name: string; seiyu: Seiyu | null };

/** 作品（シリーズ）のキャスト。公式サイトで確認したキャストがあれば先に、続けてWikidataの主要キャスト順 */
export const castOf = (f: Franchise): CastRow[] => {
  const rows: CastRow[] = [];
  const seen = new Set<string>();
  const add = (name: string, role: string | null, id?: string) => {
    const key = name.replace(/\s/g, '');
    if (seen.has(key)) {
      const r = rows.find((x) => x.name.replace(/\s/g, '') === key);
      if (r && !r.role && role) r.role = role;
      return;
    }
    seen.add(key);
    const sid = id ?? nameToId.get(key);
    rows.push({ role, name, seiyu: sid ? seiyuById.get(sid) ?? null : null });
  };
  // 新しいシリーズの公式キャストを優先
  for (const w of [...animeOf(f)].reverse()) for (const c of officialOf(w)?.cast ?? []) add(c.name, c.role);
  // TVシリーズ → 映画 の順（主要キャストが先に来やすい）
  const ws = [...animeOf(f)].sort((a, b) => Number(/映画/.test(a.type ?? '')) - Number(/映画/.test(b.type ?? '')));
  for (const w of ws) for (const c of castWorks[w.id] ?? []) { const p = people[c.va]; if (p) add(p.name, c.role, c.va); }
  return rows;
};

/** その声優とよく共演している声優（共演作品数の多い順） */
export const coStarsOf = (s: Seiyu, max = 6) => {
  const keys = new Set(s.works.map((x) => x.f.key));
  const count = new Map<string, number>();
  for (const o of seiyuList) {
    if (o.id === s.id) continue;
    const n = o.works.filter((x) => keys.has(x.f.key)).length;
    if (n >= 2) count.set(o.id, n);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([id, n]) => ({ s: seiyuById.get(id)!, n }));
};

/** 声優一覧（/seiyu/）に載せるか：検索に出している作品に2作品以上出演 */
export const listedSeiyu = (s: Seiyu) => s.works.filter((x) => indexableAnime(x.f)).length >= 2;

/** 声優ページを検索エンジンに出す最低出演作品数。これより少ないページは作品名の一覧だけに近く薄いので、サイト内だけで見せる */
export const SEIYU_INDEX_MIN_WORKS = 11;

/** 声優ページを検索エンジンに出すか。2026-12-25から全員分を出していない（検索に出たページが0だったため。戻す時は src/data/index-freeze.json の seiyu を true に） */
export const indexableSeiyu = (s: Seiyu) => indexFreeze.seiyu && listedSeiyu(s) && s.works.length >= SEIYU_INDEX_MIN_WORKS;
