# 作品データの誤りを確かめて直す手順（毎朝の定期実行用）

毎日のビルドの最後に `scripts/check-data.mjs` が動き、作品の取り違え・放送日や期の矛盾・配信先の食い違いを
`https://anime-net.com/data/data-check.json` に書き出す。この手順では、それを読んで **公式サイトで確かめ、確かめられたものだけ直す**。

## 守ること
- 推測で直さない。公式サイト・公式X・配信サービスの作品ページで確かめられないものは直さず、報告に「判断できない」と書く。
- 直すのは下の表のファイルだけ。プログラム（scripts・src/lib・src/pages）は変えない。プログラムの直しが必要なら、原因を報告に書く。
- 2027-02-01 までは、この手順の後に `KAIZEN_GUIDE.md` の2節（サイト全体の点検）も行う。その直しだけは、KAIZEN_GUIDE.md 1節の表の範囲でプログラムも変えてよい。1日の上限は2つ合わせて15件。
- 1回に最大15件。`error` を先に、`warn` はその後。
- JSONは Python で書く（元のファイルと同じ indent・ensure_ascii=False・末尾改行）。関係ない行を変えない。

## 1. 点検結果を読む
- `curl -s https://anime-net.com/data/data-check.json`。`checkedAt` が2日以上前なら、ビルドが止まっている可能性があるので、そのことだけ報告して終わる。
- `items` が0件なら、何も変えずに終わる（ユーザーに報告しない）。
- 最新の main を取り、同じ誤りがもう直っていないか確かめる（公開は毎朝3時なので、昨日直した分がまだ残っていることがある）。

## 2. 種類ごとの直し方
| id の先頭 | 意味 | 直す場所 |
|---|---|---|
| `link-other` `link-prefix` `link-title` `link-old` `link-missing` `link-differ` | Annict・AniListの作品が、サイトの別の作品につながっている | `src/data/ranking-overrides.json` の `links` に `"annict:16900": { "workId": "Q137477277", "label": "第2期" }`（label は続編のときだけ。正しい作品がサイトに無いなら `"workId": null`）。Q数字は `https://anime-net.com/data/anime.json` で題名から探す |
| `key-missing` `key-title` | ファイルのキーと作品が合わない | 正しいキーがわかれば、そのファイルのキー（ファイル名）を直す |
| `season-*` `date-*` `stream-gap` | 放送日・期・曜日の矛盾 | 公式サイトを見て `src/data/official.json` を直し、`checkedAt` を今日にする |
| `vod-*` | 配信先の食い違い | 公式サイトの配信ページか各サービスの作品ページを見て `src/data/availability/<キー>.json`（無ければ作る）を直し、`checkedAt` を今日にする。書き方は AVAILABILITY_GUIDE.md |
| （点検には出ない）話数・1話の長さの誤り | 作品ページの「全◯話×◯分」が違う | `src/data/episode-overrides.json` に正しい話数・分数と、確認したページを書く |
| `twin` | 同じ作品の二重登録 | 直さず報告する。どちらを残すか決まったら `src/data/same-works.json` に書く |
| `article:` | 記事に報酬の出るリンクが無い、ほかのページからの入口が無い、または画像も図も無い（`scripts/check-articles.mjs`） | 配信先は公式ページで確かめて `src/data/availability/<キー>.json` に足す。確かめられない時と、入口や画像・図が無い時は、直さず報告する |
| `check-failed` | 点検プログラムが止まった | 直さず報告する |

## 3. 確かめたら正しかったもの
`src/data/data-check-ok.json` の `ok` に、点検結果の `id` をキーにして書く。`detail` は点検結果の文をそのまま写す（中身が変わったら、また知らせるため）。
```json
"season-day:Q132916278/": { "title": "幻想水滸伝", "detail": "（点検結果のdetailをそのまま）", "reason": "第1話だけ土曜に拡大放送（公式サイトで確認）", "date": "2026-12-23" }
```
確かめられなかったものは、ここに書かない。

## 4. main に入れる
1. `node scripts/check-availability.mjs` と `node scripts/check-facts.mjs`（名前の点検。直し方は INTRO_GUIDE.md 5-0節）が OK で、`official.json`・`ranking-overrides.json`・`data-check-ok.json` が正しいJSONであることを確かめる。
2. ブランチ `auto/data-check-YYYYMMDD`、コミットメッセージとマージの commit_title の先頭に **必ず `[Skip CI]`**。PRの本文に、直した作品・根拠のURLを書く。
3. すぐに squash でマージする（公開は次の朝3時のビルド）。

## 5. 報告
直したものか、判断できないものがあった日だけ、日本語で短く報告する（作品名・何が違っていたか・どう直したか・根拠のURL）。
同じ「判断できない」を毎日くり返さない。前の日までに報告済みで変化が無いものは書かない。
