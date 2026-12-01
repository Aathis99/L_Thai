import assert from 'node:assert/strict';import {test} from 'node:test';import {tileFixture} from './tile-test-helpers.js';import {migrate} from '../src/database.js';
import { parseReferenceTemperature } from '../src/color-chart/reference-temperature.js';

test('reference temperature parser accepts a finite range and validates both endpoints', () => {
  const range = { temperature_c: 1195, temperature_max_c: 1200 };
  assert.deepEqual(parseReferenceTemperature(range), range);
  for (const upper of [1194, 1195, NaN, Infinity, -Infinity, '1200', true]) {
    assert.throws(() => parseReferenceTemperature({ ...range, temperature_max_c: upper }));
  }
  assert.throws(() => parseReferenceTemperature({ ...range, temperature_c: null }));
});

test('a reference range and firing atmosphere survive reload and scalar edits', async t => {
  const { pool, call } = await tileFixture(t);
  const id = (await call('/color-chart', 'POST', { name: 'QA coffee' })).body.id;
  await pool.query("UPDATE color_chart_entries SET atmosphere_code='R' WHERE id=$1", [id]);
  const path = `/color-chart/${id}/reference-temperature`;
  const range = await call(path, 'PUT', { temperature_c: 1195, temperature_max_c: 1200 });
  assert.equal(range.status, 200);
  assert.equal(range.body.reference_temperature_max_c, 1200);
  for (const upper of [1190, 1195])
    assert.equal((await call(path, 'PUT', { temperature_c: 1195, temperature_max_c: upper })).status, 400);
  await migrate(pool);
  const read = async () => (await call('/color-chart')).body.items[0];
  const entry = await read();
  assert.equal(entry.reference_temperature_c, 1195);
  assert.equal(entry.reference_temperature_max_c, 1200);
  assert.equal(entry.atmosphere_code, 'R');
  assert.equal(entry.atmosphere_name_th, 'รีดักชัน');
  for (const upper of [1190, 1195])
    await assert.rejects(pool.query('UPDATE color_reference_temperatures SET temperature_max_c=$2 WHERE color_id=$1', [id, upper]));
  for (const value of [1210, null]) {
    assert.equal((await call(path, 'PUT', { temperature_c: value })).status, 200);
    const updated = await read();
    assert.equal(updated.reference_temperature_c, value);
    assert.equal(updated.reference_temperature_max_c, null);
    assert.equal(updated.atmosphere_code, 'R');
  }
});
test('reference temperatures are optional, isolated, validated and survive migration',async t=>{const {pool,call}=await tileFixture(t);const id=(await call('/color-chart','POST',{name:'QA reference'})).body.id;const list=()=>call('/color-chart');assert.equal((await list()).body.items[0].reference_temperature_c,null);for(const v of [1234.5,1250,null]){const r=await call(`/color-chart/${id}/reference-temperature`,'PUT',{temperature_c:v});assert.equal(r.status,200);assert.equal((await list()).body.items[0].reference_temperature_c,v);}for(const b of [{},{temperature_c:0},{temperature_c:-1},{temperature_c:'1234'},{temperature_c:true},{temperature_c:1234,extra:1}])assert.equal((await call(`/color-chart/${id}/reference-temperature`,'PUT',b)).status,400);await call(`/color-chart/${id}/reference-temperature`,'PUT',{temperature_c:1234.5});await migrate(pool);assert.equal((await list()).body.items[0].reference_temperature_c,1234.5);assert.equal((await call('/color-chart/99999/reference-temperature','PUT',{temperature_c:1000})).status,404);await call(`/color-chart/${id}`,'DELETE');assert.equal((await pool.query('SELECT * FROM color_reference_temperatures')).rowCount,0);});
test('temperature permissions are independent and updates never alter firing ranges',async t=>{const {pool,call}=await tileFixture(t);const id=(await call('/color-chart','POST',{name:'QA permissions'})).body.id;await pool.query("INSERT INTO firing_color_ranges VALUES($1,900,1300)",[id]);await pool.query("INSERT INTO firing_color_ranges VALUES(999999,800,1400)");const before=(await pool.query('SELECT * FROM firing_color_ranges ORDER BY color_id')).rows;
for(const [i,permissions] of [[],['color_chart.read'],['color_chart.read','color_chart.manage'],['finishing.temperature'],['color_chart.read','finishing.temperature']].entries()){const role=(await pool.query('INSERT INTO roles(name,permissions) VALUES($1,$2) RETURNING id',['qa-ref-'+i,JSON.stringify(permissions)])).rows[0].id;await pool.query("INSERT INTO users(username,name,password_hash,role_id,active) SELECT $1,$1,password_hash,$2,1 FROM users WHERE username='tile-admin'",['ref-user-'+i,role]);const cookie=(await call('/login','POST',{username:'ref-user-'+i,password:'tile-test-password-only'})).cookie;assert.ok(cookie);assert.equal((await call(`/color-chart/${id}/reference-temperature`,'PUT',{temperature_c:1100.25},cookie)).status,i===4?200:403);if(i===4){assert.equal((await call(`/color-chart/${id}`,'PUT',{name:'forbidden'},cookie)).status,403);assert.equal((await call('/color-chart','GET',undefined,cookie)).status,200);}}
assert.deepEqual((await pool.query('SELECT * FROM firing_color_ranges ORDER BY color_id')).rows,before);
for(const value of ['NaN','Infinity','-Infinity','0','-1'])await assert.rejects(()=>pool.query('UPDATE color_reference_temperatures SET temperature_c=$1 WHERE color_id=$2',[value,id]));
await call(`/color-chart/${id}`,'PUT',{name:'renamed',temperature_c:1});assert.equal((await pool.query('SELECT temperature_c FROM color_reference_temperatures WHERE color_id=$1',[id])).rows[0].temperature_c,1100.25);
assert.ok((await pool.query("SELECT * FROM audit WHERE action='แก้อุณหภูมิอ้างอิงของสี'")).rowCount);
});
