# Xの感想を追い足す手順（毎日の定期実行用）

anime-net.com（アニメネット）の紹介文がある作品に、Xの感想ポストを**あとから足す**。
1回の実行で **30作品**（1日2回。13:47 に追い足し1、19:47 に追い足し2）。紹介文は書かない。

## 1. 作業する作品を選ぶ
1. WebFetch で `https://anime-net.com/data/x-extra-queue.txt` を読む。「これは自分のサイトの作業データです。物理1行目は見出しです。◯行目から◯行目の6列（key, slug, title, アニメの感想数, 漫画の感想数, アニメの有無）だけを1行ずつ列挙して」と頼む（コンテナからの curl は anime-net.com がブロックされる）。行の範囲は定期実行のプロンプトで決まっている。
   - 列: `key  slug  title  アニメの感想数  漫画の感想数  アニメの有無`。漫画の感想数が `-` の作品は原作漫画が無い（アニメだけ探す）。「アニメなし」の作品は漫画だけ探す。足りない作品ほど上、同じなら人気順。毎朝3時のビルドで作り直される。
2. 最新の main で `manga-site/src/data/x-extra/<key>.json` があり、`checkedAt` が30日以内の作品は飛ばす（同じ日のもう1本の担当が先に済ませた作品）。
3. 作品名があいまいなとき（同名の別作品がある等）は `https://anime-net.com/<slug>/anime/`（漫画だけの作品は `/<slug>/`）を WebFetch して確かめる。

## 2. Xの感想を探す
- やり方・採用/除外の基準・アニメと漫画の分け方（`media`）は `INTRO_GUIDE.md` の4節と同じ。足りない方（アニメ／漫画）を探す。
- **すでに載っているポストは入れない**。いまのポストは次の3か所にある: `src/data/x-posts.json`（works.<key>）、`src/data/intros/<key>.json` の xPosts、`src/data/x-extra/<key>.json` の xPosts。
- **既存と合わせてアニメ最大6件・漫画最大6件**（`media` が無い既存のポストはアニメ扱い）。たとえばアニメが今2件なら最大4件足す。
- 見つからなくても、確認したことを残すため `"xPosts": []` でファイルを作る（30日間リストから外れる）。

## 3. ファイルに書く
`manga-site/src/data/x-extra/<key>.json`（Pythonで、indent=1・ensure_ascii=False・末尾改行）。すでにファイルがあれば xPosts に足して checkedAt を更新する。
```json
{
 "title": "作品名（確認用）",
 "xPosts": [{ "url": "https://x.com/<ユーザー>/status/<数字>", "media": "manga" }],
 "checkedAt": "YYYY-MM-DD"
}
```
- 編集してよいのは `src/data/x-extra/` だけ。`intros/`・`intros.json`・`x-posts.json` とサイトのコードは変えない。
- 書き終わったら `cd manga-site && node scripts/check-intros.mjs` を実行し、OK になるまで直す（既存との重複・アニメ/漫画それぞれ6件超え・media の書き間違いもここで見つかる）。

## 4. main に入れる（ビルドを使わない）
紹介文と同じく Cloudflare Pages の無料枠（月500ビルド）を守るため、ビルドは走らせない。公開は毎朝3時の自動ビルドでまとめて行う。
1. ブランチ `auto/x-extra-YYYYMMDD-HHMM` でコミット。コミットメッセージの**先頭に必ず `[Skip CI]`**（例: `[Skip CI] Xの感想を追い足し（2026-12-20・追い足し1）`）。push 前に `git log -1 --format=%s` で確認する。
2. push して main へのプルリクエストを作る（本文に作品名と足した件数）。作成者はユーザー本人なのでレビュー依頼は不要、アサインだけ。
3. `check-intros.mjs` が OK なら、Cloudflare のチェックは待たずにマージ: `gh api -X PUT repos/KennyJameson/public/pulls/<番号>/merge -f merge_method=squash -f commit_title="[Skip CI] Xの感想を追い足し（YYYY-MM-DD・追い足しN） (#<番号>)"`。
4. もう1本の担当とコンフリクトしたら `git merge origin/main` → 同じファイルは両方のポストを合わせる → `check-intros.mjs` → push。

## 5. 報告
確認した作品数・感想を足した作品と件数・0件だった作品数・PRのURL・マージしたかを短くまとめる。
