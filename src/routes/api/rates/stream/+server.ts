import type { RequestHandler } from './$types';
// This runtime delivers one stored snapshot per minute over HTTP.
export const GET: RequestHandler = () => new Response(null, { status: 426, headers: { 'Cache-Control': 'no-store', 'X-Noat-Transport': 'poll' } });
