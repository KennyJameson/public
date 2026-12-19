// お問い合わせフォームの送信先（Cloudflare Pages Functions・無料枠）。/contact/ のフォームから POST される。
// 届いた内容を Cloudflare Email Service（無料プランは「確認済みの宛先」だけに送れる＝自分宛てなのでOK）で
// CONTACT_TO（animenet.japan@gmail.com）へメールする。迷惑送信は Turnstile ＋ 隠し欄（ハニーポット）で防ぐ。
//
// 設定（Cloudflare ダッシュボード > Workers & Pages > anime-net > 設定 > 変数とシークレット、本番）:
//   TURNSTILE_SECRET   Turnstile のシークレットキー
//   CF_ACCOUNT_ID      Cloudflare のアカウントID
//   CF_EMAIL_TOKEN     メール送信の権限を付けた API トークン
//   CONTACT_TO         受信先（未設定なら animenet.japan@gmail.com）
//   CONTACT_FROM       差出人（未設定なら contact@anime-net.com。Email Service に登録したドメインのアドレス）
//   ※ サイトキーはビルド時の変数 PUBLIC_TURNSTILE_SITE_KEY（フォーム側で使う）

const TYPES = ['掲載内容の誤り・修正のご依頼', '広告・提携のご相談', '権利者の方からのご連絡', 'その他'];
const LIMIT = { name: 50, email: 254, url: 500, body: 3000 };

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const clean = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
const oneLine = (s) => s.replace(/\s+/g, ' ');

export async function onRequestPost({ request, env }) {
  // 他サイトからの送信は受けない
  const origin = request.headers.get('origin');
  if (origin && !/^https:\/\/(anime-net\.com|([a-z0-9-]+\.)?anime-net\.pages\.dev)$/.test(origin) && !origin.startsWith('http://localhost')) {
    return json(403, { ok: false, error: '送信できませんでした。' });
  }

  let form;
  try { form = await request.formData(); } catch { return json(400, { ok: false, error: '送信内容を読み取れませんでした。' }); }

  // 隠し欄に入力がある＝ロボット。成功したふりをして何もしない
  if (clean(form.get('website'), 100)) return json(200, { ok: true });

  const type = clean(form.get('type'), 50);
  const name = oneLine(clean(form.get('name'), LIMIT.name));
  const email = oneLine(clean(form.get('email'), LIMIT.email));
  const url = oneLine(clean(form.get('url'), LIMIT.url));
  const body = clean(form.get('body'), LIMIT.body);
  const agree = form.get('agree');

  if (!TYPES.includes(type)) return json(400, { ok: false, error: 'お問い合わせの種類を選んでください。' });
  if (!name) return json(400, { ok: false, error: 'お名前を入力してください。' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { ok: false, error: 'メールアドレスを正しく入力してください。' });
  if (url && !/^https?:\/\//.test(url)) return json(400, { ok: false, error: 'ページのURLは https:// から入力してください。' });
  if (body.length < 5) return json(400, { ok: false, error: 'お問い合わせ内容を入力してください。' });
  if (!agree) return json(400, { ok: false, error: 'プライバシーポリシーへの同意が必要です。' });

  if (!env.TURNSTILE_SECRET || !env.CF_ACCOUNT_ID || !env.CF_EMAIL_TOKEN) {
    return json(503, { ok: false, error: 'ただいまフォームの準備中です。時間をおいてお試しください。' });
  }

  // Turnstile（ロボット確認）
  const ts = new FormData();
  ts.append('secret', env.TURNSTILE_SECRET);
  ts.append('response', String(form.get('cf-turnstile-response') ?? ''));
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) ts.append('remoteip', ip);
  const verify = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: ts })
    .then((r) => r.json()).catch(() => ({ success: false }));
  if (!verify.success) return json(400, { ok: false, error: 'ロボット確認ができませんでした。ページを再読み込みしてもう一度お試しください。' });

  const sentAt = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ');
  const text = [
    `種類: ${type}`,
    `お名前: ${name}`,
    `メール: ${email}`,
    `ページ: ${url || '（なし）'}`,
    `送信日時: ${sentAt}（日本時間）`,
    '',
    '―― 内容 ――',
    body,
    '',
    '――',
    'anime-net.com のお問い合わせフォームから送信されました。このメールに返信すると、お客様宛てになります。',
  ].join('\n');

  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/email/sending/send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.CF_EMAIL_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      to: env.CONTACT_TO || 'animenet.japan@gmail.com',
      from: env.CONTACT_FROM || 'contact@anime-net.com',
      reply_to: email,
      subject: `【アニメネット】${type}（${name} 様）`.slice(0, 150),
      text,
    }),
  }).catch(() => null);

  const out = res ? await res.json().catch(() => ({})) : {};
  if (!res || !res.ok || out.success === false) {
    console.log('contact send failed', res && res.status, JSON.stringify(out.errors || out));
    return json(502, { ok: false, error: '送信に失敗しました。時間をおいてもう一度お試しください。' });
  }
  return json(200, { ok: true });
}

export const onRequest = () => json(405, { ok: false, error: 'Method Not Allowed' });
