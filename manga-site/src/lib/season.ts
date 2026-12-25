// 季節ごとのアニメ一覧（/anime/2027-winter/ など）と、今日のアニメ・曜日別スケジュール（/anime/schedule/）で使う。
// 放送日・配信先は公式サイトで確認した official.json・availability.json だけを「確認済み」として数える。
import { catalog, availability, type CatalogWork } from './catalog';
import { officialOf, isFuture, isOnAir, type Season, type Stream } from './official';
import { franchiseOfAnime, workHref } from './franchise';
import { recentViewsOf } from './extras';
import { vodInfo, vodOrder, vodUrl, isPaid } from './anime';
import remakeData from '../data/remakes.json';
import rankingData from '../data/catalog/ranking.json';

/** Annictの季節一覧（scripts/fetch-ranking.mjs が毎日集める）。Wikidataで続編が別作品になっていない「第3期」「第2クール」などをここで拾う */
type AnnictEntry = { title: string; season: string; start?: string; workId?: string; label?: string };
const annictEntries = Object.values(((rankingData as { annict?: Record<string, AnnictEntry> }).annict ?? {}) as Record<string, AnnictEntry>);

/** Annict に、期の名前（第2期・Ⅱ など）つきの季節が載っている作品か */
export const annictLabeled = (id: string) => annictEntries.some((x) => x.workId === id && x.label);

export const wdNames = ['日', '月', '火', '水', '木', '金', '土'];
const seasonNames = ['冬', '春', '夏', '秋'];
const seasonSlugs = ['winter', 'spring', 'summer', 'autumn'];

export const jstToday = (offsetDays = 0) => new Date(Date.now() + 9 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);

/** 2027-01-09 → { y: 2027, q: 0 }。年だけ・Wikidataの「1月1日」（年だけの意味）は null */
export const quarterOf = (start?: string | null) => {
  if (!start || start.length < 7 || start.endsWith('-01-01')) return null;
  const [y, m] = start.split('-').map(Number);
  return { y, q: Math.floor((m - 1) / 3) };
};
export const seasonSlug = (y: number, q: number) => `${y}-${seasonSlugs[q]}`;
export const seasonLabel = (y: number, q: number) => `${y}${seasonNames[q]}`;
export const seasonMonths = (q: number) => `${q * 3 + 1}月〜${q * 3 + 3}月`;
export const parseSeasonSlug = (s: string) => {
  const m = s.match(/^(\d{4})-(winter|spring|summer|autumn)$/);
  return m ? { y: Number(m[1]), q: seasonSlugs.indexOf(m[2]) } : null;
};
// quarterOf は「1月1日」を年だけの意味とみなして null を返すので、今日の日付には使わない（1月1日にビルドが止まる）
export const currentQuarter = () => { const [y, m] = jstToday().split('-').map(Number); return { y, q: Math.floor((m - 1) / 3) }; };

export type SvcLink = { k: string; name: string; url: string; status: string; trial: boolean };
export type Slot = { service: string; day: number; time?: string; tag?: string; url?: string };
export type SeasonRow = {
  work: CatalogWork;
  title: string;
  start?: string;
  /** start が放送日ではなく、放送より先に始まった配信の開始日 */
  streamFirst?: boolean;
  end?: string;
  broadcast?: string;
  /** 公式で確かめた全何話・何クール */
  episodes?: number;
  cours?: number;
  confirmed: boolean;
  sequel: boolean;
  /** 原作の最初から作り直す新シリーズ（data/remakes.json・期の名前に「リメイク」など） */
  remake: boolean;
  exclusive: boolean;
  services: SvcLink[];
  others: string[];
  /** 配信先を公式で確認した日と、そのときの補足（「第1クールの配信先です」など） */
  vodCheckedAt?: string;
  vodNote?: string;
  /** 毎週の配信（最速・独占・先行）。無ければ放送の「毎週◯曜」から */
  slots: Slot[];
  /** 一覧の曜日（最速の配信 → 放送の曜日） */
  day: number;
  time?: string;
  href: string | null;
  views: number;
  isNew: boolean;
};

const svcKeyOf = (name: string) =>
  vodInfo[name] ? name : vodOrder.find((k) => vodInfo[k].name === name || vodInfo[k].name.replace(/\s/g, '') === name.replace(/\s/g, '')) ?? null;

