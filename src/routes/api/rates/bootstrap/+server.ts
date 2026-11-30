import { dev } from '$app/env';
import type { RequestHandler } from './$types';
import { publicRatesResponse } from '#lib/server/public-rates.ts';
import { getRuntime } from '#lib/server/node/runtime.ts';

export const GET: RequestHandler = async ({ url }) => {
  const response = await publicRatesResponse(url, getRuntime().db, 'bootstrap', dev, getRuntime().cache);
  response.headers.set('X-Noat-Transport', 'poll');
  return response;
};
