# 配信状況（1作品1ファイル）

アニメ1作品＝1ファイル `<アニメ作品のQ数字>.json`。配信チェックの定期実行（`AVAILABILITY_GUIDE.md`）がここに追加・更新する。
`../availability.json`（新作の公式情報の定期実行が書く）と両方を読み、同じ作品は確認日が新しいほうを使う。

```json
{
 "title": "作品名（確認用）",
 "checkedAt": "2026-12-20",
 "services": { "unext": "見放題", "dmmtv": "見放題", "danime": "レンタル" },
 "others": ["FOD"],
 "sources": [{ "name": "U-NEXT 作品ページ", "url": "https://video.unext.jp/title/..." }],
 "note": "第1期の配信先です。"
}
```
- 主な配信サービスで1つも配信が見つからなかったときは `"services": {}` にして `"none": true` を書く（ページには「◯月◯日時点で配信を確認できませんでした」と出る）。
- 書いたら `node scripts/check-availability.mjs` で確かめる。
