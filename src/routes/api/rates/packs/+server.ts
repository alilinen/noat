import type { RequestHandler } from './$types';
import { reusablePacksResponse } from '#lib/server/reusable-packs.ts';
import { getRuntime } from '#lib/server/node/runtime.ts';
import { admit } from '#lib/server/request-budget.ts';
export const GET: RequestHandler = ({ url, getClientAddress }) => reusablePacksResponse(url, getRuntime().db, getRuntime().cache, Date.now(), async () => admit('history',getClientAddress(),30));
