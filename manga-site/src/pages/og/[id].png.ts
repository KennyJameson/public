// OGP画像（ビルド時に作る）
import type { APIRoute } from 'astro';
import { ogCards } from '../../lib/og-cards';
import { renderOg, type OgCard } from '../../lib/og';

export function getStaticPaths() {
  return ogCards().map(({ id, card }) => ({ params: { id }, props: { card } }));
}
export const GET: APIRoute = async ({ props }) => {
  const png = await renderOg((props as { card: OgCard }).card);
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
