import type { RequestHandler } from './$types';
// Public liveness must stay cheap even during a storage incident. Runtime startup
// already fails closed if the database cannot be opened or migrated.
export const GET: RequestHandler = () => Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
