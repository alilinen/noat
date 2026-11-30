import type { RequestHandler } from './$types';
import { getRuntime } from '#lib/server/node/runtime.ts';
import { indexResponse } from '#lib/server/indices/service.ts';

export const GET: RequestHandler = ({ url }) => indexResponse(url, getRuntime().db, 'summary');
