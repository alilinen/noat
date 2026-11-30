import * as env from '$app/env/private';
import { building } from '$app/env';
import { getRuntime } from '#lib/server/node/runtime.ts';
import type { Handle } from '@sveltejs/kit/hooks';
import { guardRequest } from '#lib/server/request-policy.ts';
import { admit } from '#lib/server/request-budget.ts';
import { compressPublicResponse } from '#lib/server/node/public-compression.ts';
import { secureResponse } from '#lib/server/security-headers.js';

export const handle: Handle = async ({ event, resolve }) => {
  let client = 'unknown';
  try { client = event.getClientAddress(); } catch { /* Internal requests share a bounded budget. */ }
  const rejected = await guardRequest(event.request, client,
    (scope, client, limit) => admit('request:' + scope, client, limit));
  if (rejected) return secureResponse(rejected);
  return secureResponse(await compressPublicResponse(event.request, await resolve(event)));
};

export async function init() {
  if (building) return;
  const runtime = getRuntime(env);
  process.once('sveltekit:shutdown', () => runtime.stop());
}
