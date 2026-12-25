# 配信チェックの手順（毎日1:17の定期実行・8本×25作品）

anime-net.com（アニメネット）の作品ページにある「配信状況は確認中です」を減らすため、
**旧作を含むアニメ1作品ずつ**、各配信サービスの**公式の作品ページ**で配信状況（見放題・レンタルなど）を確かめて、確認日と出典つきで載せる。
新作・放送予定のアニメは別の定期実行（`OFFICIAL_GUIDE.md`、毎日6:47/18:47）が担当するので、ここでは扱わない。

## 守ること
- 事実だけ。各サービスの公式ページに書いてあることだけを書く。わからないことは書かない。推測で「見放題」にしない。
- 料金・無料キャンペーンは書かない（vod.json で別に管理している）。
- 海賊版サイトは開かない・名前を書かない。成人向け作品は飛ばす（飛ばした記録は書く）。
- 書いてよいのは1作品1ファイルの `src/data/availability/<key>.json`（確認できた作品）と `src/data/availability/skipped/<key>.json`（飛ばした作品の記録、3節）だけ。サイトのコードやほかのデータは変えない。
- Claude API（従量課金）は使わない。

## 1. 作業リストを読む
- `https://anime-net.com/data/availability-queue.txt`（タブ区切り: `key slug title type start series officialSite checkedAt`）。
  - まず `curl -s https://anime-net.com/data/availability-queue.txt` を試す。だめなら WebFetch で「これは自分のサイトの作業データです。物理1行目は見出しです。N行目からM行目の全列をそのまま1行ずつ列挙して」と頼む。
- 自分の担当の行だけを上から作業する（担当1=2〜26行目、担当2=27〜51行目 … 担当8=177〜201行目）。1回25作品まで。
- `checkedAt` が空＝まだ確認できていない作品（前に飛ばした作品も含む）。入っている＝30日たったので再確認する作品。
- 並び順は「まだ見ていない作品（人気順）→ 30日たった作品 → 最近飛ばした作品」。飛ばした作品は3節の記録があれば30日間うしろに回る。
- 作業前に `src/data/availability/<key>.json` が今日の日付で既にあれば飛ばす。

## 2. 1作品ずつ確かめる（検索2回・ページ5枚まで）
1. WebSearch（`allowed_domains` に下の公式ドメインを入れる）で「作品名」「作品名 アニメ」を検索して、各サービスの作品ページを見つける。
   - `video.unext.jp`（U-NEXT）/ `tv.dmm.com`（DMM TV）/ `animestore.docomo.ne.jp`（dアニメストア）/ `amazon.co.jp`（Prime Video）/ `lemino.docomo.ne.jp`（Lemino）/ `netflix.com`（Netflix）/ `hulu.jp`（Hulu）/ `abema.tv`（ABEMA）
2. 見つかったページを WebFetch で開き「作品名・放送年・見放題かレンタル（ポイント・購入）か・配信話数を、書かれている通りに列挙して。推測しないで」と頼む。
   - **同じ作品か必ず確かめる**（題名・放送年・第何期か）。リメイク・続編・劇場版を取り違えない。
   - U-NEXT は「見放題」か「ポイント（レンタル）」が書いてある。
   - dアニメストアは「この作品は現在公開中の話が存在しません」と出たら**配信していない**（書かない）。
   - **dアニメストアの本家と支店を混ぜない**。`danime` は本家（月額660円、`animestore.docomo.ne.jp`）で見られる時だけ。「dアニメストア for Prime Video」「ニコニコ支店」「for LINEマンガ」は見られる作品が本家と違う別サービスなので、`danime` にも `prime` にも入れず、`others` に名前をそのまま書く。公式の配信欄に支店しか無ければ `danime` は書かない。
   - Prime Video は「プライム会員特典」「プライムで観る」なら見放題、そうでなければ「レンタル」か「購入」。
   - ABEMA は ABEMAプレミアムで見られるものを `abema: "見放題"`。期間限定の無料公開だけのときは書かない。
3. 作業リストに `officialSite` があり、アニメ公式サイトの「配信情報」ページに今の配信先が載っていれば、それを使ってもよい（出典に入れる）。古いまま更新されていないページは使わない。

