import { defineEnvVars } from '@sveltejs/kit/env';
// Dynamic and server-only: an image never embeds its operator's credentials.
const optional = { schema: (value: string | undefined) => value };
export const variables = defineEnvVars({
  NOAT_DATABASE_PATH: optional,
  NOAT_DISABLE_INGEST: optional,
  FINNHUB_API_KEY: optional,
  FINNHUB_INSTRUMENTS: optional,
  OXR_APP_ID: optional
});
