// 英語版（/en/）の作品リストと英語の中身。2026-12-20 ユーザー「英語サイト作ろうか、100作品から」
// - 作品の並び：src/data/en-works.json（英語版Wikipediaの月間閲覧数の多い順）＋日本版トップの今期ランキング上位10（自動）
// - 英語の紹介文・米国の配信先：src/data/en/<作品キー>.json（定期実行が英語で書いて追加する）
// - 次に始まる季節のアニメ（公式で放送日を確認した作品）は自動で全部入る（12/22 ユーザー「英語もよろしく」＝冬アニメ優先）
// - 英語の紹介文と米国の配信先（公式確認済み）がそろった作品だけ index。それまでは noindex
import list from '../data/en-works.json';
import lineupData from '../data/en-lineup.json';
import { franchises, animeOf, franchiseOfAnime, type Franchise } from './franchise';
import { pvOfFranchise, pvOf } from './pv';
import { rankRows, rankingSeason } from './ranking';
import { seasonRows, jstToday, type SeasonRow } from './season';
import { isFuture } from './official';
import type { CatalogWork } from './catalog';

export type EnSection = { heading: string; kind?: string; text: string };
export type EnUs = { service: string; url: string; note?: string; checkedAt: string; source?: string };
export type EnContent = {
  /** 作品の英語名（無ければ en-works.json の名前） */
  title?: string;
  sections?: EnSection[];
  /** 米国で見られる配信サービス（公式ページで確認したものだけ） */
  us?: EnUs[];
  /** 米国の配信を確認したが、どこにも無かった日 */
  usNoneCheckedAt?: string;
  sources?: { name: string; url: string }[];
  updatedAt?: string;
};
const files = import.meta.glob<{ default: EnContent }>('../data/en/*.json', { eager: true });
const contents: Record<string, EnContent> = Object.fromEntries(
  Object.entries(files).map(([p, m]) => [p.split('/').pop()!.replace('.json', ''), m.default]),
);

// Wikidataに無かった新作（new-英語名）があとで登録されるとキーが Q番号 に変わるので、元のキーで書いた英文も拾う
/** 配信サービスが公式に発表した、これから始まる季節の米国配信（data/en-lineup.json）。作品ページでの確認（us）があればそちらを優先 */
export type EnLineup = { service: string; region: string; url: string; sources: { name: string; url: string }[]; checkedAt: string; start?: string; title?: string };
type LineupFile = { lineups: (Omit<EnLineup, 'start' | 'title'> & { season: string; works: Record<string, { start?: string; title?: string }> })[] };
const lineups = (lineupData as unknown as LineupFile).lineups;

const byKey = new Map(franchises.map((f) => [f.key, f]));
for (const f of franchises) for (const w of animeOf(f)) if (w.officialKey && !byKey.has(w.officialKey)) byKey.set(w.officialKey, f);
const contentByKey = new Map<string, EnContent>();
for (const [k, c] of Object.entries(contents)) {
  const f = byKey.get(k);
  if (f && (k === f.key || !contentByKey.has(f.key))) contentByKey.set(f.key, c);
}

// 英語版で優先する季節：始まる30日前に次の季節へ自動で切り替わる（12/2〜 冬、3/2〜 春…）
const [ay, am] = jstToday(30).split('-').map(Number);
export const enSeason = { y: ay, q: Math.floor((am - 1) / 3), label: `${['Winter', 'Spring', 'Summer', 'Fall'][Math.floor((am - 1) / 3)]} ${ay}` };