const dayOf = (s?: string) => {
  if (!s) return -1;
  const i = wdNames.indexOf(s.replace(/曜.*/, ''));
  return i;
};
/** 「毎週土曜23時30分」→ { day: 6, time: '23:30' }。最初に出てくる「毎週◯曜」だけ読む */
export const slotFromBroadcast = (b?: string) => {
  const m = b?.match(/毎週([日月火水木金土])曜(?:日)?(?:深夜)?\s*(\d{1,2})時(?:(\d{1,2})分)?/);
  const d = b?.match(/毎週([日月火水木金土])曜/);
  if (!d) return null;
  const late = /深夜/.test(m?.[0] ?? '');
  let h = m ? Number(m[2]) : NaN;
  if (late && h < 12) h += 24;
  return { day: wdNames.indexOf(d[1]), time: m ? `${h}:${String(Number(m[3] ?? 0)).padStart(2, '0')}` : undefined };
};

/** "2027-01-04" → その日の曜日（0=日）。日付まで分からなければ -1 */
/** Wikidataの「1月1日」は年だけの意味のことが多いので、wikidata=true のときは使わない */
const startDay = (d?: string, wikidata = false) => (d && d.length >= 10 && !(wikidata && d.endsWith('-01-01')) ? new Date(`${d}T00:00:00Z`).getUTCDay() : -1);

const servicesOf = (w: CatalogWork): { services: SvcLink[]; others: string[]; vodCheckedAt?: string; vodNote?: string } => {
  const av = availability[w.id] ?? (w.officialKey ? availability[w.officialKey] : undefined);
  const svc = av?.services ?? {};
  const services = vodOrder
    .filter((k) => svc[k])
    .map((k) => ({ k, name: vodInfo[k].name, url: vodUrl(k, w.title), status: String(svc[k]), trial: !!vodInfo[k].trial }));
  return { services, others: av?.others ?? [], vodCheckedAt: av?.checkedAt, vodNote: av?.note };
};

const REMAKE = /リメイク|再アニメ化/;
const remakeTitles = new Set((remakeData as { titles: string[] }).titles);

const SEQUEL = /第\s*[2-9２-９]\s*期|第\s*[一二三四五六七八九十]+\s*期|[2-9](?:nd|rd|th)\s*(?:season|stage)|season\s*[2-9２-９]|最終章|其の[二三四五]|第\s*\d+\s*クール/i;

export const makeRow = (w: CatalogWork, s: Season | null, confirmed: boolean): SeasonRow => {
  const title = s?.label && !w.title.includes(s.label) ? `${w.title} ${s.label}` : w.title;
  const { services, others, vodCheckedAt, vodNote } = servicesOf(w);
  // 「刺客篇」のように期の番号が無くても、前の年までに始まっている作品の新しい期なら続編（作り直しの「1st SEASON」は除く）
  const later = confirmed && !!s?.label && !!s.start && !!w.start && w.start.slice(0, 4) < s.start.slice(0, 4) && !/1st|第1期/i.test(s.label);
  const streams: Stream[] = s?.stream ?? [];
  const slots: Slot[] = streams
    .map((x) => {
      const k = svcKeyOf(x.service);
      return { service: k ? vodInfo[k].name : x.service, day: dayOf(x.day), time: x.time, tag: x.tag, url: k ? vodUrl(k, w.title) : undefined };
    })
    .filter((x) => x.day >= 0);
  const fromBc = slotFromBroadcast(s?.broadcast);
  const first = slots.find((x) => x.tag === '最速' || x.tag === '独占' || x.tag === '先行') ?? slots[0];
  const f = franchiseOfAnime.get(w.id);
  const recent = jstToday(-14);
  const o = officialOf(w);
  return {
    work: w,
    title,
    start: s?.start ?? w.start ?? undefined,
    end: s?.end,
    broadcast: s?.broadcast,
    episodes: s?.episodes,
    cours: s?.cours,
    confirmed,
    sequel: later || (!!s?.label && SEQUEL.test(s.label)) || SEQUEL.test(w.title),
    remake: remakeTitles.has(w.title) || (!!s?.label && REMAKE.test(s.label)),
    exclusive: streams.some((x) => x.tag === '独占'),
    services,
    others,
    vodCheckedAt,
    vodNote,
    slots,
    // 曜日：最速などの配信 → 放送の「毎週◯曜」 → 放送開始日の曜日（毎週の枠が未発表でも、初回の曜日で絞り込めるように）
    day: first?.day ?? fromBc?.day ?? (s?.start ? startDay(s.start) : startDay(w.start ?? undefined, true)),
    time: first?.time ?? fromBc?.time,
    href: f ? workHref(f) : null,
    views: f ? recentViewsOf(f) : 0,
    isNew: !!o?.updates?.some((u) => u.date >= recent),
  };
};

