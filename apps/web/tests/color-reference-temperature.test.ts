import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canSetColorReferenceTemperature, referenceTemperatureLabel, referenceTemperaturePayload } from '../src/lib/color-chart.ts';

test('displays a missing reference, a single decimal temperature, or both endpoints in °C', () => {
  assert.equal(referenceTemperatureLabel(null, null), 'ยังไม่ระบุ');
  assert.equal(referenceTemperatureLabel(1234.5, null), '1234.5 °C');
  assert.equal(referenceTemperatureLabel(1195, 1200), '1195–1200 °C');
});

test('submits both endpoints and explicitly clears the upper bound when a range becomes a single value', () => {
  assert.deepEqual(referenceTemperaturePayload('1195', '1200'), { temperature_c: 1195, temperature_max_c: 1200 });
  assert.deepEqual(referenceTemperaturePayload('1234.5', ''), { temperature_c: 1234.5, temperature_max_c: null });
  assert.deepEqual(referenceTemperaturePayload(' ', ' '), { temperature_c: null, temperature_max_c: null });
});

test('rejects an upper endpoint alone, reversed or empty ranges, and invalid temperatures', () => {
  for (const [low, high] of [['', '1200'], ['1200', '1195'], ['1200', '1200'], ['0', ''], ['-1', ''], ['Infinity', ''], ['abc', ''], ['1195', 'abc']]) {
    assert.throws(() => referenceTemperaturePayload(low, high), Error, JSON.stringify([low, high]));
  }
});

test('editing needs access to both the color chart and finishing temperatures', () => {
  assert.equal(canSetColorReferenceTemperature(['color_chart.read', 'finishing.temperature']), true);
  for (const permissions of [[], ['finishing.temperature'], ['color_chart.read', 'color_chart.manage']]) {
    assert.equal(canSetColorReferenceTemperature(permissions), false);
  }
});
