import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  buildUrlWithLocation,
  clearAllTransientStates,
  clearScopedState,
  DEFAULT_STATE_TTL_MS,
  parseUrlWorkspaceLocation,
  readPageSizePref,
  readScopedState,
  readSidebarPref,
  resetWorkspaceMemoryCaches,
  writePageSizePref,
  writeScopedState,
  writeSidebarPref,
} from '../src/lib/workspace-state.ts';
import {
  decodeKilnTabSlug,
  decodeQcTabSlug,
  encodeKilnTabSlug,
  encodeQcTabSlug,
  parseCategoryTab,
  parseSessionsTab,
  parseStockTab,
} from '../src/lib/workspace-tabs.ts';

function installMockStorage() {
  const store = new Map<string, string>();
  (globalThis as any).window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, String(value)),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
    },
  };
  return store;
}

beforeEach(() => {
  installMockStorage();
  resetWorkspaceMemoryCaches();
});

test('URL workspace location helpers parse and build view & tab cleanly', () => {
  assert.deepEqual(parseUrlWorkspaceLocation('?view=shipping&tab=queue'), {
    view: 'shipping',
    tab: 'queue',
  });
  assert.deepEqual(parseUrlWorkspaceLocation(''), { view: null, tab: null });
  assert.equal(
    buildUrlWithLocation('?foo=1', '/', 'category', 'color-chart'),
    '/?foo=1&view=category&tab=color-chart',
  );
  assert.equal(
    buildUrlWithLocation('?view=shipping&tab=queue', '/', 'employees', null),
    '/?view=employees',
  );
});

test('tab slug codecs map Thai kiln/QC tabs and validate slugs', () => {
  assert.equal(encodeKilnTabSlug('วางแผน'), 'planner');
  assert.equal(decodeKilnTabSlug('planner'), 'วางแผน');
  assert.equal(decodeKilnTabSlug('ประวัติ'), 'ประวัติ');
  assert.equal(encodeQcTabSlug('ซ่อม / เผาซ้ำ'), 'repair');
  assert.equal(decodeQcTabSlug('repair'), 'ซ่อม / เผาซ้ำ');
  assert.equal(parseCategoryTab('color-chart'), 'color-chart');
  assert.equal(parseCategoryTab('invalid'), undefined);
  assert.equal(parseStockTab('category:5'), 'category:5');
  assert.equal(parseStockTab('category:abc'), undefined);
  assert.equal(parseSessionsTab('policy'), 'policy');
});

test('per-user transient workspace state restores within TTL, isolates users, and expires after TTL', () => {
  const now = 1_700_000_000_000;
  const defaults = { query: '', status: '', page: 1 };

  writeScopedState(1, 'shipping.transfers', { query: 'T-B1', status: 'draft', page: 3 }, defaults, now);
  writeScopedState(2, 'shipping.transfers', { query: 'OTHER', status: 'received', page: 2 }, defaults, now);

  // Within TTL (60m < 120m): user 1 restores exact filters & page 3, isolated from user 2
  const u1 = readScopedState(1, 'shipping.transfers', defaults, DEFAULT_STATE_TTL_MS, now + 60 * 60_000);
  assert.equal(u1.restored, true);
  assert.deepEqual(u1.value, { query: 'T-B1', status: 'draft', page: 3 });

  const u2 = readScopedState(2, 'shipping.transfers', defaults, DEFAULT_STATE_TTL_MS, now + 60 * 60_000);
  assert.equal(u2.restored, true);
  assert.deepEqual(u2.value, { query: 'OTHER', status: 'received', page: 2 });

  // After TTL (121m > 120m): resets automatically to defaults
  const expired = readScopedState(1, 'shipping.transfers', defaults, DEFAULT_STATE_TTL_MS, now + 121 * 60_000);
  assert.equal(expired.restored, false);
  assert.deepEqual(expired.value, defaults);
});

test('explicit clear and logout wipe transient state while keeping long-lived preferences', () => {
  const defaults = { query: '', page: 1 };
  writeScopedState(10, 'record.employees', { query: 'สมชาย', page: 2 }, defaults);
  writeScopedState(10, 'category.colors', { query: 'ครีม', page: 4 }, defaults);
  writePageSizePref(10, 'record.employees', 50);
  writeSidebarPref(10, { executive: false, production: false, master: true, people: false });

  // Clearing one scope removes only that scope
  clearScopedState(10, 'record.employees');
  assert.equal(readScopedState(10, 'record.employees', defaults).restored, false);
  assert.equal(readScopedState(10, 'category.colors', defaults).restored, true);

  // Logout clears all transient filters/pages for user 10, but keeps pageSize & sidebar prefs
  clearAllTransientStates(10);
  assert.equal(readScopedState(10, 'category.colors', defaults).restored, false);
  assert.equal(readPageSizePref(10, 'record.employees', 25, [12, 25, 50, 100]), 50);
  assert.deepEqual(readSidebarPref(10), {
    executive: false,
    production: false,
    master: true,
    people: false,
  });
});
