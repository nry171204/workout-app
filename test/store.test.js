import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../store.js';
import { expectedVersion, readSw } from '../scripts/stamp.mjs';

const workout = (id, startedAt, exerciseId, ...sets) => ({
  id, name: '', startedAt, entries: [{ exerciseId, sets: sets.map(([weight, reps]) => ({ weight, reps })) }],
});
const withHistory = () => ({
  ...S.initialState(),
  workouts: [
    workout('b', '2026-12-20T10:00:00.000Z', 'bench', [60, 10], [60, 8]),
    workout('a', '2026-12-10T10:00:00.000Z', 'bench', [55, 10]),
    workout('c', '2026-12-25T10:00:00.000Z', 'squat', [80, 5]),
  ],
});

test('数値の読み取り: 全角・カンマ・空欄・不正', () => {
  assert.equal(S.parseNum('６２．５'), 62.5);
  assert.equal(S.parseNum('62,5'), 62.5);
  assert.equal(S.parseNum(' '), null);
  for (const bad of ['-5', '1e3', 'abc', '1.2.3']) assert.ok(Number.isNaN(S.parseNum(bad)), bad);
});

test('前回記録は、その種目を含む直近の記録', () => {
  const s = withHistory();
  assert.equal(S.previous(s, 'bench').startedAt, '2026-12-20T10:00:00.000Z');
  assert.equal(S.previous(s, 'curl'), null);
});

test('過去の記録を編集中は、自分自身と後の記録を前回に使わない', () => {
  const s = withHistory();
  S.editWorkout(s, 'b');
  assert.equal(S.previous(s, 'bench').startedAt, '2026-12-10T10:00:00.000Z');
});

test('空欄は前回の同じセット、なければ今回の直前のセットで補う', () => {
  const prev = { sets: [{ weight: 60, reps: 10 }] };
  const entry = { sets: [{ weight: '65', reps: '' }, { weight: '', reps: '' }] };
  assert.deepEqual(S.suggestion(entry, 0, prev), { weight: 60, reps: 10 });
  assert.deepEqual(S.suggestion(entry, 1, prev), { weight: 65, reps: 10 });
  assert.equal(S.suggestion(entry, 0, null), null);
});

test('セット確定: 自重種目だけ重量の省略を許す', () => {
  const set = { weight: '', reps: '10' };
  assert.equal(S.resolveSet(set, null, false).field, 'weight');
  assert.deepEqual(S.resolveSet(set, null, true), { weight: 0, reps: 10 });
  assert.equal(S.resolveSet({ weight: '60', reps: '8.5' }, null, false).field, 'reps');
});

test('テンプレートから始め、完了したセットだけ保存する', () => {
  const s = S.initialState();
  S.startWorkout(s, s.templates[0]);
  assert.equal(S.countSets(s.active).total, 9);
  assert.equal(S.finishWorkout(s), false);
  assert.ok(s.active);
  Object.assign(s.active.entries[0].sets[0], { weight: '60', reps: '10', done: true });
  s.active.entries[1].sets[0].weight = '20';
  assert.equal(S.finishWorkout(s), true);
  assert.deepEqual(s.workouts[0].entries, [{ exerciseId: 'bench', sets: [{ weight: 60, reps: 10 }] }]);
});

test('履歴の編集は件数を増やさず上書きする', () => {
  const s = withHistory();
  S.editWorkout(s, 'b');
  s.active.entries[0].sets[0].weight = '62.5';
  S.finishWorkout(s);
  assert.equal(s.workouts.length, 3);
  assert.equal(s.workouts.find(w => w.id === 'b').entries[0].sets[0].weight, 62.5);
  assert.deepEqual(s.workouts.map(w => w.id), ['c', 'b', 'a']);
});

test('同じ種目は二重に追加できない', () => {
  const s = S.initialState();
  S.startWorkout(s, null);
  assert.equal(S.addEntry(s, 'bench'), true);
  assert.equal(S.addEntry(s, 'bench'), false);
});

