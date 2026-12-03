import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultCollapsedNavGroups,
  editorPayload,
  ensureGroupExpanded,
  matchesEmployeeFilter,
  readCollapsedNavGroups,
  toggleNavGroup,
} from '../src/lib/model.ts';

test('editing a user preserves password when blank and converts linked ids and status', () => {
  const form = new FormData();
  form.set('username', 'office');
  form.set('password', '');
  form.set('role_id', '2');
  form.set('employee_id', '');
  assert.deepEqual(editorPayload('users', form, true), {
    username: 'office', role_id: 2, employee_id: null, active: false,
  });
});

test('employee and account status payloads use booleans for both checkbox states', () => {
  for (const view of ['employees', 'users'] as const) {
    const form = new FormData();
    if (view === 'employees') form.set('first_name', 'สมใจ');
    assert.equal(editorPayload(view, form, false).active, false);
    form.set('active', 'on');
    assert.equal(editorPayload(view, form, false).active, true);
  }
});

test('role payload retains all selected permissions rather than only the last selection', () => {
  const form = new FormData();
  form.set('name', 'ผู้บันทึก');
  form.append('permissions', 'employees.read');
  form.append('permissions', 'employees.update');
  assert.deepEqual(editorPayload('roles', form, false), {
    name: 'ผู้บันทึก', permissions: ['employees.read', 'employees.update'],
  });
});

test('employee filters keep archived records out of current and active lists', () => {
  const archived = { active: 1, archived: 1 };
  assert.equal(matchesEmployeeFilter(archived, 'current'), false);
  assert.equal(matchesEmployeeFilter(archived, 'active'), false);
  assert.equal(matchesEmployeeFilter(archived, 'archived'), true);
  assert.equal(matchesEmployeeFilter({ active: 0, archived: 0 }, 'inactive'), true);
  assert.equal(matchesEmployeeFilter({ active: 0, archived: 1 }, 'all'), true);
});

test('sidebar defaults collapse people group only when production is visible and active view is elsewhere', () => {
  assert.deepEqual(defaultCollapsedNavGroups('production', true), {
    executive: false, production: false, master: false, people: true,
  });
  assert.deepEqual(defaultCollapsedNavGroups('people', true), {
    executive: false, production: false, master: false, people: false,
  });
  assert.deepEqual(defaultCollapsedNavGroups('people', false), {
    executive: false, production: false, master: false, people: false,
  });
});

test('readCollapsedNavGroups parses saved state safely and ignores invalid or unknown entries', () => {
  const fallback = { executive: false, production: false, master: false, people: true };
  assert.deepEqual(readCollapsedNavGroups(null, fallback), fallback);
  assert.deepEqual(readCollapsedNavGroups('{bad json', fallback), fallback);
  assert.deepEqual(
    readCollapsedNavGroups(JSON.stringify({ production: true, master: 'yes', people: false, extra: true }), fallback),
    { executive: false, production: true, master: false, people: false },
  );
});

test('toggleNavGroup and ensureGroupExpanded update only the targeted group', () => {
  const initial = { executive: false, production: false, master: false, people: true };
  const toggled = toggleNavGroup(initial, 'people');
  assert.deepEqual(toggled, { executive: false, production: false, master: false, people: false });
  assert.deepEqual(toggleNavGroup(toggled, 'production'), { executive: false, production: true, master: false, people: false });
  assert.deepEqual(ensureGroupExpanded({ executive: true, production: true, master: true, people: true }, 'executive'), {
    executive: false, production: true, master: true, people: true,
  });
});
