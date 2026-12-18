# 紹介文（1作品1ファイル）

1作品＝1ファイル `<作品キー>.json`。定期実行がここに追加する（同じJSONを取り合わないのでコンフリクトしない）。
古い `../intros.json` / `../x-posts.json` の分もそのまま表示される（両方を読む）。

```json
{
 "title": "作品名（確認用）",
 "text": "段落1\n\n段落2",
 "sources": [{ "name": "TVアニメ公式サイト", "url": "https://..." }],
 "xPosts": [{ "url": "https://x.com/<ユーザー>/status/<数字>" }],
 "updatedAt": "YYYY-MM-DD"
}
```

追加したら `node scripts/check-intros.mjs` で確認する。
