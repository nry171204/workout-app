// データの形と計算だけを置く。画面(DOM)には触れないので、そのままテストできる。

export const KEY = 'workout-app';
export const STEPS = [0.5, 1, 1.25, 2, 2.5, 5, 10];
export const DEFAULT_STEP = 2.5;
export const BACKUP_DAYS = 30;
export const PARTS = ['胸', '背中', '脚', '肩', '腕', '腹', 'その他'];

// bw: 自重種目。重量は「追加した重さ」として扱い、空欄なら0とみなす。
const BUILTIN = [
  ['bench', 'ベンチプレス', '胸'], ['incline-db', 'インクラインダンベルプレス', '胸'],
  ['db-press', 'ダンベルプレス', '胸'], ['chest-press', 'チェストプレス', '胸'],
  ['fly', 'ペックフライ', '胸'], ['pushup', '腕立て伏せ', '胸', true],
  ['deadlift', 'デッドリフト', '背中'], ['lat-pull', 'ラットプルダウン', '背中'],
  ['bb-row', 'ベントオーバーロウ', '背中'], ['cable-row', 'シーテッドロウ', '背中'],
  ['pullup', '懸垂', '背中', true],
  ['squat', 'スクワット', '脚'], ['leg-press', 'レッグプレス', '脚'],
  ['leg-ext', 'レッグエクステンション', '脚'], ['leg-curl', 'レッグカール', '脚'],
  ['calf', 'カーフレイズ', '脚'],
  ['ohp', 'ショルダープレス', '肩'], ['side-raise', 'サイドレイズ', '肩'],
  ['rear-raise', 'リアレイズ', '肩'],
  ['curl', 'アームカール', '腕'], ['hammer', 'ハンマーカール', '腕'],
  ['pushdown', 'プレスダウン', '腕'], ['dips', 'ディップス', '腕', true],
  ['crunch', 'クランチ', '腹', true], ['leg-raise', 'レッグレイズ', '腹', true],
].map(([id, name, part, bw = false]) => ({ id, name, part, bw }));

const builtinIds = new Set(BUILTIN.map(e => e.id));

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export function initialState() {
  const t = (name, ...items) => ({
    id: uid(), name, items: items.map(([exerciseId, sets]) => ({ exerciseId, sets })),
  });
  return {
    version: 1,
    custom: [],
    templates: [
      t('胸の日', ['bench', 3], ['incline-db', 3], ['pushdown', 3]),
      t('背中の日', ['lat-pull', 3], ['cable-row', 3], ['curl', 3]),
      t('脚の日', ['squat', 3], ['leg-press', 3], ['leg-curl', 3]),
    ],
    workouts: [],
    active: null,
    steps: {}, // 種目ごとの重量の刻み。未設定ならDEFAULT_STEP
    lastExportAt: null,
  };
}

export const exercises = state => [...BUILTIN, ...state.custom];
export const findExercise = (state, id) => exercises(state).find(e => e.id === id);

/** 全角数字やカンマ小数も受け付ける。空欄はnull、数でなければNaN。 */
export function parseNum(text) {
  const s = String(text).normalize('NFKC').trim().replace(',', '.');
  if (s === '') return null;
  return /^\d+(\.\d*)?$|^\.\d+$/.test(s) ? Number(s) : NaN;
}

const validWeight = w => Number.isFinite(w) && w >= 0 && w <= 2000;
const validReps = r => Number.isInteger(r) && r >= 1 && r <= 9999;

/** その種目を含む直近の記録。編集中の記録自身と、それより後の記録は除く。 */
export function previous(state, exerciseId) {
  const before = state.active?.startedAt ?? '\uffff';
  const own = state.active?.editingId;
  let best = null;
  for (const w of state.workouts) {
    if (w.id === own || w.startedAt > before) continue;
    if (best && w.startedAt <= best.startedAt) continue;
    const entry = w.entries.find(e => e.exerciseId === exerciseId);
    if (entry) best = { startedAt: w.startedAt, sets: entry.sets };
  }
  return best;
}

/** 空欄のときに使う値。前回の同じセット、なければ今回の一つ前のセット。 */
export function suggestion(entry, i, prev) {
  if (prev?.sets[i]) return prev.sets[i];
  if (i === 0) return null;
  const before = entry.sets[i - 1];
  const s = suggestion(entry, i - 1, prev);
  const weight = parseNum(before.weight) ?? s?.weight;
  const reps = parseNum(before.reps) ?? s?.reps;
  return validWeight(weight) && validReps(reps) ? { weight, reps } : null;
}

