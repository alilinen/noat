import type { RequestHandler } from './$types';
import { previewsResponse } from '#lib/server/history-previews.ts';
import { getRuntime } from '#lib/server/node/runtime.ts';
import { admit } from '#lib/server/request-budget.ts';

export const GET: RequestHandler = ({ url, getClientAddress }) => previewsResponse(url, getRuntime().db, getRuntime().cache, Date.now(), async () => admit('history', getClientAddress(), 30));
