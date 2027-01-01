import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../store.js';
import { expectedVersion, readSw } from '../scripts/stamp.mjs';

const workout = (id, startedAt, exerciseId, ...sets) => ({
  id, name: '', startedAt, entries: [{ exerciseId, sets: sets.map(([weight, reps]) => ({ weight, reps })) }],
});
const plain = (name, ...ids) => ({ id: name, name, items: ids.map(exerciseId => ({ exerciseId, sets: 3 })) });
const samples = () => [plain('胸の日', 'bench', 'incline-db', 'pushdown'),
  plain('背中の日', 'lat-pull', 'cable-row', 'curl'), plain('脚の日', 'squat', 'leg-press', 'leg-curl')];
const withSamples = () => ({ ...S.initialState(), templates: samples() });
const withHistory = () => ({
  ...withSamples(),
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
  assert.deepEqual(S.suggestion(entry, 1, prev), { weight: 65, reps: null });
  entry.sets[0].reps = '7';
  assert.deepEqual(S.suggestion(entry, 1, prev), { weight: 65, reps: 7 });
  assert.equal(S.suggestion(entry, 0, null), null);
});

test('セット確定: 自重種目だけ重量の省略を許す', () => {
  const set = { weight: '', reps: '10' };
  assert.equal(S.resolveSet(set, null, false).field, 'weight');
  assert.deepEqual(S.resolveSet(set, null, true), { weight: 0, reps: 10 });
  assert.equal(S.resolveSet({ weight: '60', reps: '8.5' }, null, false).field, 'reps');
});

