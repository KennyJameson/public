// アニメ一覧（anime.json）を「原作（作品）ごと」に束ねて franchises.json を作る。
//   親ページ /<slug>/ → アニメ /<slug>/anime/ ・漫画 /<slug>/manga/
// URLのslugは前回の franchises.json から引き継ぐ（一度公開したURLを変えない）。
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';

const anime = JSON.parse(await readFile('src/data/catalog/anime.json', 'utf8')).works;
const overrides = JSON.parse(await readFile('src/data/slug-overrides.json', 'utf8')).slugs;
const mangaWorks = JSON.parse(await readFile('src/data/catalog/manga-works.json', 'utf8').catch(() => '{"works":[]}')).works;
const prev = await loadState('franchises.json', { groups: [] });
// slugの決め方を変えたら SLUG_VERSION を上げる（前回のslugを引き継がずに作り直す）
const SLUG_VERSION = 2;
const prevSlug = new Map(prev.slugVersion === SLUG_VERSION ? prev.groups.map((g) => [g.key, g.slug]) : []);

// サイト内で使っているパスとぶつかるslugは使わない
const RESERVED = new Set(['anime', 'manga', 'about', 'privacy', 'data', 'works', 'year', 'sitemap', 'robots', 'favicon', 'search', 'og']);

const byId = new Map(anime.map((w) => [w.id, w]));

// 1) まずは「原作」でまとめる。原作が別のアニメ（劇場版の元のTV版など）なら、そのアニメの原作までたどる
const rootOf = (w, depth = 0) => {
  const b = w.basedOn[0];
  if (!b) return { id: w.id, title: w.title, en: w.en ?? null, isAnime: true };
  const parent = byId.get(b.id);
  if (parent && depth < 5) return rootOf(parent, depth + 1);
  return { id: b.id, title: b.title, en: b.en ?? null, isAnime: false };
};

const groups = new Map();
for (const w of anime) {
  const r = rootOf(w);
  const g = groups.get(r.id) ?? { key: r.id, title: r.title, en: r.en, originals: [], anime: [] };
  if (!r.isAnime) {
    for (const b of w.basedOn) if (!g.originals.some((o) => o.id === b.id)) g.originals.push({ id: b.id, title: b.title });
  }
  g.anime.push(w.id);
  groups.set(r.id, g);
}

