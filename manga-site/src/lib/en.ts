// 英語版（/en/）の作品リストと英語の中身。2026-12-20 ユーザー「英語サイト作ろうか、100作品から」
// - 作品の並び：src/data/en-works.json（英語版Wikipediaの月間閲覧数の多い順）＋日本版トップの今期ランキング上位10（自動）
// - 英語の紹介文・米国の配信先：src/data/en/<作品キー>.json（定期実行が英語で書いて追加する）
// - 英語の紹介文と米国の配信先（公式確認済み）がそろった作品だけ index。それまでは noindex
import list from '../data/en-works.json';
import { franchises, animeOf, franchiseOfAnime, type Franchise } from './franchise';
import { pvOfFranchise, pvOf } from './pv';
import { rankRows, rankingSeason } from './ranking';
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

const byKey = new Map(franchises.map((f) => [f.key, f]));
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
const extras = [...rankingTop, ...Object.keys(contents).map((k) => byKey.get(k)).filter((f): f is Franchise => !!f)];
const seen = new Set(base.map((x) => x.key));
const added = extras.filter((f) => !seen.has(f.key) && (seen.add(f.key), true)).map((f) => ({ key: f.key, slug: f.slug, en: f.en || f.title }));
export const enWorks: EnWork[] = [...base, ...added]
  .map((x, i) => ({ rank: i + 1, ...x, f: byKey.get(x.key)! }))
  .filter((x) => x.f && !x.f.mangaOnly)
  .map((x) => ({ ...x, en: contents[x.key]?.title ?? x.en, c: contents[x.key] ?? null }));
export const enBySlug = new Map(enWorks.map((w) => [w.slug, w]));
export const enHref = (w: { slug: string }) => `/en/${w.slug}/`;

/** 英語の紹介文と米国の配信確認がそろったら検索エンジンに載せる */
export const indexableEn = (w: EnWork) => !!w.c?.sections?.length && (!!w.c?.us?.length || !!w.c?.usNoneCheckedAt);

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