test('テンプレートから始め、完了したセットだけ保存する', () => {
  const s = withSamples();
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

test('履歴の表記: 同じ重量は回数だけ並べる', () => {
  const sets = [[60, 10], [60, 8], [65, 5], [60, 8]].map(([weight, reps]) => ({ weight, reps }));
  assert.equal(S.formatSets(sets, false), '60kg×10・8　65kg×5　60kg×8');
  assert.equal(S.formatSets([{ weight: 0, reps: 8 }, { weight: 5, reps: 6 }], true), '自重×8　+5kg×6');
});

test('次のセット: 開いている種目を優先し、終わっていれば上から探す', () => {
  const s = withSamples();
  S.startWorkout(s, s.templates[0]);
  const at = id => { const n = S.nextSet(s.active, id); return n && [n.entry.exerciseId, n.index]; };
  assert.deepEqual(at('pushdown'), ['pushdown', 0]);
  s.active.entries[2].sets.forEach(x => { x.done = true; });
  s.active.entries[0].sets[0].done = true;
  assert.deepEqual(at('pushdown'), ['bench', 1]);
  s.active.entries.forEach(e => e.sets.forEach(x => { x.done = true; }));
  assert.equal(at(null), null);
});

test('今週は月曜始まり。日曜は前の週に含める', () => {
  const s = S.initialState();
  s.workouts = [workout('a', new Date(2027, 0, 4, 9).toISOString(), 'bench', [60, 10])];
  const sunday = S.weekDays(s, new Date(2027, 0, 10, 23));
  assert.deepEqual(sunday.map(d => d.date.getDate()), [4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(sunday.map(d => d.done), [true, false, false, false, false, false, false]);
  assert.equal(sunday[6].today, true);
  assert.ok(S.weekDays(s, new Date(2027, 0, 11, 0)).every(d => !d.done));
});

test('経過日数は時刻でなく日付で数える', () => {
  assert.equal(S.daysAgo(new Date(2027, 0, 4, 23, 50).toISOString(), new Date(2027, 0, 5, 0, 10)), 1);
});

test('間が空いたメニューは、行ったことのあるものから選ぶ', () => {
  const s = withSamples();
  const done = (id, day, name) => ({ ...workout(id, `2027-01-0${day}T10:00:00.000Z`, 'bench', [60, 10]), name });
  s.workouts = [done('b', 5, '胸の日')];
  assert.equal(S.longestAgo(s), null);
  s.workouts.push(done('a', 2, '脚の日'));
  assert.equal(S.longestAgo(s).name, '脚の日');
});

/* ---------- 1. 回数の誤記録 ---------- */

test('重さを変えたら、空欄の回数を前回の値で確定しない', () => {
  const before = { weight: 20, reps: 10 };
  const r = S.resolveSet({ weight: '22.5', reps: '' }, before, false);
  assert.equal(r.field, 'reps');
  assert.match(r.error, /重さを変えた/);
  assert.equal(S.resolveSet({ weight: '17.5', reps: '' }, before, false).field, 'reps');
  assert.deepEqual(S.resolveSet({ weight: '22.5', reps: '8' }, before, false), { weight: 22.5, reps: 8 });
});

test('同じ重さなら、これまでどおり空欄で確定できる', () => {
  const before = { weight: 20, reps: 10 };
  for (const weight of ['', '20', '20.0', '２０']) {
    assert.deepEqual(S.resolveSet({ weight, reps: '' }, before, false), { weight: 20, reps: 10 }, weight);
  }
  assert.deepEqual(S.resolveSet({ weight: '', reps: '' }, { weight: 0, reps: 8 }, true), { weight: 0, reps: 8 });
  assert.equal(S.resolveSet({ weight: '5', reps: '' }, { weight: 0, reps: 8 }, true).field, 'reps');
});

test('±で重さを変えた全セットで、回数の入力が必要になる', () => {
  const prev = { sets: [{ weight: 20, reps: 10 }, { weight: 20, reps: 9 }] };
  const entry = { sets: [1, 2, 3].map(() => ({ weight: '', reps: '', done: false })) };
  S.shiftWeights(entry, prev, 2.5);
  const result = i => S.resolveSet(entry.sets[i], S.suggestion(entry, i, prev), false);
  assert.deepEqual([0, 1, 2].map(i => result(i).field), ['reps', 'reps', 'reps']);
  Object.assign(entry.sets[1], { reps: '7', done: true });
  // 前回にない3セット目は、今回の直前のセットと同じ重さなので補える
  assert.deepEqual(result(2), { weight: 22.5, reps: 7 });
});

/* ---------- 2. 4日メニュー ---------- */

const text = (s, i, week) => s.templates[i].items.map(x => S.planFor(x, week)).filter(Boolean)
  .map(p => `${S.findExercise(s, p.exerciseId).name} ${p.sets}×${S.goalText(p.target)}`);

test('4日メニュー: 1〜4週目', () => {
  const s = S.initialState();
  assert.deepEqual(s.templates.map(t => [t.day, t.name]), [[1, '月 上半身A'], [2, '火 下半身A'], [4, '木 上半身B'], [5, '金 下半身B']]);
  assert.deepEqual(text(s, 0, 1), ['ベンチプレス 2×8〜10回', 'ワンハンドダンベルロウ 2×8〜12回', 'ダンベルショルダープレス 2×8〜12回', '懸垂 2×下ろすだけ3〜5回']);
  assert.deepEqual(text(s, 1, 2), ['スクワット 2×8〜10回', 'ルーマニアンデッドリフト 2×8〜10回', 'ブルガリアンスクワット 2×片脚8〜10回']);
  assert.deepEqual(text(s, 2, 3), ['インクラインダンベルプレス 3×8〜12回', 'ワンハンドダンベルロウ 3×8〜12回', 'サイドレイズ 3×12〜15回', 'ダンベルカール 3×10〜12回']);
  assert.deepEqual(text(s, 3, 4), ['デッドリフト 3×5回', 'ゴブレットスクワット 3×10〜12回', 'ダンベルヒップスラスト 3×10〜12回']);
});

test('4日メニュー: 5週目から', () => {
  const s = S.initialState();
  assert.deepEqual(text(s, 0, 5), ['ベンチプレス 4×6〜10回', 'ベントオーバーロウ 3×8〜10回', 'ダンベルショルダープレス 3×8〜12回', '懸垂 3×できる回数']);
  assert.deepEqual(text(s, 1, 5), ['スクワット 3×6〜10回', 'ルーマニアンデッドリフト 3×8〜12回', 'ブルガリアンスクワット 3×片脚8〜12回', 'カーフレイズ 3×10〜15回']);
  assert.deepEqual(text(s, 2, 9), ['インクラインダンベルプレス 4×8〜12回', 'ワンハンドダンベルロウ 3×8〜12回', 'サイドレイズ 4×12〜15回', 'ダンベルカール 3×10〜12回', 'ダンベルフレンチプレス 3×10〜12回']);
  assert.deepEqual(text(s, 3, 5), ['デッドリフト 3×5〜8回', 'ゴブレットスクワット 3×10〜12回', 'ダンベルヒップスラスト 3×10〜15回', 'カーフレイズ 3×10〜15回']);
  assert.equal(S.planFor(s.templates[3].items[0], 5).target.note, '床から約22cmで開始');
});

/** n週続けたことにする（開始日は2027-01-04の月曜）。 */
const trainedWeeks = (s, ...weeks) => {
  S.setStart(s, '2027-01-04', new Date(2027, 0, 4));
  s.workouts = weeks.map(n => workout(`t${n}`, new Date(2027, 0, 4 + (n - 1) * 7, 9).toISOString(), 'calf', [20, 10])).reverse();
  return s;
};

test('週: 毎週続ければ7日ごとに進む。未設定と開始前は1週目', () => {
  const s = S.initialState();
  assert.equal(S.weekOf(s, new Date(2030, 0, 1)), 1);
  trainedWeeks(s, 1, 2, 3, 4);
  const on = (m, d, h = 12) => S.weekOf(s, new Date(2027, m - 1, d, h));
  assert.deepEqual([on(1, 1), on(1, 4, 0), on(1, 10, 23), on(1, 11, 0), on(1, 31, 23), on(2, 1, 0)], [1, 1, 1, 2, 4, 5]);
});

test('週: 休んだ週の分は進まない', () => {
  const week = (...weeks) => S.weekOf(trainedWeeks(S.initialState(), ...weeks), new Date(2027, 1, 1)); // 暦では5週目
  assert.equal(week(), 1, '一度も行っていない');
  assert.equal(week(1), 2);
  assert.equal(week(1, 3), 3);
  assert.equal(week(1, 2, 3, 4), 5);
});

test('週: 開始日を過去にすると、設定した日までの週は数える', () => {
  const s = S.initialState();
  S.setStart(s, '2027-01-04', new Date(2027, 0, 20)); // 3週目に設定
  assert.equal(S.weekOf(s, new Date(2027, 0, 20)), 3);
  assert.equal(S.weekOf(s, new Date(2027, 1, 24)), 3, 'その後休めば進まない');
  s.workouts = [workout('a', new Date(2027, 0, 21).toISOString(), 'calf', [20, 10])];
  assert.equal(S.weekOf(s, new Date(2027, 1, 24)), 4);
});

test('週: 設定日のない旧データは、書き出した日までを数える', () => {
  const s = S.initialState();
  s.program = { start: '2027-01-04', samplesRemoved: true };
  s.lastExportAt = new Date(2027, 0, 12, 9).toISOString();
  const back = S.validate(s);
  assert.equal(back.program.since, '2027-01-12');
  assert.equal(S.weekOf(back, new Date(2027, 2, 1)), 2);
  assert.deepEqual(S.validate(JSON.parse(JSON.stringify(back))).program, back.program);
});

test('開始すると、その週の目標が記録に付く', () => {
  const s = S.initialState();
  trainedWeeks(s, 1, 2, 3, 4);
  S.startWorkout(s, s.templates[0], new Date(2027, 1, 1, 10));
  assert.deepEqual(s.active.entries.map(e => [e.exerciseId, e.sets.length]), [['bench', 4], ['bb-row', 3], ['db-shoulder', 3], ['pullup', 3]]);
  assert.deepEqual(s.active.entries[0].target, { sets: 4, min: 6, max: 10, week: 5 });
});

const DAYS = ['月 上半身A', '火 下半身A', '木 上半身B', '金 下半身B'];
const names = s => s.templates.map(t => t.name);

test('旧データには4日分を先頭に足し、記録と自分で作った・直したメニューは残す', () => {
  const { program, ...old } = withHistory();
  old.custom = [{ id: 'mine', name: 'ワンハンドダンベルロウ', part: '背中', bw: false }];
  old.templates[0].items[0].sets = 5;
  old.templates.push(plain('自作', 'lat-pull'));
  const s = S.validate(old);
  assert.deepEqual(names(s), [...DAYS, '胸の日', '自作']);
  assert.deepEqual(s.templates.slice(4), [old.templates[0], old.templates[3]]);
  assert.equal(s.workouts.length, 3);
  // 同じ名前で自分で追加した種目があれば、そちらを使い、一覧でも重複させない
  assert.equal(s.templates[0].items[1].exerciseId, 'mine');
  assert.equal(S.exercises(s).filter(e => e.name === 'ワンハンドダンベルロウ').length, 1);
  // 消したあとに読み直しても戻らない
  s.templates = s.templates.slice(4);
  assert.equal(S.validate(JSON.parse(JSON.stringify(s))).templates.length, 2);
});

test('初版の例は、4日メニュー追加済みの端末からも外れる。記録は残る', () => {
  const s = withHistory();
  s.templates = [...S.initialState().templates, ...samples()];
  s.program = { start: '2027-01-04' };
  s.workouts.push({ ...workout('m', '2026-12-26T10:00:00.000Z', 'lat-pull', [50, 10]), name: '背中の日' });
  const next = S.validate(s);
  assert.deepEqual(names(next), DAYS);
  assert.equal(next.program.start, '2027-01-04');
  assert.equal(next.workouts.length, 4);
  assert.deepEqual(S.previous(next, 'lat-pull').sets, [{ weight: 50, reps: 10 }]);
});

test('初版の例でも、どこか直してあれば残す', () => {
  const edits = [
    t => { t.name = '胸'; }, t => { t.items[1].sets = 4; }, t => { t.items.reverse(); },
    t => { t.items.pop(); }, t => { t.items.push({ exerciseId: 'fly', sets: 3 }); },
    t => { Object.assign(t.items[0], { min: 8, max: 10 }); },
  ];
  for (const edit of edits) {
    const s = { ...withSamples(), program: { start: null } };
    edit(s.templates[0]);
    const kept = S.validate(s).templates;
    assert.deepEqual(kept, [s.templates[0]], edit.toString());
  }
});

test('外すのは一度だけ。あとから同じ内容で作ったメニューは残る', () => {
  const s = S.validate({ ...withSamples(), program: { start: null } });
  assert.equal(s.templates.length, 0);
  s.templates = samples();
  assert.equal(S.validate(JSON.parse(JSON.stringify(s))).templates.length, 3);
});

test('配るメニューは、マシンとケーブルを使わない', () => {
  const machines = ['chest-press', 'fly', 'lat-pull', 'cable-row', 'leg-press', 'leg-ext', 'leg-curl', 'pushdown'];
  const used = S.initialState().templates.flatMap(t => t.items.map(i => i.exerciseId));
  assert.deepEqual(used.filter(id => machines.includes(id)), []);
});

const doneOn = (...days) => days.map(([name, m, d], i) => ({
  ...workout(`w${i}`, new Date(2027, m - 1, d, 9).toISOString(), 'bench', [60, 10]), name,
})).reverse();
const guideOn = (s, m, d) => {
  const { today, missed, next } = S.guide(s, new Date(2027, m - 1, d, 12));
  return [today?.name ?? null, missed.map(t => t.name), next.template.name, next.days];
};

test('案内: 今日のメニュー、今週まだの分、次の予定', () => {
  const s = S.initialState();
  s.program.start = '2027-01-04'; // 月曜
  const [mon, tue, thu, fri] = DAYS;
  assert.deepEqual(guideOn(s, 1, 4), [mon, [], tue, 1]);
  assert.deepEqual(guideOn(s, 1, 5), [tue, [mon], thu, 2], '月曜を休んだ');
  s.workouts = doneOn([mon, 1, 5], [tue, 1, 6]); // 1日ずらして行った
  assert.deepEqual(guideOn(s, 1, 6), [null, [], thu, 1]);
  s.workouts = doneOn([mon, 1, 4], [tue, 1, 5], [thu, 1, 7], [fri, 1, 8]);
  assert.deepEqual(guideOn(s, 1, 8), [null, [], mon, 3], '今日の分は終えた');
  assert.deepEqual(guideOn(s, 1, 10), [null, [], mon, 1]);
  assert.deepEqual(guideOn(s, 1, 11), [mon, [], tue, 1], '翌週はまた出る');
});

test('案内: 開始日より前は数えない。未設定ならやり残しを出さない', () => {
  const s = S.initialState();
  assert.deepEqual(guideOn(s, 1, 7), [DAYS[2], [], DAYS[3], 1]);
  s.program.start = '2027-01-07'; // 木曜から
  assert.deepEqual(guideOn(s, 1, 5), [null, [], DAYS[2], 2]);
  assert.deepEqual(guideOn(s, 1, 8), [DAYS[3], [DAYS[2]], DAYS[0], 3]);
  s.templates = [];
  assert.deepEqual(S.guide(s), { today: null, missed: [], next: null });
});

test('メニュー名を変えても、前回の日付が続く', () => {
  const s = S.initialState();
  S.startWorkout(s, s.templates[0], new Date(2027, 0, 4, 9));
  Object.assign(s.active.entries[0].sets[0], { weight: '20', reps: '10', done: true });
  S.finishWorkout(s);
  s.templates[0].name = '胸と背中';
  const back = S.validate(JSON.parse(JSON.stringify(s)));
  assert.equal(S.lastDone(back, back.templates[0]), s.workouts[0].startedAt);
});

test('消した日だけを入れ直せる', () => {
  const s = S.initialState();
  assert.deepEqual(S.missingDays(s), []);
  s.templates.splice(1, 2);
  assert.deepEqual(S.missingDays(s).map(t => t.name), ['火 下半身A', '木 上半身B']);
});

test('空欄で完了したあと重さを変えたら、補った回数と完了を取り消す', () => {
  const auto = () => ({ weight: '20', reps: '10', done: true, auto: true });
  const a = auto();
  S.typeInto(a, 'weight', '22.5');
  assert.deepEqual(a, { weight: '22.5', reps: '', done: false, auto: false });
  const same = auto();
  S.typeInto(same, 'weight', '20.0');
  assert.equal(same.done, true);
  // 自分で入れた回数は、重さを直しても残す
  const typed = auto();
  S.typeInto(typed, 'reps', '9');
  S.typeInto(typed, 'weight', '22.5');
  assert.deepEqual(typed, { weight: '22.5', reps: '9', done: true, auto: false });
  // 完了を外してから±で変えた場合
  const entry = { sets: [{ ...auto(), done: false }] };
  S.shiftWeights(entry, null, 2.5);
  assert.deepEqual(entry.sets[0], { weight: '22.5', reps: '', done: false, auto: false });
});

test('回数の候補: 目標の上限まで。目標がなければ基準の2回上まで', () => {
  assert.deepEqual(S.repChoices({ max: 10 }, null), [6, 7, 8, 9, 10]);
  assert.deepEqual(S.repChoices({ max: 10 }, 9), [6, 7, 8, 9, 10]);
  assert.deepEqual(S.repChoices({ max: 15 }, null), [11, 12, 13, 14, 15]);
  assert.deepEqual(S.repChoices({ max: 5 }, null), [1, 2, 3, 4, 5]);
  assert.deepEqual(S.repChoices({ max: null }, 6), [4, 5, 6, 7, 8]);
  assert.deepEqual(S.repChoices(null, 1), [1, 2, 3, 4, 5]);
  assert.equal(S.repChoices(null, null), null);
});

test('回数の候補には、目標から外れていても基準の回数を必ず含める', () => {
  assert.deepEqual(S.repChoices({ max: 10 }, 12), [8, 9, 10, 11, 12]);
  assert.deepEqual(S.repChoices({ max: 15 }, 9), [8, 9, 10, 11, 12]);
  for (const max of [5, 8, 10, 12, 15, null]) for (let n = 1; n <= 30; n++) {
    const list = S.repChoices({ max }, n);
    assert.ok(list.includes(n) && list[0] >= 1 && list.length === 5, `${max} ${n} ${list}`);
  }
});

test('交互の種目は1セットずつ入れ替わる', () => {
  const s = S.initialState();
  trainedWeeks(s, 1, 2, 3, 4);
  S.startWorkout(s, s.templates[2], new Date(2027, 1, 4, 10));
  const order = [];
  let entry = s.active.entries[3];
  for (let i = 0; i < 6; i++) {
    order.push(entry.exerciseId);
    entry.sets.find(x => !x.done).done = true;
    entry = S.entryAfter(s.active, entry);
  }
  assert.deepEqual(order, ['db-curl', 'db-french', 'db-curl', 'db-french', 'db-curl', 'db-french']);
  assert.equal(entry.exerciseId, 'incline-db');
});

test('目標回数の入力: 両方空欄は可、片方だけ・逆転は不可', () => {
  assert.deepEqual(S.parseGoal('', null), { min: null, max: null });
  assert.deepEqual(S.parseGoal('８', 12), { min: 8, max: 12 });
  for (const [a, b] of [['8', ''], ['', '8'], ['10', '8'], ['0', '5'], ['x', '5']]) assert.equal(S.parseGoal(a, b), undefined);
});

/* ---------- 3. 次回の重さ ---------- */

const record = (week, left, ...reps) => ({
  sets: reps.map(n => ({ weight: 20, reps: n })), target: { sets: 2, min: 8, max: 10, week }, ...(left !== null && { left }),
});

test('全セットが上限に届き余力もあれば、刻み1つ分上げる', () => {
  assert.deepEqual(S.advise(record(1, 3, 10, 10), 2.5), { kind: 'up', from: 20, delta: 2.5, weight: 22.5 });
  assert.equal(S.advise(record(1, 4, 11, 10), 1.25).weight, 21.25);
});

test('上限に届かないセットがあれば据え置き', () => {
  assert.deepEqual(S.advise(record(1, 4, 10, 9), 2.5), { kind: 'keep', from: 20, weight: 20, delta: 0, reason: 'reps' });
  assert.equal(S.advise(record(1, 4, 10), 2.5).reason, 'reps', '予定より少ないセット数');
});

test('必要な余力は週で変わる: 1〜2週目は3、3週目からは2', () => {
  const kinds = [1, 2, 3, 4, 5, 9].map(week => [0, 1, 2, 3, 4].map(left => S.advise(record(week, left, 10, 10), 2.5).kind));
  const from = n => [0, 1, 2, 3, 4].map(left => (left >= n ? 'up' : 'keep'));
  assert.deepEqual(kinds, [from(3), from(3), from(2), from(2), from(2), from(2)]);
});

test('余力が未入力なら据え置き。目標のない記録は判定しない', () => {
  assert.equal(S.advise(record(1, null, 10, 10), 2.5).reason, 'unknown');
  assert.equal(S.advise({ sets: [{ weight: 20, reps: 10 }] }, 2.5), null);
  assert.equal(S.advise(null, 2.5), null);
  assert.equal(S.advise({ sets: [{ weight: 0, reps: 9 }], target: { sets: 1, min: null, max: null, week: 5 } }, 2.5), null);
});

test('セットごとに重さが違うときは、上げ幅だけを出す', () => {
  const r = record(5, 2, 10, 10);
  r.sets[1].weight = 17.5;
  assert.deepEqual(S.advise(r, 2.5), { kind: 'up', from: null, delta: 2.5, weight: null });
});

test('懸垂には余力を聞かない', () => {
  const s = S.initialState();
  S.startWorkout(s, s.templates[0]);
  assert.deepEqual(s.active.entries.map(e => S.isGraded(s, e)), [true, true, true, false]);
  s.active.entries[3].sets.forEach(x => { x.done = true; });
  assert.equal(S.pendingLeft(s), undefined);
  s.active.entries[0].sets.forEach(x => { x.done = true; });
  assert.equal(S.pendingLeft(s).exerciseId, 'bench');
});

test('目標と余力は保存・読み込み・履歴の編集で失われず、次回の判定に使われる', () => {
  let s = S.initialState();
  S.startWorkout(s, s.templates[0], new Date(2027, 0, 4, 10));
  s.active.entries[0].sets.forEach(x => Object.assign(x, { weight: '20', reps: '10', done: true }));
  s.active.entries[0].left = 3;
  s = S.validate(JSON.parse(JSON.stringify(s)));
  S.finishWorkout(s);
  S.editWorkout(s, s.workouts[0].id);
  S.finishWorkout(s);
  s = S.validate(JSON.parse(JSON.stringify(s)));
  assert.equal(S.advise(S.previous(s, 'bench'), 2.5).weight, 22.5);
});

test('目標や余力だけが壊れていても、重量と回数は読める', () => {
  const s = withHistory();
  Object.assign(s.workouts[0].entries[0], { target: { min: 5 }, left: 99 });
  const back = S.validate(s).workouts.find(w => w.id === 'b').entries[0];
  assert.deepEqual(back, { exerciseId: 'bench', sets: [{ weight: 60, reps: 10 }, { weight: 60, reps: 8 }] });
  assert.equal(S.validate({ ...s, program: { start: '2027-02-30' } }).program.start, null);
});

/* ---------- 4. 案と候補の一致・刻み・下げる・準備セット ---------- */

const sets = (...list) => list.map(([weight, reps, warm]) => ({ weight, reps, ...(warm && { warm: true }) }));
/** 前回の記録がある状態で、同じ種目を始める。 */
function again(exerciseId, last, { left = 3, min = 8, max = 12, now = 2, ...more } = {}) {
  const s = Object.assign(S.initialState(), more);
  const target = { sets: 2, min, max, week: 1 };
  s.workouts = [{ id: 'p', name: '', startedAt: '2027-01-04T01:00:00.000Z', entries: [{ exerciseId, sets: last, target, left }] }];
  S.startWorkout(s, null, new Date('2027-01-11T01:00:00.000Z'));
  S.addEntry(s, exerciseId, now, target);
  const entry = s.active.entries[0];
  const resolve = i => S.resolveSet(entry.sets[i], S.suggestion(entry, i, S.basis(s, entry).plan), false);
  return { s, entry, resolve };
}

test('上げる案の重さが最初から候補に入り、前回の重さでは記録されない', () => {
  const { s, entry, resolve } = again('one-row', sets([18, 12], [18, 12]), { dbStep: 2 });
  assert.equal(S.basis(s, entry).advice.weight, 20);
  assert.deepEqual([0, 1].map(i => [resolve(i).weight, resolve(i).field]), [[20, 'reps'], [20, 'reps']]);
  entry.sets[0].reps = '9';
  assert.deepEqual(resolve(0), { weight: 20, reps: 9 });
  // 前回の重さを自分で入れたときは、これまでどおり回数を補う
  entry.sets[1].weight = '18';
  assert.deepEqual(resolve(1), { weight: 18, reps: 12 });
});

test('案に従わず、前回の重さに戻せる。済んだセットは変えない', () => {
  const { s, entry, resolve } = again('bench', sets([40, 12], [40, 12]));
  Object.assign(entry.sets[0], { weight: '42.5', reps: '8', done: true });
  entry.sets[1].weight = '42.5';
  S.setFollow(entry, false);
  assert.deepEqual(resolve(1), { weight: 40, reps: 12 });
  assert.equal(entry.sets[0].weight, '42.5');
  S.setFollow(entry, true);
  assert.equal(resolve(1).weight, 42.5);
  assert.equal(S.validate(JSON.parse(JSON.stringify(s))).active.entries[0].follow, true);
});

test('前回よりセットが増えた分は、今回の直前のセットで補う', () => {
  const { entry, resolve } = again('bench', sets([40, 12], [40, 12]), { now: 3 });
  Object.assign(entry.sets[1], { weight: '42.5', reps: '8', done: true });
  assert.deepEqual(resolve(2), { weight: 42.5, reps: 8 });
});

test('ダンベルの刻みは共通の設定を使い、種目ごとの設定を優先する', () => {
  const s = S.initialState();
  for (const id of ['one-row', 'side-raise', 'goblet', 'bulgarian', 'db-curl']) assert.equal(S.stepOf(s, id), null, id);
  for (const id of ['bench', 'squat', 'deadlift', 'calf']) assert.equal(S.stepOf(s, id), 2.5, id);
  s.dbStep = 2;
  s.steps['side-raise'] = 1;
  assert.deepEqual([S.stepOf(s, 'one-row'), S.stepOf(s, 'side-raise'), S.stepOf(s, 'bench')], [2, 1, 2.5]);
  assert.equal(S.validate(JSON.parse(JSON.stringify(s))).dbStep, 2);
  assert.equal(S.validate({ ...s, dbStep: 3 }).dbStep, null);
});

test('ダンベルの刻みが未設定なら、次の重さを推測しない', () => {
  const { s, entry, resolve } = again('one-row', sets([18, 12], [18, 12]));
  assert.deepEqual(S.basis(s, entry).advice, { kind: 'up', from: 18, delta: null, weight: null });
  assert.equal(resolve(0).field, 'weight');
  Object.assign(entry.sets[0], { weight: '20', reps: '9', done: true });
  // 2セット目は今回の重さを引き継ぐが、回数は決めつけない
  assert.deepEqual([resolve(1).weight, resolve(1).field], [20, 'reps']);
});

test('半分を超えるセットが下限に届かなければ、届きそうな重さまで下げる', () => {
  const at = (list, left = 0, step = 2.5) => S.advise({ sets: sets(...list), target: { sets: 2, min: 8, max: 10, week: 1 }, left }, step);
  assert.deepEqual(at([[40, 3], [40, 2]]), { kind: 'down', from: 40, delta: -10, weight: 30 });
  assert.equal(at([[40, 7], [40, 7]], 1).weight, 35);
  assert.equal(at([[40, 9], [40, 7]]).kind, 'keep', '半分だけなら据え置き');
  assert.equal(at([[40, 8], [40, 8]]).kind, 'keep');
  assert.equal(at([[40, 3]]).kind, 'down', '途中でやめても判断する');
  assert.equal(at([[40, 3], [35, 3]]).weight, null, '重さが違えば下げ幅だけ');
  assert.ok(at([[40, 3], [35, 3]]).delta < 0);
  assert.deepEqual(at([[18, 3], [18, 3]], 0, null), { kind: 'down', from: 18, delta: null, weight: null });
});

test('下げても0kg以下にはしない', () => {
  const at = (weight, step) => S.advise({ sets: sets([weight, 1], [weight, 1]), target: { sets: 2, min: 12, max: 15, week: 1 } }, step);
  assert.equal(at(4, 1).weight, 2);
  assert.equal(at(3, 2).weight, 1);
  assert.deepEqual(at(2, 2), { kind: 'keep', from: 2, weight: 2, delta: 0, reason: 'floor' });
});

test('下げる案も最初から候補に入る', () => {
  const { resolve } = again('bench', sets([40, 3], [40, 2]), { left: 0 });
  assert.deepEqual([resolve(0).weight, resolve(0).field], [30, 'reps']);
});

test('準備セットは判定に影響しない', () => {
  const entry = { sets: sets([20, 5, true], [40, 10], [40, 10]), target: { sets: 2, min: 8, max: 10, week: 1 }, left: 3 };
  assert.deepEqual(S.advise(entry, 2.5), { kind: 'up', from: 40, delta: 2.5, weight: 42.5 });
  assert.equal(S.advise({ ...entry, sets: entry.sets.slice(0, 1) }, 2.5), null);
});

test('準備セットは本番の前に入り、候補は準備どうし・本番どうしで対応する', () => {
  const { entry, resolve } = again('bench', sets([20, 5, true], [40, 9], [40, 8]));
  S.addWarm(entry);
  S.addWarm(entry);
  assert.deepEqual(entry.sets.map(s => s.warm), [true, true, false, false]);
  assert.deepEqual(resolve(0), { weight: 20, reps: 5 });
  assert.equal(resolve(1).field, 'weight', '前回にない準備セットは補わない');
  assert.deepEqual([resolve(2), resolve(3)], [{ weight: 40, reps: 9 }, { weight: 40, reps: 8 }]);
  S.shiftWeights(entry, null, 2.5);
  assert.equal(entry.sets[0].weight, '', '±は準備セットを動かさない');
  entry.sets[0].done = true;
  S.dropSkippedWarm(entry);
  assert.deepEqual(entry.sets.map(s => s.warm), [true, false, false]);
});

test('準備セットは保存・編集・読み込みで失われず、次回の本番のセット数に含めない', () => {
  let { s, entry } = again('bench', sets([40, 9], [40, 8]));
  S.addWarm(entry);
  entry.sets.forEach((x, i) => Object.assign(x, { weight: i ? '40' : '20', reps: i ? '9' : '5', done: true }));
  S.finishWorkout(s);
  S.editWorkout(s, s.workouts[0].id);
  S.finishWorkout(s);
  s = S.validate(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(s.workouts[0].entries[0].sets, sets([20, 5, true], [40, 9], [40, 9]));
  assert.equal(S.formatSets(s.workouts[0].entries[0].sets, false), '準備20kg×5　40kg×9・9');
  S.startWorkout(s, null, new Date('2027-01-18T01:00:00.000Z'));
  S.addEntry(s, 'bench');
  assert.equal(s.active.entries[0].sets.length, 2);
});

test('更新前に始めた記録は、途中で候補の重さが変わらない', () => {
  const { s, entry } = again('bench', sets([40, 12], [40, 12]));
  Object.assign(entry.sets[0], { weight: '40', reps: '12', done: true });
  const old = JSON.parse(JSON.stringify(s));
  delete old.active.entries[0].follow;
  assert.equal(S.validate(old).active.entries[0].follow, false);
  old.active.entries[0].sets[0].done = false;
  assert.equal(S.validate(old).active.entries[0].follow, true);
});

/* ---------- 5. 初回の目安・経過時間 ---------- */

function firstTime(s, exerciseId, week = 1) {
  S.startWorkout(s, null);
  S.addEntry(s, exerciseId, 2, { sets: 2, min: 8, max: 10, week });
  const entry = s.active.entries[0];
  return { entry, basis: () => S.basis(s, entry), resolve: i => S.resolveSet(entry.sets[i], S.suggestion(entry, i, S.basis(s, entry).plan), false) };
}

test('初回の目安: 決めてある値だけを数字で出し、ほかは文にする', () => {
  const weight = id => firstTime(S.initialState(), id).basis().guide.weight;
  assert.deepEqual(['bench', 'squat', 'rdl', 'incline-db', 'bulgarian'].map(weight), [20, 20, 20, 18, 0]);
  const numberless = ['one-row', 'db-shoulder', 'side-raise', 'db-curl', 'db-french', 'goblet', 'db-hip', 'deadlift', 'bb-row', 'calf'];
  for (const id of numberless) {
    const { basis, resolve } = firstTime(S.initialState(), id);
    assert.equal(basis().guide.weight, null, id);
    assert.ok(basis().guide.text && !/kg/.test(basis().guide.text), id);
    assert.equal(resolve(0).field, 'weight', id);
  }
});

test('初回の目安は候補に入るが回数は補わず、直した重さを次のセットが引き継ぐ', () => {
  const { entry, resolve } = firstTime(S.initialState(), 'bench');
  assert.deepEqual([resolve(0).weight, resolve(0).field], [20, 'reps']);
  entry.sets[0].weight = '15';
  assert.equal(resolve(0).error, '回数を入力してください');
  Object.assign(entry.sets[0], { reps: '9', done: true });
  assert.deepEqual(resolve(1), { weight: 15, reps: 9 });
});

test('初回の目安は、記録がある種目・懸垂・過去の記録の編集では出さない', () => {
  const s = withHistory();
  assert.equal(firstTime(s, 'bench').basis().guide, undefined);
  assert.equal(firstTime(S.initialState(), 'pullup').basis().guide, null);
  const t = withHistory();
  S.editWorkout(t, 'c');
  assert.equal(S.basis(t, t.active.entries[0]).guide ?? null, null);
  // 同じ名前で自分で追加した種目にも出す
  const own = S.initialState();
  own.custom = [{ id: 'mine', name: 'インクラインダンベルプレス', part: '胸', bw: false }];
  assert.equal(firstTime(own, 'mine').basis().guide.weight, 18);
});

test('重りなし: 表記、上げる案、これ以上下げない', () => {
  assert.equal(S.formatSet({ weight: 0, reps: 10 }, false), '重りなし×10');
  const at = (reps, left, step) => S.advise({ sets: sets([0, reps], [0, reps]), target: { sets: 2, min: 8, max: 10, week: 1 }, left }, step);
  assert.equal(at(10, 3, 2).weight, 2);
  for (const step of [2, null]) assert.equal(at(3, 0, step).reason, 'floor');
});

test('経過時間: 編集中と、終え忘れとみられる3時間以上は出さない', () => {
  const start = new Date(2027, 0, 4, 23, 30);
  const after = (min, editingId = null) => S.elapsedMinutes({ startedAt: start.toISOString(), editingId }, new Date(+start + min * 60000));
  assert.deepEqual([after(0), after(32.9), after(61), after(179)], [0, 32, 61, 179], '日付をまたいでも数える');
  assert.deepEqual([after(180), after(1440), after(-5), after(10, 'w1')], [null, null, null, null]);
});

test('sw.jsのVERSIONが配信ファイルと一致する（違えば npm run stamp）', () => {
  assert.equal(readSw().match(/const VERSION = '(.*?)'/)[1], expectedVersion());
});