/** 入力と候補から確定値を出す。足りなければ { error, field }。 */
export function resolveSet(set, suggested, bw) {
  const weight = parseNum(set.weight) ?? suggested?.weight ?? (bw ? 0 : null);
  const reps = parseNum(set.reps) ?? suggested?.reps ?? null;
  if (weight === null) return { error: '重量を入力してください', field: 'weight' };
  if (!validWeight(weight)) return { error: '重量は0〜2000の数字で入力してください', field: 'weight' };
  if (reps === null) return { error: '回数を入力してください', field: 'reps' };
  if (!validReps(reps)) return { error: '回数は1以上の整数で入力してください', field: 'reps' };
  return { weight, reps };
}

export const stepOf = (state, exerciseId) => state.steps[exerciseId] ?? DEFAULT_STEP;

/** 完了していないセットの重量をまとめて増減する。空欄なら候補の値を起点にする。 */
export function shiftWeights(entry, prev, delta) {
  // 空欄のセットは直前のセットを候補にするため、先に全セットの起点を求めてから書き換える
  const bases = entry.sets.map((set, i) => {
    const typed = parseNum(set.weight);
    return validWeight(typed) ? typed : suggestion(entry, i, prev)?.weight ?? lastTyped(entry, i) ?? 0;
  });
  entry.sets.forEach((set, i) => {
    if (set.done) return;
    const next = Math.round(Math.min(2000, Math.max(0, bases[i] + delta)) * 100) / 100;
    if (next !== bases[i]) set.weight = String(next);
  });
}

// 回数が未入力だと候補は出ないので、重量だけを手前のセットから探す
function lastTyped(entry, i) {
  for (let k = i - 1; k >= 0; k--) {
    const w = parseNum(entry.sets[k].weight);
    if (validWeight(w)) return w;
  }
  return null;
}

/** 書き出していない記録があり、前回の書き出し（なければ最初の記録）から30日たったか。 */
export function backupDue(state, now = new Date()) {
  const [newest] = state.workouts;
  const last = state.lastExportAt;
  if (!newest || (last && newest.startedAt <= last)) return false;
  return now - new Date(last ?? state.workouts.at(-1).startedAt) >= BACKUP_DAYS * 86400000;
}

const blankSets = n => Array.from({ length: n }, () => ({ weight: '', reps: '', done: false }));

export function addEntry(state, exerciseId, sets) {
  if (state.active.entries.some(e => e.exerciseId === exerciseId)) return false;
  const n = sets ?? previous(state, exerciseId)?.sets.length ?? 3;
  state.active.entries.push({ exerciseId, sets: blankSets(n) });
  return true;
}

export function startWorkout(state, template, now = new Date()) {
  state.active = {
    editingId: null, name: template?.name ?? '', startedAt: now.toISOString(), entries: [],
  };
  for (const item of template?.items ?? []) addEntry(state, item.exerciseId, item.sets);
}

export function editWorkout(state, id) {
  const w = state.workouts.find(x => x.id === id);
  state.active = {
    editingId: w.id, name: w.name, startedAt: w.startedAt,
    entries: w.entries.map(e => ({
      exerciseId: e.exerciseId,
      sets: e.sets.map(s => ({ weight: String(s.weight), reps: String(s.reps), done: true })),
    })),
  };
}

export const countSets = active => {
  const all = active.entries.flatMap(e => e.sets);
  return { done: all.filter(s => s.done).length, total: all.length };
};

/** ✓の付いたセットだけを履歴に残す。1つもなければ何もせずfalse。 */
export function finishWorkout(state) {
  const a = state.active;
  const entries = a.entries
    .map(e => ({
      exerciseId: e.exerciseId,
      sets: e.sets.filter(s => s.done)
        .map(s => ({ weight: parseNum(s.weight), reps: parseNum(s.reps) })),
    }))
    .filter(e => e.sets.length);
  if (!entries.length) return false;
  const workout = { id: a.editingId ?? uid(), name: a.name, startedAt: a.startedAt, entries };
  state.workouts = [...state.workouts.filter(w => w.id !== workout.id), workout]
    .sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1));
  state.active = null;
  return true;
}

export const isExerciseUsed = (state, id) =>
  state.workouts.some(w => w.entries.some(e => e.exerciseId === id)) ||
  state.templates.some(t => t.items.some(i => i.exerciseId === id)) ||
  !!state.active?.entries.some(e => e.exerciseId === id);

export const formatSet = ({ weight, reps }, bw) =>
  bw ? `${weight ? `+${weight}kg` : '自重'}×${reps}` : `${weight}kg×${reps}`;

/** 同じ重量が続くセットは回数だけを並べる。例: 60kg×10・8　65kg×5 */
export function formatSets(sets, bw) {
  const groups = [];
  sets.forEach((s, i) => {
    if (i && sets[i - 1].weight === s.weight) groups[groups.length - 1] += `・${s.reps}`;
    else groups.push(formatSet(s, bw));
  });
  return groups.join('　');
}

