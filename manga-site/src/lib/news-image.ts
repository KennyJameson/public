// ニュース記事の構造化データ（NewsArticle.image）に入れる画像。
// Google Discover は「横1200px以上・16:9・文字の少ない画像」をすすめているので、公式PVの大きいサムネイル（1280×720）→ シェア画像（1200×630）の順に渡す。
import { ogPath } from './og-cards';
import { thumbJpg } from './pv';

const hdUrl = (id: string) => `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
const cache = new Map<string, Promise<boolean>>();
/** 大きいサムネイルが無い動画もある（404になる）ので、ビルド時に1回だけ確かめる。確かめられなければ使わない */
const hasHd = (id: string) => {
  let p = cache.get(id);
  if (!p) {
    p = fetch(hdUrl(id), { method: 'HEAD', signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
    cache.set(id, p);
  }
  return p;
};

/** lang='en' のときは、日本語の文字が入ったシェア画像を使わない */
export const newsImages = async (n: { slug: string; video?: { id: string }; images?: { src: string }[] }, site: URL, lang: 'ja' | 'en' = 'ja'): Promise<string[] | undefined> => {
  const out: string[] = [];
  if (n.video && (await hasHd(n.video.id))) out.push(hdUrl(n.video.id));
  for (const i of n.images ?? []) out.push(new URL(i.src, site).href);
  const card = lang === 'ja' ? ogPath(`news-${n.slug}`) : undefined;
  if (card) out.push(new URL(card, site).href);
  if (!out.length && n.video) out.push(thumbJpg(n.video.id));
  return out.length ? out : undefined;
};
