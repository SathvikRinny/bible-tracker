// Run with: node --test tests
const test = require('node:test');
const assert = require('node:assert/strict');
const { merge, same } = require('../js/sync.js');

const S = { dailyTarget: 50, startDate: '2026-11-10', targetEnd: '2026-11-29', hardEnd: '2026-12-05' };
const copy = (read, stamps = {}, settings = S, settingsAt = 0) => ({ version: 1, seed: 4, read, stamps, settings, settingsAt });

test('first sync of two old copies (no stamps) keeps every tick from both', () => {
  const tablet = copy({ 'Gen.1': 'pre', 'Ps.21': '2026-11-10', 'Ps.22': '2026-11-10' });
  const phone = copy({ 'Gen.1': 'pre', 'Josh.1': '2026-11-11' });
  const m = merge(tablet, phone);
  assert.deepEqual(Object.keys(m.read).sort(), ['Gen.1', 'Josh.1', 'Ps.21', 'Ps.22']);
  assert.equal(m.read['Ps.21'], '2026-11-10');
  assert.deepEqual(merge(phone, tablet).read, m.read);   // order does not matter
});

test('the newer change wins: untick on the phone removes the tick on the tablet', () => {
  const tablet = copy({ 'Ps.21': '2026-11-10' }, { 'Ps.21': 1000 });
  const phone = copy({}, { 'Ps.21': 2000 });              // unticked later
  assert.equal(merge(tablet, phone).read['Ps.21'], undefined);
  assert.equal(merge(phone, tablet).read['Ps.21'], undefined);
});

test('the newer change wins: a later tick beats an older untick', () => {
  const tablet = copy({}, { 'Ps.21': 1000 });
  const phone = copy({ 'Ps.21': '2026-11-12' }, { 'Ps.21': 3000 });
  assert.equal(merge(tablet, phone).read['Ps.21'], '2026-11-12');
});

test('a stamped untick beats an old unstamped tick', () => {
  const tablet = copy({ 'Ps.21': '2026-11-10' });         // saved before sync existed
  const phone = copy({}, { 'Ps.21': 5000 });
  assert.equal(merge(tablet, phone).read['Ps.21'], undefined);
});

test('same chapter read on both devices on different days keeps the earlier day', () => {
  const m = merge(copy({ 'Ps.21': '2026-11-12' }), copy({ 'Ps.21': '2026-11-10' }));
  assert.equal(m.read['Ps.21'], '2026-11-10');
});

test('newer settings win, and merging is stable', () => {
  const a = copy({ 'Gen.1': 'pre' }, {}, { ...S, dailyTarget: 60 }, 500);
  const b = copy({ 'Gen.1': 'pre' }, {}, S, 100);
  const m = merge(a, b);
  assert.equal(m.settings.dailyTarget, 60);
  assert.ok(same(merge(m, b), m));
  assert.ok(same(merge(m, m), m));
});

test('joining an existing plan marks the device as set up', () => {
  const fresh = { ...copy({}), setup: false };
  const existing = { ...copy({ 'Gen.1': 'pre' }), setup: true };
  assert.equal(merge(fresh, existing).setup, true);
});

test('notes merge by day, newest edit wins, and deletions sync', () => {
  const a = { ...copy({}), notes: { '2026-12-17': { text: 'old', at: 1 }, '2026-12-18': { text: 'phone', at: 5 } } };
  const b = { ...copy({}), notes: { '2026-12-17': { text: 'new', at: 2 }, '2026-12-18': { text: '', at: 9 } } };
  const m = merge(a, b);
  assert.equal(m.notes['2026-12-17'].text, 'new');
  assert.equal(m.notes['2026-12-18'].text, '');
  assert.equal(same(m, merge(b, a)), true);
  assert.equal(same(a, b), false);
});

test('every verse of the day has a reference and text', () => {
  const V = require('../js/verses.js');
  assert.ok(V.list.length >= 50);
  V.list.forEach(([ref, text]) => { assert.ok(ref && text.length > 10, ref); });
  assert.deepEqual(V.forDate('2026-12-18'), V.forDate('2026-12-18'));
  assert.notDeepEqual(V.forDate('2026-12-18'), V.forDate('2026-12-19'));
});
