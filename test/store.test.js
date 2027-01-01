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

test('sw.jsのVERSIONが配信ファイルと一致する（違えば npm run stamp）', () => {
  assert.equal(readSw().match(/const VERSION = '(.*?)'/)[1], expectedVersion());
});
