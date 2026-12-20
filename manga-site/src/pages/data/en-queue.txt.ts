// 英語版（/en/）の定期実行が読む作業リスト。EN_GUIDE.md 1節
// 列: rank key slug en ja todo（write=英文がまだ／recheck=米国配信の確認から30日超）
// /data/* は _headers で noindex
import type { APIRoute } from 'astro';
import { enWorks } from '../../lib/en';

export const GET: APIRoute = () => {
  const old = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const lastCheck = (c: NonNullable<(typeof enWorks)[number]['c']>) =>
    [c.usNoneCheckedAt, ...(c.us ?? []).map((u) => u.checkedAt)].filter(Boolean).sort().pop() ?? '';
  const rows = enWorks
    .map((w) => {
      const todo = !w.c?.sections?.length ? 'write' : lastCheck(w.c) < old ? 'recheck' : null;
      return todo ? [w.rank, w.key, w.slug, w.en, w.f.title, todo].join('\t') : null;
    })
    .filter(Boolean);
  return new Response(['rank\tkey\tslug\ten\tja\ttodo', ...rows].join('\n') + '\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
