# ランキング3D動画の元

いつ使うか：`scripts/ranking-card/video3d.bundle.js` の見た目や動きを直すとき。毎週の動画づくりでは触らない。

作り直し方（manga-site とは別の作業フォルダで。サイトの package.json には足さない）：

1. `npm i three@0.188.0 opentype.js@1.3.4 esbuild` を入れて、`main.js` をコピーする。
2. `node_modules/three/examples/jsm/loaders/TTFLoader.js` の `https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/+esm` を `opentype.js` に書き換える。
3. `npx esbuild main.js --bundle --minify --format=iife --legal-comments=inline --outfile=video3d.bundle.js` → `scripts/ranking-card/` に置く。

ルール：

- 公式画像の上に文字や紙吹雪を重ねない。発表前の作品の絵は見せない（裏面の「?」だけ）。
- 秒の割りは `video.html` と同じ（最初1.5秒、10〜4位は1.5秒、3〜1位は2.25秒、最後3秒）。変えると `bgm.m4a` とずれる。
- ライブラリ：three.js（MIT）、opentype.js（MIT）。
