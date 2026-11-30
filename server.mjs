// Retain the adapter's server, timeouts and graceful shutdown while protecting
// its static responses too (prerendered pages do not pass through app hooks).
import { server } from './build/index.js';
import { securityHeaders } from './src/lib/server/security-headers.js';
server.prependListener('request', (_request, response) => {
  for (const [name, value] of Object.entries(securityHeaders)) response.setHeader(name, value);
});
