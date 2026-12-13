import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertDemoDatabaseTarget } from '../src/demo/safety.js';
import { resolveAllowedOriginsAndHosts } from '../src/runtime-env.js';

test('assertDemoDatabaseTarget blocks production database names and local port 5434', () => {
  assert.throws(
    () => assertDemoDatabaseTarget('postgresql://lthai:pw@127.0.0.1:5434/lthai', 'lthai'),
    /ปฏิเสธ/,
  );
  assert.throws(
    () => assertDemoDatabaseTarget('postgresql://lthai:pw@127.0.0.1:5434/lthai_demo', 'lthai_demo'),
    /5434/,
  );
  assert.throws(
    () => assertDemoDatabaseTarget('postgresql://user:pw@ep-demo.neon.tech/neondb', 'wrong_db'),
    /--confirm-db neondb/,
  );
  assert.throws(
    () => assertDemoDatabaseTarget('postgresql://user:pw@ep-demo.neon.tech/lthai', 'lthai'),
    /ปฏิเสธ/,
  );
});

test('assertDemoDatabaseTarget accepts explicit non-production demo database', () => {
  const info = assertDemoDatabaseTarget(
    'postgresql://user:pw@ep-cool-sky.aws.neon.tech/neondb?sslmode=require',
    'neondb',
  );
  assert.deepEqual(info, {
    database: 'neondb',
    host: 'ep-cool-sky.aws.neon.tech',
    port: '5432',
  });
});

test('resolveAllowedOriginsAndHosts includes Vercel URLs and APP_ORIGINS cleanly', () => {
  const res = resolveAllowedOriginsAndHosts({
    APP_ORIGINS: 'https://lthai-demo.vercel.app',
    VERCEL_URL: 'lthai-demo-abc123-ake-85fb.vercel.app',
    VERCEL_BRANCH_URL: 'lthai-demo-git-new-feature-ake-85fb.vercel.app',
    VERCEL_PROJECT_PRODUCTION_URL: 'lthai-demo.vercel.app',
    API_INTERNAL_HOSTS: 'api',
  });
  assert.ok(res.origins.includes('https://lthai-demo.vercel.app'));
  assert.ok(res.origins.includes('https://lthai-demo-abc123-ake-85fb.vercel.app'));
  assert.ok(res.origins.includes('https://lthai-demo-git-new-feature-ake-85fb.vercel.app'));
  assert.ok(res.internalHosts.includes('lthai-demo.vercel.app'));
  assert.ok(res.internalHosts.includes('api'));
});
