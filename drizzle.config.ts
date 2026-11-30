import { defineConfig } from 'drizzle-kit';
export default defineConfig({ dialect: 'postgresql', schema: './src/lib/server/account/schema.ts', out: './migrations/postgres',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' } });