/** その季節に放送・配信が始まる作品。公式で確認した期を優先し、無い作品はWikidataの開始月で入れる */
export const seasonRows = (y: number, q: number): SeasonRow[] => {
  const rows: SeasonRow[] = [];
  for (const w of catalog) {
    const o = officialOf(w);
    const ss = (o?.seasons ?? []).filter((s) => {
      // 公式で確認した「1月1日」は年だけの意味ではなく、本当に1月1日開始
      if (s.quarter && s.start?.length === 4) return s.quarter === seasonSlug(y, q);
      const x = s.start?.endsWith('-01-01') ? { y: Number(s.start.slice(0, 4)), q: 0 } : quarterOf(s.start);
      return x && x.y === y && x.q === q;
    });
    if (ss.length) for (const s of ss) rows.push(makeRow(w, s, true));
    else if (!o?.seasons?.length) {
      const x = quarterOf(w.start);
      if (x && x.y === y && x.q === q && w.type !== 'アニメ映画') rows.push(makeRow(w, null, false));
    }
  }
  // 公式情報・Wikidataに無いが、Annictではこの季節に放送される作品（続編・第2クールなど）。「未確認」として入れる
  const slug = seasonSlug(y, q);
  const have = new Set(rows.map((r) => r.work.id));
  for (const a of annictEntries) {
    if (a.season !== slug || !a.workId || have.has(a.workId)) continue;
    const w = catalogById.get(a.workId);
    if (!w || w.type === 'アニメ映画') continue;
    // Annictに期の名前が無い（＝公式情報と同じ作品）のに季節だけずれている作品（12月末開始の冬アニメ、配信が先の作品など）は、公式の日付で出す
    const near = !a.label && (officialOf(w)?.seasons ?? []).find((s) => {
      const x = quarterOf(s.start);
      return x && !s.label && Math.abs(x.y * 4 + x.q - (y * 4 + q)) === 1;
    });
    if (near) {
      const m = near.streamStart?.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日/);
      const sd = m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
      const sq = quarterOf(sd);
      const row = makeRow(w, near, true);
      rows.push(sq && sq.y === y && sq.q === q && sd < near.start! ? { ...row, start: sd, streamFirst: true } : row);
      have.add(a.workId);
      continue;
    }
    const aq = quarterOf(a.start);
    const start = a.start && aq && aq.y === y && aq.q === q ? a.start : `${y}-${String(q * 3 + 1).padStart(2, '0')}`;
    rows.push(makeRow(w, { label: a.label, start }, false));
    have.add(a.workId);
  }
  return rows.sort((a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999') || b.views - a.views);
};
const catalogById = new Map(catalog.map((w) => [w.id, w]));

/** ページを作る季節：前の季節〜3年先まで、確認済みの作品が3つ以上ある季節（発表が3作品そろった季節から自動で増える。中身の無いページは作らない） */
export const seasonPages = () => {
  const c = currentQuarter();
  const out: { y: number; q: number; slug: string; rows: SeasonRow[] }[] = [];
  for (let d = -1; d <= 12; d++) {
    const n = c.y * 4 + c.q + d;
    const y = Math.floor(n / 4), q = n % 4;
    const rows = seasonRows(y, q);
    if (rows.filter((r) => r.confirmed).length >= 3) out.push({ y, q, slug: seasonSlug(y, q), rows });
  }
  return out;
};

/**
 * メニューとトップページに出す季節の一覧。ふだんは今の季節だけ、その季節の最後の月（12・3・6・9月）は次の季節を先頭に足す
 * （/anime/ranking/ と同じ切り替え）。全ページのメニューで使うので、計算は1回だけ
 */
let menuCache: { href: string; label: string; count: number }[] | null = null;
export const menuSeasons = () => {
  if (menuCache) return menuCache;
  const c = currentQuarter();
  const lastMonth = Number(jstToday().slice(5, 7)) % 3 === 0;
  const now = c.y * 4 + c.q;
  return (menuCache = seasonPages()
    .filter((p) => { const n = p.y * 4 + p.q; return n === now || (lastMonth && n === now + 1); })
    .reverse()
    .map((p) => ({ href: `/anime/${p.slug}/`, label: `${seasonLabel(p.y, p.q)}アニメ一覧`, count: p.rows.length })));
};

/** 2つ先の季節までは大きいボタン、それより先は小さいリンクで出す */
export const isFarSeason = (p: { y: number; q: number }) => { const c = currentQuarter(); return p.y * 4 + p.q > c.y * 4 + c.q + 2; };

/** いま放送中・これから2週間以内に始まる作品（今日のアニメ・曜日別スケジュール用） */
export const weekRows = () => {
  const until = jstToday(14);
  const from = jstToday(-200);
  const rows: SeasonRow[] = [];
  for (const w of catalog) {
    const o = officialOf(w);
    for (const s of o?.seasons ?? []) {
      if (!s.start || s.start.length < 10) continue;
      const near = isFuture(s.start) ? s.start <= until : isOnAir(s) && s.start >= from;
      if (near) rows.push(makeRow(w, s, true));
    }
  }
  return rows.sort((a, b) => (a.time ?? '99').padStart(5, '0').localeCompare((b.time ?? '99').padStart(5, '0')) || b.views - a.views);
};

/** ボタンに出す配信サービス：最速・独占の配信 → 無料体験のあるサービス の順で最大4つ */
export const buttonsOf = (r: SeasonRow) => {
  const out: { name: string; url: string; label: string; free: boolean }[] = [];
  for (const s of r.slots) if (s.url && s.tag && !out.some((o) => o.name === s.service)) out.push({ name: s.service, url: s.url, label: s.tag, free: true });
  for (const s of [...r.services].sort((a, b) => Number(b.trial) - Number(a.trial)))
    if (!out.some((o) => o.name === s.name)) out.push({ name: s.name, url: s.url, label: s.status === '配信' ? '' : s.status, free: s.trial });
  return out.slice(0, 4);
};

/** 一覧に並べるときの短い名前 */
const shortName: Record<string, string> = { prime: 'Prime Video', abema: 'ABEMA' };
/** 「配信（最速）」→「最速」、「見放題（先行）」→「見放題・先行」、「独占配信」→「独占」、「配信」→ なし */
const statusLabel = (status: string, tag?: string) => {
  const [, head, inner] = status.match(/^([^（]*)(?:（(.+)）)?$/) ?? [null, status, undefined];
  const parts = [head.replace(/配信中?$/, ''), inner].filter((x): x is string => !!x);
  if (tag && !parts.some((x) => x.includes(tag))) parts.push(tag);
  return parts.join('・');
};
export type VodLink = { k: string; name: string; url: string; label: string };

/**
 * 確認できた配信先を全部（VodAll.astro 用）。paid＝報酬がつくサービス（先頭に出す）、free＝それ以外、
 * others＝リンクを持っていないサービスの名前。どちらも 最速・独占・先行 → ふつう → 有料レンタル の順、同じなら報酬の高い順。
 */
export const vodAllOf = (r: SeasonRow) => {
  const tagOf = (name: string) => r.slots.find((x) => x.tag && x.service === name)?.tag;
  const rows = r.services.map((s) => {
    const label = statusLabel(s.status, tagOf(s.name));
    const ng = vodInfo[s.k].affiliate?.ngWords?.some((w) => label.includes(w));
    const order = /最速|独占|先行/.test(label) ? 0 : /レンタル|購入|都度課金/.test(label) ? 2 : 1;
    return { k: s.k, name: shortName[s.k] ?? s.name, url: s.url, label: ng ? '' : label, order, reward: vodInfo[s.k].affiliate?.reward ?? 0 };
  });
  rows.sort((a, b) => a.order - b.order || b.reward - a.reward);
  // 「第1クールの配信先です」のように、別の期の配信先しか確認できていないとき
  const noteLabel = r.vodNote?.match(/^(.+?)の配信先です/)?.[1];
  const scope = noteLabel && !r.title.includes(noteLabel.replace(/[「」]/g, '')) ? noteLabel : null;
  return {
    paid: rows.filter((x) => isPaid(x.k)) as VodLink[],
    free: rows.filter((x) => !isPaid(x.k)) as VodLink[],
    others: [...new Set(r.others)].map((n) => { const t = tagOf(n); return t && !n.includes(t) ? `${n}（${t}）` : n; }),
    scope,
    future: !scope && isFuture(r.start),
    checkedAt: r.vodCheckedAt,
    /** 「第2期の配信先です。」だけの補足は出さない */
    note: r.vodNote && !/^[^（。]*の配信先です。?$/.test(r.vodNote) ? r.vodNote : null,
  };
};
