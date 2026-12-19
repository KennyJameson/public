// OGP画像（1200×630）をビルド時に作る。公式の画像は使わず、作品名・配信サービス・確認日を文字で描く。
// 文字は Noto Sans JP（SIL OFL）をビルド時に Google Fonts から取得。
// 同じ内容の画像は node_modules/.cache/anime-net-og に保存して使い回す（ビルドを速くするため）
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export type OgCard = { kicker: string; title: string; chips: { text: string; tone?: 'teal' | 'orange' }[]; date?: string };

const VERSION = 'v2';
const CACHE = join(process.cwd(), 'node_modules', '.cache', 'anime-net-og');
const fontCache = new Map<number, ArrayBuffer>();
async function font(weight: 400 | 700): Promise<ArrayBuffer> {
  if (fontCache.has(weight)) return fontCache.get(weight)!;
  const file = join(CACHE, `NotoSansJP-${weight}.ttf`);
  if (existsSync(file)) {
    const b = readFileSync(file);
    const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    fontCache.set(weight, ab);
    return ab;
  }
  // 古いブラウザとして問い合わせると、TTF 1ファイルのURLが返る
  const css = await fetch(`https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@${weight}`).then((r) => r.text());
  const url = css.match(/url\((https:[^)]+\.ttf)\)/)?.[1];
  if (!url) throw new Error('Noto Sans JP のURLが取れませんでした');
  const ab = await fetch(url).then((r) => r.arrayBuffer());
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, Buffer.from(ab));
  fontCache.set(weight, ab);
  return ab;
}

const logo = `data:image/svg+xml;base64,${readFileSync(join(process.cwd(), 'public', 'logo.svg')).toString('base64')}`;
const h = (type: string, style: Record<string, unknown>, children?: unknown) => ({ type, props: { style, children } });

export async function renderOg(card: OgCard): Promise<Buffer> {
  const key = createHash('sha1').update(VERSION + JSON.stringify(card)).digest('hex');
  const file = join(CACHE, `${key}.png`);
  if (existsSync(file)) return readFileSync(file);

  const lines = card.title.split('\n');
  const long = lines.some((l) => [...l].length > 12);
  const tree = h('div', { width: 1200, height: 630, display: 'flex', background: '#f2f0eb', padding: 32, fontFamily: 'Noto Sans JP', color: '#303841' }, [
    h('div', { display: 'flex', flexDirection: 'column', width: 1136, height: 566, background: '#fff', borderRadius: 8, overflow: 'hidden' }, [
      h('div', { display: 'flex', flexDirection: 'column', flexGrow: 1, padding: '56px 64px 40px' }, [
        h('div', { fontSize: 30, fontWeight: 700, color: '#c63d0f' }, card.kicker),
        h('div', { display: 'flex', flexDirection: 'column', marginTop: 12, fontSize: long ? 64 : 80, fontWeight: 700, lineHeight: 1.2 }, lines.map((l) => h('div', {}, l))),
        h('div', { display: 'flex', flexWrap: 'wrap', marginTop: 'auto' },
          card.chips.map((c) => h('div', {
            fontSize: 30, fontWeight: 700, padding: '10px 22px', marginRight: 16, marginTop: 12, borderRadius: 4,
            background: c.tone === 'orange' ? '#fff1ec' : '#e3eff0', color: c.tone === 'orange' ? '#c63d0f' : '#2f5f62',
          }, c.text))),
        h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 32 }, [
          { type: 'img', props: { src: logo, height: 40, width: 244 } },
          h('div', { fontSize: 24, color: '#646b73' }, card.date ?? ''),
        ]),
      ]),
      h('div', { display: 'flex', height: 10, background: '#303841' }, [h('div', { width: '38%', height: 10, background: '#ff5722' })]),
    ]),
  ]);
  const svg = await satori(tree as any, {
    width: 1200,
    height: 630,
    fonts: [
      { name: 'Noto Sans JP', data: await font(400), weight: 400, style: 'normal' },
      { name: 'Noto Sans JP', data: await font(700), weight: 700, style: 'normal' },
    ],
  });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, png);
  return png;
}
