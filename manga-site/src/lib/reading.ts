// 作品名の読み（カタカナ）をビルド時に自動で作る。無料の日本語解析ツール kuromoji を使う
// 漢字の作品名に読みを付けて、サイト内検索をふりがな（ひらがな・カタカナ）でも引けるようにするため
import { createRequire } from 'node:module';
import path from 'node:path';

type Token = { surface_form: string; reading?: string };
type Tokenizer = { tokenize: (s: string) => Token[] };

let ready: Promise<Tokenizer | null> | null = null;

const load = () => {
  if (!ready) {
    ready = new Promise((resolve) => {
      try {
        const require = createRequire(path.join(process.cwd(), 'package.json'));
        const kuromoji = require('kuromoji');
        const dicPath = path.join(path.dirname(require.resolve('kuromoji/package.json')), 'dict');
        kuromoji.builder({ dicPath }).build((err: unknown, t: Tokenizer) => {
          if (err) console.warn('読みの自動生成をスキップしました', err);
          resolve(err ? null : t);
        });
      } catch (e) {
        // 解析ツールが使えなくても、検索は今までどおり動かす
        console.warn('読みの自動生成をスキップしました', e);
        resolve(null);
      }
    });
  }
  return ready;
};

/** 漢字を含む作品名の読み（カタカナ）を返す。漢字が無い・読めない場合は null */
export const makeReader = async () => {
  const t = await load();
  return (title: string): string | null => {
    if (!t || !/[\u4e00-\u9fff々]/.test(title)) return null;
    const r = t
      .tokenize(title.normalize('NFKC'))
      .map((x) => (x.reading && x.reading !== '*' ? x.reading : x.surface_form))
      .join('');
    return r === title ? null : r;
  };
};