test('書き出したデータは同じ内容で読み込める', () => {
  const s = withHistory();
  S.startWorkout(s, s.templates[0]);
  const back = S.validate(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(S.validate(back), back);
  assert.equal(back.workouts.length, 3);
  assert.deepEqual(back.active, s.active);
});

test('壊れたデータは読み込まない', () => {
  const broken = [
    null, {}, { version: 2 },
    { ...withHistory(), workouts: [workout('x', 'yesterday', 'bench', [1, 1])] },
    { ...withHistory(), workouts: [workout('x', '2026-12-20T10:00:00.000Z', 'unknown', [1, 1])] },
    { ...withHistory(), workouts: [workout('x', '2026-12-20T10:00:00.000Z', 'bench', ['60', 1])] },
    { ...withHistory(), templates: [{ id: 't', name: 'x', items: [null] }] },
  ];
  for (const b of broken) assert.throws(() => S.validate(b));
});

test('±: 未完了のセットだけを、それぞれの値から一度ずつ動かす', () => {
  const prev = { sets: [{ weight: 60, reps: 10 }, { weight: 65, reps: 8 }] };
  const blank = () => ({ weight: '', reps: '', done: false });
  const entry = { sets: [{ weight: '60', reps: '10', done: true }, blank(), blank()] };
  S.shiftWeights(entry, prev, 2.5);
  assert.deepEqual(entry.sets.map(s => s.weight), ['60', '67.5', '67.5']);
  S.shiftWeights(entry, prev, -1.25);
  assert.deepEqual(entry.sets.map(s => s.weight), ['60', '66.25', '66.25']);
});

test('±: 前回がなければ入力済みの重量から、0より下には下げない', () => {
  const entry = { sets: ['20', '', ''].map(weight => ({ weight, reps: '', done: false })) };
  S.shiftWeights(entry, null, 2.5);
  assert.deepEqual(entry.sets.map(s => s.weight), ['22.5', '22.5', '22.5']);
  const empty = { sets: [{ weight: '', reps: '', done: false }] };
  S.shiftWeights(empty, null, -2.5);
  assert.equal(empty.sets[0].weight, '');
});

test('書き出しのお知らせは、未書き出しの記録があり30日たったときだけ', () => {
  const s = S.validate(withHistory()); // 新しい順に並べ直す。最初が12/10、最新が12/25
  const at = d => new Date(`${d}T10:00:00.000Z`);
  assert.equal(S.backupDue(S.initialState(), at('2027-06-01')), false);
  assert.equal(S.backupDue(s, at('2027-01-08')), false);
  assert.equal(S.backupDue(s, at('2027-01-09')), true);
  s.lastExportAt = '2026-12-22T10:00:00.000Z';
  assert.equal(S.backupDue(s, at('2027-01-20')), false);
  assert.equal(S.backupDue(s, at('2027-01-21')), true);
  s.lastExportAt = '2026-12-26T10:00:00.000Z';
  assert.equal(S.backupDue(s, at('2027-06-01')), false);
});

test('初版のデータも読める。刻みの不正な値は既定に戻す', () => {
  const { steps, lastExportAt, ...old } = withHistory();
  const s = S.validate(old);
  assert.equal(s.workouts.length, 3);
  assert.equal(S.stepOf(s, 'bench'), 2.5);
  assert.equal(S.backupDue(s, new Date('2026-12-26T00:00:00Z')), false);
  const t = S.validate({ ...old, steps: { bench: 1, squat: -3, unknown: 1 }, lastExportAt: 'x' });
  assert.deepEqual(t.steps, { bench: 1 });
  assert.equal(t.lastExportAt, null);
});

test('sw.jsのVERSIONが配信ファイルと一致する（違えば npm run stamp）', () => {
  assert.equal(readSw().match(/const VERSION = '(.*?)'/)[1], expectedVersion());
});
