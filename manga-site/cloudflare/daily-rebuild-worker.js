// Cloudflare Workers の Cron Trigger で毎日1回、Pages のデプロイフックを呼んで再ビルドする。
// Workers の「設定 > 変数とシークレット」に DEPLOY_HOOK_URL（Pagesのデプロイフック URL）を登録し、
// 「設定 > トリガー > Cron」に `0 18 * * *`（日本時間 3:00）を追加する。
export default {
  async scheduled(_event, env) {
    const res = await fetch(env.DEPLOY_HOOK_URL, { method: 'POST' });
    console.log(`deploy hook: HTTP ${res.status}`);
  },
};
