// 季節ごとの「配信サービス別 作品数」の集計（/anime/<季節>/service/）。
// official.json・availability.json で公式サイトを確認した作品だけを数えるので、データが増えれば毎日のビルドで数字も変わる。
import { availability } from './catalog';
import { vodInfo, vodOrder } from './anime';
import { quarterOf, seasonPages, type SeasonRow } from './season';

/** 別料金（レンタル・都度課金）は「入会すれば見られる作品」に数えない */
export const PAID = /レンタル|都度課金|購入/;
const EARLY = /最速|先行/;
const EXCLUSIVE = /独占/;

/** 作品ごとの表記ゆれをそろえる（vod.json に無いサービス） */
const otherName = (s: string) => {
  const n = s.replace(/（.*?）/g, '').trim();
  if (/^(ディズニープラス|Disney\+)$/i.test(n)) return 'Disney+';
  if (/^(milplus|みるプラス|みるplus)$/i.test(n)) return 'milplus';
  if (/^(ニコニコ|niconico)/i.test(n)) return 'ニコニコ';
  if (/^(AnimeFesta|アニメフェスタ)$/i.test(n)) return 'AnimeFesta';
  return n;
};

export type VodWork = { row: SeasonRow; early: string | null };
export type VodStat = { k: string; name: string; url: string; price: string | null; trial: string | null; trialNote?: string; works: VodWork[]; early: number; paid: number };

const availOf = (r: SeasonRow) => availability[r.work.id] ?? (r.work.officialKey ? availability[r.work.officialKey] : undefined);

/** 「2027年6月16日から全話一挙」のように、配信がその季節より後に始まるものは今期に見られないので外す */
const startsLater = (status: string, y: number, q: number) => {
  const m = status.match(/(\d{4})年(\d{1,2})月(?:\d{1,2}日)?から/);
  const x = m && quarterOf(`${m[1]}-${m[2].padStart(2, '0')}`);
  return !!x && x.y * 4 + x.q > y * 4 + q;
};

/** 配信先のメモが別の期のもの（第2クールの行に「第1クールの配信先です」など）なら、その期の配信先はまだ未発表として扱う */
const isOtherSeason = (r: SeasonRow) => {
  const noted = availOf(r)?.note?.match(/^(.+?)の配信先です/)?.[1];
  return !!noted && r.title !== r.work.title && !r.title.includes(noted);
};

const earlyLabel = (status: string) => status.match(EARLY)?.[0] ?? null;

export const vodStats = (all: SeasonRow[], y: number, q: number) => {
  // 劇場での先行上映は「今期のテレビ・配信アニメ」の数に入れない
  const rows = all.filter((r) => !/劇場/.test(r.broadcast ?? ''));
  const known = rows.filter((r) => r.confirmed && !isOtherSeason(r) && (r.services.length > 0 || r.others.length > 0));
  const waiting = rows.filter((r) => !known.includes(r));

  const stats: VodStat[] = vodOrder.map((k) => {
    const v = vodInfo[k];
    const works: VodWork[] = [];
    let paid = 0;
    for (const row of known) {
      const s = row.services.find((x) => x.k === k);
      if (!s || startsLater(s.status, y, q)) continue;
      if (PAID.test(s.status)) paid++;
      else works.push({ row, early: earlyLabel(s.status) });
    }
    return { k, name: v.name, url: v.url, price: v.price, trial: v.trial, trialNote: v.trialNote, works, early: works.filter((w) => w.early).length, paid };
  });
  stats.sort((a, b) => b.works.length - a.works.length || b.early - a.early);

  /** 2つ入ったときに見られる作品数（重なりは1回だけ数える） */
  const ids = stats.map((s) => new Set(s.works.map((w) => w.row)));
  const pairs = stats
    .flatMap((a, i) => stats.slice(i + 1).map((b, j) => ({ a, b, n: new Set([...ids[i], ...ids[i + 1 + j]]).size })))
    .sort((x, z) => z.n - x.n);

  const top = stats[0];
  /** 1位のサービスに、いまの発表では名前がない作品 */
  const notOnTop = known.filter((r) => !top.works.some((w) => w.row === r));
  const exclusive = known
    .map((row) => ({ row, on: row.services.filter((s) => EXCLUSIVE.test(s.status)).map((s) => s.name) }))
    .filter((x) => x.on.length > 0);

  const count = new Map<string, number>();
  for (const r of known) for (const n of new Set(r.others.map(otherName))) count.set(n, (count.get(n) ?? 0) + 1);
  const others = [...count].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);

  const checkedAt = known.map((r) => availOf(r)?.checkedAt ?? '').sort().pop() || null;
  return { rows, known, waiting, stats: stats.filter((s) => s.works.length > 0), pairs, notOnTop, exclusive, others, checkedAt };
};

/** 配信先を確認できた作品が20以上、かつ全体の半分以上ある季節だけページにする（少ないうちは順位に意味がないため） */
export const seasonVodPages = () =>
  seasonPages()
    .map((p) => ({ ...p, vod: vodStats(p.rows, p.y, p.q) }))
    .filter((p) => p.vod.known.length >= 20 && p.vod.known.length * 2 >= p.vod.rows.length);