/** 期の名前の英語。「第3期 第2クール」→「Season 3 Part 2」。英語にできない名前は null */
export const seasonLabelEn = (label?: string | null): string | null => {
  if (!label) return null;
  const s = label.normalize('NFKC');
  const kan = (t: string) => {
    if (/^\d+$/.test(t)) return Number(t);
    const d = '一二三四五六七八九';
    const [a, b] = t.includes('十') ? t.split('十') : ['', t];
    return (t.includes('十') ? (a ? d.indexOf(a) + 1 : 1) * 10 : 0) + (b ? d.indexOf(b) + 1 : 0);
  };
  const n = s.match(/第?\s*([\d一二三四五六七八九十]+)\s*期/)?.[1] ?? s.match(/其の([一二三四五六七八九十]+)/)?.[1] ?? s.match(/(?:season|シーズン)\s*(\d+)/i)?.[1] ?? s.match(/(\d+)(?:st|nd|rd|th)\s*season/i)?.[1];
  const part = s.match(/第\s*([\d一二三四五六七八九十]+)\s*クール/)?.[1];
  const out = [n && `Season ${kan(n)}`, part && `Part ${kan(part)}`].filter(Boolean).join(' ');
  return out || (/新シリーズ/.test(s) ? 'New Series' : null);
};
const seasonId = `${enSeason.y}-${['winter', 'spring', 'summer', 'autumn'][enSeason.q]}`;
const lineupByKey = new Map<string, EnLineup>();
for (const { works, season, ...l } of lineups) if (season === seasonId) for (const [k, x] of Object.entries(works)) {
  const f = byKey.get(k);
  if (f && !lineupByKey.has(f.key)) lineupByKey.set(f.key, { ...l, ...x });
}
const CJK = /[\u3040-\u30ff\u3400-\u9fff]/;
/** その季節に始まる作品（公式サイトで日付を確認した期だけ。劇場公開と未確認は入れない） */
const seasonByKey = new Map<string, SeasonRow>();
for (const r of seasonRows(enSeason.y, enSeason.q)) {
  const f = franchiseOfAnime.get(r.work.id);
  if (!f || f.mangaOnly || !r.confirmed || !r.start || r.work.type === 'アニメ映画' || /劇場/.test(r.broadcast ?? '')) continue;
  if (!seasonByKey.has(f.key)) seasonByKey.set(f.key, r);
}
export type EnWork = { rank: number; key: string; slug: string; en: string; f: Franchise; c: EnContent | null };
const base = (list as { works: { key: string; slug: string; en: string }[] }).works;
// 日本版トップの動画（今期ランキング）に出る作品も英語版に入れる（12/20 ユーザー「トップの作品も追加して」）
const season = rankingSeason();
const rankingTop: Franchise[] = (season ? rankRows(season.rows) : [])
  .filter((r) => pvOf(r.row.work)?.length)
  .slice(0, 10)
  .map((r) => franchiseOfAnime.get(r.row.work.id))
  .filter((f): f is Franchise => !!f);
// 英文がもう書かれた作品は、ランキングから外れても残す
const extras = [...rankingTop, ...[...seasonByKey.keys(), ...contentByKey.keys()].map((k) => byKey.get(k)).filter((f): f is Franchise => !!f)];
const seen = new Set(base.map((x) => x.key));
const added = extras.filter((f) => !seen.has(f.key) && (seen.add(f.key), true)).map((f) => ({ key: f.key, slug: f.slug, en: f.en || f.title }));
export const enWorks: EnWork[] = [...base, ...added]
  .map((x, i) => ({ rank: i + 1, ...x, f: byKey.get(x.key)! }))
  .filter((x) => x.f && !x.f.mangaOnly)
  .map((x) => ({ ...x, en: contentByKey.get(x.key)?.title ?? lineupByKey.get(x.key)?.title ?? x.en, c: contentByKey.get(x.key) ?? null }));
export const enBySlug = new Map(enWorks.map((w) => [w.slug, w]));
export const enHref = (w: { slug: string }) => `/en/${w.slug}/`;

/** 発表済みの米国配信。作品ページで確認した us がまだ無いときだけ使う */
export const enLineupOf = (w: EnWork): EnLineup | null => (w.c?.us?.length || w.c?.usNoneCheckedAt ? null : lineupByKey.get(w.key) ?? null);
/** 英語の紹介文と米国の配信確認がそろったら検索エンジンに載せる */
export const indexableEn = (w: EnWork) => !CJK.test(w.en) && !!w.c?.sections?.length && (!!w.c?.us?.length || !!w.c?.usNoneCheckedAt || !!enLineupOf(w));

