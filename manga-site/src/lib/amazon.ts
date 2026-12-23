// Amazonアソシエイトのリンク（APIなし）。トラッキングID animenetcom-22
// ・紙の本で ISBN がわかるときは商品ページ（/dp/<ISBN-10>）へ直接
// ・それ以外（Kindle・Blu-ray・ISBN不明）は Amazon の検索結果ページへ
// 画像・価格は出さない（API なしで Amazon の画像・価格を使うのは規約上できないため）
export const AMAZON_TAG = 'animenetcom-22';

export type AmazonIndex = 'stripbooks' | 'digital-text' | 'dvd' | 'instant-video';

export const amazonSearch = (q: string, index: AmazonIndex) =>
  `https://www.amazon.co.jp/s?k=${encodeURIComponent(q)}&i=${index}&tag=${AMAZON_TAG}`;

/** ISBN-13（978始まり）→ ISBN-10。形が違えば null */
export const isbn10 = (isbn: string): string | null => {
  const d = isbn.replace(/[^0-9X]/gi, '').toUpperCase();
  if (d.length === 10) return d;
  if (d.length !== 13 || !d.startsWith('978')) return null;
  const core = d.slice(3, 12);
  const sum = [...core].reduce((s, c, i) => s + Number(c) * (10 - i), 0);
  const check = (11 - (sum % 11)) % 11;
  return core + (check === 10 ? 'X' : String(check));
};

export const amazonDp = (isbn: string) => {
  const id = isbn10(isbn);
  return id ? `https://www.amazon.co.jp/dp/${id}?tag=${AMAZON_TAG}` : null;
};

/** 紙の本の〇巻（ISBNがあれば商品ページ、なければ検索） */
export const amazonPaper = (title: string, vol?: number, isbn?: string) =>
  (isbn && amazonDp(isbn)) || amazonSearch(vol ? `${title} ${vol}` : title, 'stripbooks');

/** Kindle版の〇巻（検索） */
export const amazonKindle = (title: string, vol?: number) =>
  amazonSearch(vol ? `${title} ${vol}` : title, 'digital-text');

export type AmazonButton = { label: string; href: string; primary?: boolean; wide?: boolean };

/** 自分のトラッキングIDつきのAmazonリンクか（広告リンクは rel="sponsored" にする） */
export const isAdLink = (url: string) => url.includes(`tag=${AMAZON_TAG}`);