/** 次にやるセット。指定した種目に残りがあれば優先し、なければ上から順に探す。 */
export function nextSet(active, exerciseId) {
  const ordered = [...active.entries].sort((a, b) => (b.exerciseId === exerciseId) - (a.exerciseId === exerciseId));
  const entry = ordered.find(e => e.sets.some(s => !s.done));
  return entry ? { entry, index: entry.sets.findIndex(s => !s.done) } : null;
}

const localDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const daysAgo = (iso, now = new Date()) =>
  Math.round((localDay(now) - localDay(new Date(iso))) / 86400000);

/** 月曜始まりの今週7日分。 */
export function weekDays(state, now = new Date()) {
  const today = localDay(now);
  const trained = new Set(state.workouts.map(w => +localDay(new Date(w.startedAt))));
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (today.getDay() + 6) % 7 + i);
    return { date, done: trained.has(+date), today: +date === +today };
  });
}

export const lastDone = (state, name) => state.workouts.find(w => w.name === name)?.startedAt ?? null;

/** 行ったことのあるメニューが2つ以上あるとき、最も間が空いたもの。 */
export function longestAgo(state) {
  const tried = state.templates.filter(t => lastDone(state, t.name));
  if (tried.length < 2) return null;
  return tried.reduce((a, b) => (lastDone(state, b.name) < lastDone(state, a.name) ? b : a));
}

/** 保存データ・バックアップの検査。壊れていれば例外を投げ、中途半端には読み込まない。 */
export function validate(data) {
  const need = (ok, what) => { if (!ok) throw new Error(`データの形式が正しくありません（${what}）`); };
  const str = v => typeof v === 'string';
  const date = v => str(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
  const unique = a => new Set(a).size === a.length;

  need(data && typeof data === 'object' && data.version === 1, 'バージョン');
  need([data.custom, data.templates, data.workouts].every(Array.isArray), '全体');
  const custom = data.custom.map(e => {
    need(e && str(e.id) && !builtinIds.has(e.id) && str(e.name) && e.name && PARTS.includes(e.part), '追加した種目');
    return { id: e.id, name: e.name, part: e.part, bw: !!e.bw };
  });
  const known = new Set([...builtinIds, ...custom.map(e => e.id)]);
  need(known.size === builtinIds.size + custom.length, '種目の重複');

  const templates = data.templates.map(t => {
    need(t && str(t.id) && str(t.name) && Array.isArray(t.items), 'メニュー');
    need(unique(t.items.map(i => i?.exerciseId)), 'メニュー内の重複');
    return {
      id: t.id, name: t.name, items: t.items.map(i => {
        need(known.has(i.exerciseId) && Number.isInteger(i.sets) && i.sets >= 1 && i.sets <= 20, 'メニューの種目');
        return { exerciseId: i.exerciseId, sets: i.sets };
      }),
    };
  });
  const entriesOf = (owner, mapSet) => {
    need(Array.isArray(owner.entries) && unique(owner.entries.map(e => e?.exerciseId)), '記録の種目');
    return owner.entries.map(e => {
      need(known.has(e.exerciseId) && Array.isArray(e.sets), '記録の種目');
      return { exerciseId: e.exerciseId, sets: e.sets.map(mapSet) };
    });
  };
  const workouts = data.workouts.map(w => {
    need(w && str(w.id) && str(w.name) && date(w.startedAt), '記録');
    return {
      id: w.id, name: w.name, startedAt: w.startedAt, entries: entriesOf(w, s => {
        need(s && validWeight(s.weight) && validReps(s.reps), '重量・回数');
        return { weight: s.weight, reps: s.reps };
      }),
    };
  }).sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1));
  need(unique(workouts.map(w => w.id)) && unique(templates.map(t => t.id)), 'IDの重複');

  const a = data.active;
  const active = a ? (need(str(a.name) && date(a.startedAt), '入力中の記録'), {
    editingId: workouts.some(w => w.id === a.editingId) ? a.editingId : null,
    name: a.name, startedAt: a.startedAt,
    entries: entriesOf(a, s => {
      need(s && str(s.weight) && str(s.reps), '入力中のセット');
      const done = !!s.done && validWeight(parseNum(s.weight)) && validReps(parseNum(s.reps));
      return { weight: s.weight, reps: s.reps, done };
    }),
  }) : null;

  // 後から加えた項目。古いデータにはなく、欠けても記録には影響しないので、不正なら初期値に戻す
  const steps = Object.fromEntries(
    Object.entries(data.steps ?? {}).filter(([id, step]) => known.has(id) && STEPS.includes(step)));
  const lastExportAt = date(data.lastExportAt) ? data.lastExportAt : null;
  return { version: 1, custom, templates, workouts, active, steps, lastExportAt };
}