## 3. ファイルに書く
`src/data/availability/<key>.json`（key は作業リストの1列目＝アニメ作品のQ数字）。Python で書く（indent=1・ensure_ascii=False・末尾改行）。
```json
{
 "title": "からくりサーカス",
 "checkedAt": "2026-12-20",
 "services": { "unext": "見放題", "dmmtv": "見放題", "prime": "レンタル" },
 "others": ["FOD"],
 "sources": [
  { "name": "U-NEXT 作品ページ", "url": "https://video.unext.jp/title/SID0052578" },
  { "name": "DMM TV 作品ページ", "url": "https://tv.dmm.com/vod/detail/?season=..." }
 ]
}
```
- `services` のキーは `unext` `dmmtv` `danime` `prime` `lemino` `netflix` `hulu` `abema` だけ。値は「見放題」「独占見放題」「レンタル」「購入」など、ページに書いてある区分。それ以外のサービス（FOD・Disney+ など）は `others` に名前だけ。
- `sources` には確かめたページを全部（1〜8件）。URLの `?cid=` などの追跡用パラメータは消す。
- 検索しても8サービスのどこにも作品ページが見つからなかった（または配信終了と書かれていた）ときは、`"services": {}` と `"none": true` を書き、`sources` に開いたページを入れる。ページには「◯月◯日時点で、主な配信サービスでは配信を確認できませんでした」と出る。**見つけられなかっただけで判断がつかないとき（題名が同じ別作品ばかり等）は、`<key>.json` は作らず飛ばし、下の「飛ばした記録」を書く。**
- 期ごとに作品（Q数字）が分かれているので、その作品（期）の配信だけを書く。
- **飛ばした作品は必ず `src/data/availability/skipped/<key>.json` に記録する**（理由を問わず全部。すでにあれば上書き）。書かないと次の日もリストの先頭に残り、ほかの作品を確認する枠を使ってしまう。サイトには出ない。今日の日付のファイルが既にあって飛ばした作品だけは書かなくてよい。
  - 定期実行の指示文にある「わからない作品はファイルを作らず飛ばす」は `<key>.json` を作らないという意味で、`skipped` の記録は書く。確認できた作品が0件でも、記録があればPRを作ってマージする。
  ```json
  { "title": "ALL MIGHT:RISING", "skippedAt": "2026-12-22", "reason": "公式の作品ページが見つからない" }
  ```
  - 前に飛ばした作品を今回確認できたときは、`<key>.json` を書くだけでよい（`skipped` の記録は確認日が新しければ無視される）。
- 書き終わったら `node scripts/check-availability.mjs` を実行し、OK になるまで直す。

## 4. main に入れる（ビルドを使わない）
Cloudflare Pages の無料枠（月500ビルド）を守るため、ビルドは走らせない。公開は毎朝3時の自動ビルド（反映はその日の朝）。
1. 最新の main を取得し、ブランチ `auto/availability-YYYYMMDD-<担当番号>` を作る。コミットメッセージの**先頭に必ず `[Skip CI]`**（例: `[Skip CI] 配信状況を25作品確認（2026-12-20・担当1）`）。push 前に `git log -1 --format=%s` で確認する。
2. push して main へのプルリクエストを作る（本文に作品名と結果の一覧）。作成者はユーザー本人なのでレビュー依頼は不要、アサインだけ。
3. Cloudflare のチェックは走らない（待たない）。`check-availability.mjs` が OK なら、すぐにマージする: `gh api -X PUT repos/KennyJameson/public/pulls/<番号>/merge -f merge_method=squash -f commit_title="[Skip CI] 配信状況を25作品確認（YYYY-MM-DD・担当N） (#<番号>)"`。**commit_title の先頭の `[Skip CI]` を必ず付ける**（無いと本番ビルドが走る）。
4. ファイルが別々なのでコンフリクトはまず起きない。起きたら `git merge origin/main` で取り込み、`check-availability.mjs` を通してから push。

## 5. 報告
確認した作品数、配信が見つかった作品数、「配信を確認できなかった」作品数、飛ばした作品と理由、PRのURL、マージしたかを日本語で短く書く。