/** 米国配信を最後に作品ページで確認した日（まだなら空） */
export const enLastUsCheck = (w: EnWork) => [w.c?.usNoneCheckedAt, ...(w.c?.us ?? []).map((u) => u.checkedAt)].filter(Boolean).sort().pop() ?? '';
export const enLastmod = (w: EnWork) => [w.c?.updatedAt, w.c?.usNoneCheckedAt, ...(w.c?.us ?? []).map((u) => u.checkedAt)].filter(Boolean).sort().pop() ?? null;
/** 検索エンジンに載せる英語版ページのパス（日本語版ページの hreflang 用）。まだ載せないページは undefined */
export const enPathOf = (f: Franchise) => {
  const w = enBySlug.get(f.slug);
  return w && indexableEn(w) ? enHref(w) : undefined;
};

export type EnStart = { name: string; label: string | null; start: string; date: string; future: boolean };
/** "2027-01-18" → January 18, 2027 ／ "2027-01" → January 2027 */
export const dateEn = (s: string) =>
  new Date(`${s.length >= 10 ? s : `${s.slice(0, 7)}-01`}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', ...(s.length >= 10 ? { day: 'numeric' } : {}), timeZone: 'UTC' });
/** 優先する季節に始まる期（日本での開始日）。期の名前を英語にできないときは、どの期か誤解されるので出さない */
export const enStartOf = (w: EnWork): EnStart | null => {
  const r = seasonByKey.get(w.key);
  if (!r?.start || r.start.length < 7) return null;
  // 期の名前は row.title に「作品名 期の名前」で入っている
  const raw = r.title.startsWith(`${r.work.title} `) ? r.title.slice(r.work.title.length + 1) : null;
  const label = seasonLabelEn(raw);
  if ((raw && !label) || (r.remake && label)) return null;
  // 続編は作品名＋期、シリーズの別作品（Shin Oishinbo など）はその作品の英語名
  const name = label || w.f.anime.length === 1 || !r.work.en || CJK.test(r.work.en) ? w.en : r.work.en;
  return { name: label ? `${name} ${label}` : name, label, start: r.start, date: dateEn(r.start), future: isFuture(r.start) };
};
const sortDate = (s: string) => (s.length >= 10 ? s : `${s.slice(0, 7)}-99`);
/** 優先する季節の作品（始まる日の順。日が未発表の作品はその月の最後） */
export const enSeasonWorks = enWorks
  .map((w) => ({ w, s: enStartOf(w) }))
  .filter((x): x is { w: EnWork; s: EnStart } => !!x.s)
  .sort((a, b) => sortDate(a.s.start).localeCompare(sortDate(b.s.start)) || a.w.rank - b.w.rank);
/** 「Popular anime」に出す作品。季節だけで入った作品は季節の一覧に出す */
const seasonOnly = new Set([...seasonByKey.keys()].filter((k) => !base.some((x) => x.key === k) && !rankingTop.some((f) => f.key === k)));
export const enPopular = enWorks.filter((w) => !seasonOnly.has(w.key));

export const typeEn = (t: string) => ({ TVアニメ: 'TV series', アニメ映画: 'Movie', OVA: 'OVA', Webアニメ: 'Web series' } as Record<string, string>)[t] ?? t;
export const yearOf = (w: CatalogWork) => (w.start ? w.start.slice(0, 4) : null);

// 制作会社の英語名。ここに無い日本語の名前（出版社・テレビ局など、Wikidataで混ざるもの）は英語版では出さない
const studioMap: Record<string, string> = {
  'トムス・エンタテインメント': 'TMS Entertainment', 'シンエイ動画': 'Shin-Ei Animation', '東映アニメーション': 'Toei Animation',
  'サンライズ': 'Sunrise', 'マッドハウス': 'Madhouse', 'ボンズ': 'Bones', 'ウィットスタジオ': 'Wit Studio', 'キネマシトラス': 'Kinema Citrus',
  'スタジオジブリ': 'Studio Ghibli', 'ユーフォーテーブル': 'ufotable', '京都アニメーション': 'Kyoto Animation',
  'バンダイナムコピクチャーズ': 'Bandai Namco Pictures', 'エイトビット': 'Eight Bit', 'シャフト': 'Shaft', 'スタジオディーン': 'Studio Deen',
  '日本アニメーション': 'Nippon Animation', 'サイピク': 'CygamesPictures', 'スタジオぴえろ': 'Studio Pierrot', 'ぴえろ': 'Studio Pierrot',
  '動画工房': 'Doga Kobo', 'ガイナックス': 'Gainax', 'オー・エル・エム': 'OLM', 'コミックス・ウェーブ・フィルム': 'CoMix Wave Films',
  'スタジオバインド': 'Studio Bind', 'バイブリーアニメーションスタジオ': 'Bibury Animation Studios', 'ライデンフィルム': 'Liden Films',
  '亜細亜堂': 'Ajia-do', 'ナット': 'Nut', 'ジェー・シー・スタッフ': 'J.C.Staff', 'ブレインズ・ベース': "Brain's Base", 'タツノコプロ': 'Tatsunoko Production',
  'バグフィルム': 'Bug Films', 'ラパントラック': 'Lapin Track', 'トリガー': 'Trigger', 'サイエンスSARU': 'Science SARU', 'スタジオKAI': 'Studio Kai',
  'グループ・タック': 'Group TAC', 'ぎゃろっぷ': 'Gallop', '旭プロダクション': 'Asahi Production', 'ドライブ': 'Drive', 'カラー': 'Studio Khara',
  'デイヴィッドプロダクション': 'David Production', 'ジェノスタジオ': 'Geno Studio', '東京ムービー': 'Tokyo Movie', 'サテライト': 'Satelight',
  'マーザ・アニメーションプラネット': 'Marza Animation Planet', 'ディー・エル・イー': 'DLE', 'ピーエーワークス': 'P.A.Works', 'ホワイトフォックス': 'White Fox',
  'プロダクション・アイジー': 'Production I.G', 'スタジオ雲雀': 'Studio Hibari', 'ゼクシズ': 'Zexcs', 'ディオメディア': 'Diomedea', 'ティー・エヌ・ケー': 'TNK',
  'エンカレッジフィルムズ': 'Encourage Films', 'シルバーリンク': 'Silver Link', 'ノーマッド': 'Nomad', 'アートランド': 'Artland',
};
const notStudio = new Set(['MBS', 'TOHO animation', 'ADK', 'Aniplex']);
export const studioEn = (name: string): string | null => {
  if (studioMap[name]) return studioMap[name];
  if (notStudio.has(name)) return null;
  return /^[\x20-\x7e]+$/.test(name) ? name : null;
};
/** 作品の制作会社（英語名・作品数の多い順） */
export const studiosOfEn = (f: Franchise): string[] => {
  const c = new Map<string, number>();
  animeOf(f).forEach((w) => new Set(w.studios.map(studioEn).filter(Boolean) as string[]).forEach((s) => c.set(s, (c.get(s) ?? 0) + 1)));
  return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
};
export const pvOfEn = (w: EnWork) => pvOfFranchise(w.f);
/** 見る順番：公開済みの作品を古い順（これからの作品は最後） */
export const watchOrderOf = (f: Franchise) =>
  animeOf(f).filter((w) => w.start).sort((a, b) => a.start!.localeCompare(b.start!));
/** 制作会社ごとの英語版作品（2作品以上） */
export const enStudios = (() => {
  const m = new Map<string, EnWork[]>();
  enWorks.forEach((w) => studiosOfEn(w.f).slice(0, 2).forEach((s) => m.set(s, [...(m.get(s) ?? []), w])));
  return [...m.entries()].filter(([, ws]) => ws.length >= 2).sort((a, b) => b[1].length - a[1].length);
})();
