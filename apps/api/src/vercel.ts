import express from 'express';
import { attachDatabasePool } from '@vercel/functions';
import { createApplication } from './app.js';
import { createPgPool, resolveAllowedOriginsAndHosts } from './runtime-env.js';

// Vercel detects Express backends via direct framework import in the entrypoint.
const rootApp = express();
rootApp.disable('x-powered-by');

let cachedApiApp: express.Express | null = null;

function getApiApp(): express.Express {
  if (cachedApiApp) return cachedApiApp;
  const pool = createPgPool(process.env);
  attachDatabasePool(pool);
  const { origins, internalHosts } = resolveAllowedOriginsAndHosts(process.env);
  const { app } = createApplication(pool, {
    origins,
    internalHosts,
    secureCookies: process.env.COOKIE_SECURE !== 'false',
    trustProxy: process.env.TRUST_PROXY !== 'false',
    cookieSameSite: process.env.COOKIE_SAMESITE === 'strict' ? 'strict' : 'lax',
    demoMode: process.env.DEMO_MODE === 'true',
    allowVercelSameOrigin: process.env.VERCEL === '1' || process.env.VERCEL === 'true',
  });
  cachedApiApp = app;
  return cachedApiApp;
}

rootApp.use((req, res, next) => {
  try {
    getApiApp()(req, res, next);
  } catch (error) {
    console.error('Vercel API bootstrap error:', error instanceof Error ? error.message : String(error));
    res.status(500).json({ error: 'ระบบยังไม่พร้อมให้บริการ กรุณาตรวจสอบการตั้งค่าฐานข้อมูล' });
  }
});

export default rootApp;
