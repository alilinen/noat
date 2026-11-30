import type { RequestHandler } from './$types';
import { intradayResponse } from '#lib/server/intraday.ts';
import { getRuntime } from '#lib/server/node/runtime.ts';
import { admit } from '#lib/server/request-budget.ts';

export const GET: RequestHandler = ({ url, getClientAddress }) => intradayResponse(url, getRuntime().db, getRuntime().cache, Date.now(), async () => admit('history', getClientAddress(), 30));
