# DMMブックスの作品別リンクを作る手順（定期作業）

漫画の「読んでみたくなったら」箱の DMMブックス ボタンを、DMMブックスのトップではなく「作品名で検索したページ」へ飛ばすためのリンクを、A8 の管理画面で1作品ずつ作って `src/data/dmmbooks-links.json` に貼る。

## ルール（必ず守る）
- **リンクは A8 の画面で作る。自分で URL を組み立てたり、作ったリンクを書き換えたりしない**（A8「生成されたリンクは変更しないよう」）。
- **1回 10 作品まで**。人気作品の上位 30 作品だけが対象（A8 規約 8.1.20：網羅的・大量のリンク取得は禁止。自サイト運営に必要な範囲だけ）。
- 飛び先は `https://book.dmm.com/` の中だけ。

## 対象と順番
1. `src/data/saishinkan-targets.json` の targets（上から順）
2. 足りなければ、漫画ページがある作品を作品トップの閲覧数（`src/data/catalog/pageviews.json`）の多い順
- 合計 30 作品まで。`dmmbooks-links.json` にすでにある slug は飛ばす。30 作品そろったら、上の並びで 30 位以内に新しく入った作品だけ足す（何も無ければ何もしない）

## 作り方（Claude in Chrome の Browser 2＝アニメネット用プロフィール）
1. `https://media-console.a8.net/program/create-goods-link?programId=s00000000842023` を開く（ログイン切れならユーザーに「Browser 2 で A8 に再ログインして」と頼んで終わる）
2. 一番下の「フリー素材生成（SNS・note対応）」の「リンク先URL」に `https://book.dmm.com/search/?searchstr=<作品名をURLエンコード>` を入れて「商品リンクを作成」
3. 出てきた「通常広告用」のリンク（`https://px.a8.net/svt/ejp?a8mat=…&a8ejpredirect=…`）をそのままコピーして、`links` に `"<slug>": { "title": 作品名, "url": リンク, "createdAt": "YYYY-MM-DD" }` を足す
   - ページのJSでリンクを読むと伏せ字になることがある。そのときは「通常広告用」のリンク文字列をコピーボタンで取るか、画面の表示を読む
4. 検索ページで作品が出るか（0件でないか）をブラウザで確認。0件なら作品名を短くして作り直す

## 反映
- ブランチ `auto/dmmbooks-YYYYMMDD` → main に PR → マージ（ユーザーの常設許可あり）
- JSON は indent=1 + 末尾改行