// 2) 同じ名前のまとめ（原作のIDが別々に登録されているもの）と、
//    「呪術廻戦 0」「劇場版 呪術廻戦 …」「「鬼滅の刃」…」のように別のまとめの名前＋区切りで始まるものは、そちらに合流
const norm = (t) => t.replace(/^(劇場版|映画|特別版|総集編|TVアニメ)[\s　]*/, '').replace(/^[「『]/, '').trim();
const SEP = /^[\s　「」『』（(：:～〜\-―!！?？・]/;
const merge = (h, g) => {
  h.anime.push(...g.anime);
  for (const o of g.originals) if (!h.originals.some((x) => x.id === o.id)) h.originals.push(o);
  h.en ??= g.en;
  groups.delete(g.key);
};
// 原作のあるまとめを優先して受け皿にする
const sameTitle = new Map();
for (const g of [...groups.values()].sort((a, b) => b.originals.length - a.originals.length || b.anime.length - a.anime.length)) {
  const h = sameTitle.get(g.title);
  if (h) merge(h, g);
  else sameTitle.set(g.title, g);
}
const titleIndex = [...groups.values()].filter((g) => g.title.length >= 3).sort((a, b) => b.title.length - a.title.length);
for (const g of [...groups.values()]) {
  if (!groups.has(g.key)) continue;
  const t = norm(g.title);
  const h = titleIndex.find((x) => x !== g && groups.has(x.key) && t.startsWith(x.title) && t.length > x.title.length && SEP.test(t.slice(x.title.length)));
  if (h) merge(h, g);
}

// 2.5) アニメ化されていない漫画（manga-works.json）も1作品1まとめで加える。アニメのまとめと重なるものは除く
const animeOriginal = new Set([...groups.values()].flatMap((g) => [g.key, ...g.originals.map((o) => o.id)]));
const animeTitle = new Set([...groups.values()].map((g) => g.title));
let mangaOnly = 0;
for (const m of mangaWorks) {
  if (animeOriginal.has(m.id) || animeTitle.has(m.title) || groups.has(m.id)) continue;
  groups.set(m.id, { key: m.id, title: m.title, en: m.en ?? null, originals: [{ id: m.id, title: m.title }], anime: [], mangaOnly: true });
  mangaOnly++;
}

// 2.8) 原作の名前がどのアニメの題名にも出てこない（紅の豚←飛行艇時代、ハウルの動く城←魔法使いハウルと火の悪魔など）
//      なら、ページの名前は一番人気のアニメの題名にする
const tn = (t) => (t ?? '').normalize('NFKC').replace(/[\s　・!！?？「」『』]/g, '');
const topAnime = (g) => g.anime.map((id) => byId.get(id)).filter(Boolean).sort((a, b) => (b.links ?? 0) - (a.links ?? 0))[0];
for (const g of groups.values()) {
  if (g.mangaOnly || !g.anime.length) continue;
  const top = topAnime(g);
  // アニメが1作品だけのとき（映画1本など）に限る。シリーズ物は原作名のまま
  g.originalInTitles = g.anime.length > 1 || g.anime.some((id) => tn(byId.get(id)?.title).includes(tn(g.title)));
  if (!g.originalInTitles && top) {
    g.title = top.title;
    g.en = top.en ?? g.en;
  }
}

// 3) slug を決める（固定指定 → 前回 → 英語名 → ID）
const slugify = (s) =>
  (s ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
const used = new Set();
const ordered = [...groups.values()].sort((a, b) => (overrides[b.key] ? 1 : 0) - (overrides[a.key] ? 1 : 0) || (prevSlug.has(b.key) ? 1 : 0) - (prevSlug.has(a.key) ? 1 : 0));
for (const g of ordered) {
  // 前回がIDのままのslugなら、英語名が取れたときに英字のslugへ切り替える
  const before = prevSlug.get(g.key);
  const idLike = (x) => !x || /^q\d+/.test(x);
  // 英語名: 原作名と一番人気のアニメの題名が同じなら短いほう（ポケモン→Pokémon、風立ちぬ→The Wind Rises）、
  //   原作名がアニメの題名に出てくるなら原作の英語名、出てこなければ一番人気のアニメの英語名（紅の豚→Porco Rosso）
  const top = g.mangaOnly ? null : topAnime(g);
  let en = g.en;
  if (top && tn(top.title) === tn(g.title)) en = [g.en, top.en].filter(Boolean).sort((a, b) => a.length - b.length)[0];
  else if (top && g.originalInTitles === false) en = top.en ?? g.en;
  const ens = [slugify(en)].filter((x) => x && x.length >= 2);
  const candidates = [overrides[g.key], idLike(before) ? null : before, ...ens, before].filter((s) => s && !RESERVED.has(s) && !/^\d+$/.test(s));
  let slug = candidates.find((s) => !used.has(s));
  if (!slug) slug = candidates[0] ? `${candidates[0]}-${g.key.toLowerCase()}` : g.key.toLowerCase();
  used.add(slug);
  g.slug = slug;
}

// アニメは放送・公開順に
const start = (id) => byId.get(id)?.start ?? '9999';
for (const g of groups.values()) g.anime.sort((a, b) => start(a).localeCompare(start(b)));

// 新しいアニメがある作品を先に（漫画だけの作品は最後）
const latest = (g) => g.anime.map(start).filter((s) => s !== '9999').sort().pop() ?? '';
const list = [...groups.values()].sort(
  (a, b) => (a.mangaOnly ? 1 : 0) - (b.mangaOnly ? 1 : 0) || latest(b).localeCompare(latest(a)) || a.key.localeCompare(b.key),
);

for (const g of list) delete g.originalInTitles;
await saveState('franchises.json', { builtAt: new Date().toISOString(), slugVersion: SLUG_VERSION, groups: list });
console.log(`作品まとめ ${list.length}件（アニメ ${anime.length}件、漫画だけ ${mangaOnly}件）`);
