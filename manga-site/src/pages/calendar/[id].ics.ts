// 放送カレンダー（iCalendar形式）。中身は lib/calendar.ts
import type { APIRoute } from 'astro';
import { allCalendars, toIcs, type Cal } from '../../lib/calendar';

export const getStaticPaths = () => allCalendars().map((c) => ({ params: { id: c.id }, props: { c } }));
export const GET: APIRoute = ({ props }) => new Response(toIcs((props as { c: Cal }).c), { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
