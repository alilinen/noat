// The HTML shell adds SvelteKit's generated script hashes in its CSP meta tag.
// This header also covers static assets, error pages and API responses.
export const securityHeaders = {
  'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()'
};

/** @param {Response} response */
export function secureResponse(response) {
  // An upgraded transport is not an HTML response; preserve its attached socket.
  if (response.status === 101) return response;
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(securityHeaders)) {
    if (name === 'Content-Security-Policy' && headers.has(name)) headers.append(name, value);
    else headers.set(name, value);
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
