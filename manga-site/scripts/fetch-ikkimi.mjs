// 無料イッキ見カレンダー（/anime/ikkimi/）の自動分を集めて src/data/catalog/ikkimi.json に保存する。
// src/data/ikkimi.json の channels（公式チャンネル）の YouTube RSS を読む（無料・APIキー不要・1チャンネル1回だけ）。
// 動画タイトルに「期間限定」と終了日（例「2027年1月8日（金）16:59まで」）がある動画だけを拾い、作品ごとにまとめる。
// RSS は新しい15本しか出ないので、前回公開した /data/ikkimi.json を読み戻して足していく。終了日を7日過ぎたものは消す。
// 取れなくてもビルドは止めない（前回の分をそのまま使う）。
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';

const cfg = JSON.parse(await readFile('src/data/ikkimi.json', 'utf8'));
const prev = await loadState('ikkimi.json', { fetchedAt: null, items: [] });
const now = Date.now();

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const z = (s) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/：/g, ':');
const pad = (n) => String(n).padStart(2, '0');
const DATE = /(?:(\d{4})年)?\s*(\d{1,2})月(\d{1,2})日\s*(?:[（(][^）)]*[）)])?\s*(?:(\d{1,2}):(\d{2}))?/;

/** タイトル → { title, episodes, end } 。期間限定の無料公開でなければ null */
export function parseTitle(raw, published) {
  const t = z(decode(raw));
  if (!/期間限定/.test(t)) return null;
  const m = t.match(DATE);
  if (!m) return null;
  const pub = new Date(published);
  let year = m[1] ? Number(m[1]) : pub.getUTCFullYear();
  const mo = Number(m[2]), d = Number(m[3]);
  // 年が書いていないときは、公開日より後の一番近い日付にする
  if (!m[1] && new Date(`${year}-${pad(mo)}-${pad(d)}T23:59:00+09:00`).getTime() < pub.getTime() - 86400e3) year += 1;
  const time = m[4] ? `${pad(m[4])}:${m[5]}` : '23:59';
  const end = `${year}-${pad(mo)}-${pad(d)}T${time}:00+09:00`;
  const episodes = (t.match(/^【([^】]*話[^】]*)】/) ?? [])[1]?.replace(/〜/g, '～') ?? '';
  let title = (t.match(/『([^』]+)』/) ?? [])[1];
  if (!title) title = t.replace(/^【[^】]*】/, '').split(DATE)[0].replace(/\s+\d{4}$/, '').trim();
  title = title.replace(/\s+/g, ' ').trim();
  return { title, episodes, end };
}

async function feed(ch) {
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`, { headers: { 'User-Agent': 'anime-net/0.1 (https://anime-net.com/)' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    id: (e.match(/<yt:videoId>([^<]+)/) ?? [])[1],
    title: (e.match(/<title>([^<]+)/) ?? [])[1] ?? '',
    published: (e.match(/<published>([^<]+)/) ?? [])[1] ?? '',
  }));
}

const items = new Map((prev.items ?? []).map((x) => [x.key, x]));
let ok = 0;
for (const ch of cfg.channels ?? []) {
  try {
    for (const v of await feed(ch)) {
      const p = v.id && parseTitle(v.title, v.published);
      if (!p) continue;
      // 「もやしもん 1期」の1～6話と7～11話のように、同じ作品の動画は1つにまとめる
      const key = `${ch.id}:${p.title}`;
      const it = items.get(key) ?? { key, title: p.title, channel: ch.name, channelUrl: ch.url, videos: [], start: null, end: p.end, auto: true };
      if (!it.videos.some((x) => x.id === v.id)) it.videos.push({ id: v.id, label: p.episodes || '公開中の話', published: v.published });
      it.videos.sort((a, b) => a.published.localeCompare(b.published));
      if (p.end > it.end) it.end = p.end;
      it.start = it.videos[0].published;
      items.set(key, it);
    }
    ok++;
  } catch (e) {
    console.warn(`ikkimi: ${ch.name} を読めませんでした（${e.message}）。前回の分を使います`);
  }
}
const kept = [...items.values()].filter((x) => new Date(x.end).getTime() > now - 7 * 86400e3);
await saveState('ikkimi.json', { fetchedAt: ok ? new Date().toISOString() : prev.fetchedAt ?? null, items: kept });
console.log(`ikkimi: ${kept.length}件（チャンネル ${ok}/${(cfg.channels ?? []).length} 読めた）`);
