// データの形と計算だけを置く。画面(DOM)には触れないので、そのままテストできる。

export const KEY = 'workout-app';
export const STEPS = [0.5, 1, 1.25, 2, 2.5, 5, 10];
export const DEFAULT_STEP = 2.5;
export const BACKUP_DAYS = 30;
export const MAX_LEFT = 4; // 余力の選択肢は0〜3と「4以上」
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
  ['one-row', 'ワンハンドダンベルロウ', '背中'], ['db-shoulder', 'ダンベルショルダープレス', '肩'],
  ['rdl', 'ルーマニアンデッドリフト', '脚'], ['bulgarian', 'ブルガリアンスクワット', '脚'],
  ['goblet', 'ゴブレットスクワット', '脚'], ['db-hip', 'ダンベルヒップスラスト', '脚'],
  ['db-curl', 'ダンベルカール', '腕'], ['db-french', 'ダンベルフレンチプレス', '腕'],
  ['crunch', 'クランチ', '腹', true], ['leg-raise', 'レッグレイズ', '腹', true],
].map(([id, name, part, bw = false]) => ({ id, name, part, bw }));

const builtinIds = new Set(BUILTIN.map(e => e.id));

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

/* ---------- 4日メニュー ---------- */

// 1〜4週目(early)と5週目以降(late)で内容が変わる。earlyのセット数は週で決まる（planFor）。
// min/maxがnullなら「できる回数」。how: 回数の数え方、pair: 交互に行う種目。
const early = (min, max, more) => ({ min, max, ...more });
const late = (sets, min, max, more) => ({ sets, min, max, ...more });
const legs = { how: '片脚' };
const block = { note: '床から約22cmで開始' };
const PROGRAM = [
  [1, '月 上半身A', [
    ['bench', early(8, 10), late(4, 6, 10)],
    ['one-row', early(8, 12), null],
    ['bb-row', null, late(3, 8, 10)],
    ['db-shoulder', early(8, 12), late(3, 8, 12)],
    ['pullup', early(3, 5, { how: '下ろすだけ' }), late(3, null, null)],
  ]],
  [2, '火 下半身A', [
    ['squat', early(8, 10), late(3, 6, 10)],
    ['rdl', early(8, 10), late(3, 8, 12)],
    ['bulgarian', early(8, 10, legs), late(3, 8, 12, legs)],
    ['calf', null, late(3, 10, 15)],
  ]],
  [4, '木 上半身B', [
    ['incline-db', early(8, 12), late(4, 8, 12)],
    ['one-row', early(8, 12), late(3, 8, 12)],
    ['side-raise', early(12, 15), late(4, 12, 15)],
    ['db-curl', early(10, 12), late(3, 10, 12, { pair: 'db-french' })],
    ['db-french', null, late(3, 10, 12)],
  ]],
  [5, '金 下半身B', [
    ['deadlift', early(5, 5, block), late(3, 5, 8, block)],
    ['goblet', early(10, 12), late(3, 10, 12)],
    ['db-hip', early(10, 12), late(3, 10, 15)],
    ['calf', null, late(3, 10, 15)],
  ]],
];

/** 4日分のメニューを作る。同じ名前の種目を自分で追加していれば、記録が続くようそちらを使う。 */
function programTemplates(custom) {
  const own = id => custom.find(c => c.name === BUILTIN.find(b => b.id === id).name)?.id ?? id;
  return PROGRAM.map(([day, name, items]) => ({
    id: uid(), name, day,
    items: items.map(([id, a, b]) => ({
      exerciseId: own(id),
      early: a && { ...a },
      late: b && { ...b, ...(b.pair && { pair: own(b.pair) }) },
    })),
  }));
}

export const dayText = d =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');

/** 実在する日付のYYYY-MM-DDか。 */
export function isDay(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? '');
  return !!m && dayText(new Date(+m[1], m[2] - 1, +m[3])) === text;
}

// 初版に入っていた例。マシンやケーブルの種目を含むため、今は配らない
const OLD_SAMPLES = {
  胸の日: ['bench', 'incline-db', 'pushdown'],
  背中の日: ['lat-pull', 'cable-row', 'curl'],
  脚の日: ['squat', 'leg-press', 'leg-curl'],
};
/** 初版の例のまま、名前も中身も変えていないメニューか。 */
const isOldSample = t => {
  const ids = Object.hasOwn(OLD_SAMPLES, t.name) ? OLD_SAMPLES[t.name] : [];
  return t.items.length > 0 && t.items.length === ids.length &&
    t.items.every((i, n) => i.exerciseId === ids[n] && i.sets === 3 && !i.max);
};

/** 開始日から数えた週（1から）。開始日が未設定か未来なら1週目とする。 */
export function weekOf(state, at = new Date()) {
  if (!state.program.start) return 1;
  const [y, m, d] = state.program.start.split('-').map(Number);
  return Math.max(1, Math.floor(Math.round((localDay(at) - new Date(y, m - 1, d)) / 86400000) / 7) + 1);
}

/** その週に行う内容。行わない種目ならnull。 */
export function planFor(item, week) {
  const phased = item.early !== undefined || item.late !== undefined;
  const goal = !phased ? item : week <= 4 ? item.early : item.late;
  if (!goal) return null;
  const sets = goal.sets ?? (week <= 2 ? 2 : 3);
  if (!phased && !goal.max) return { exerciseId: item.exerciseId, sets, target: null };
  const { exerciseId, ...rest } = goal;
  return { exerciseId: item.exerciseId, sets, target: { ...rest, sets, week } };
}

export const goalText = ({ min, max, how = '' }) =>
  max === null ? 'できる回数' : `${how}${min === max ? max : `${min}〜${max}`}回`;

/* ---------- 次回の重さ ---------- */

export const effortText = week => (week <= 2 ? 'あと3〜4回' : week <= 4 ? 'あと2〜3回' : 'あと2回前後');
// 余力がこの回数以上なら「まだ余力がある」とみなす（目安の下限）
const neededLeft = week => (week <= 2 ? 3 : 2);

/** 余力を聞く種目か。自重種目（懸垂など）と、回数の上限がない種目は対象外。 */
export const isGraded = (state, entry) =>
  !findExercise(state, entry.exerciseId).bw && !!entry.target?.max;

/**
 * 前回の記録から次の重さを決める。判断できる情報がなければnull。
 * まず同じ重さで回数を増やし、全セットが上限に届いて余力もあれば、刻み1つ分上げる。
 */
export function advise(entry, step) {
  const t = entry?.target;
  if (!t?.max || !entry.sets.length) return null;
  const first = entry.sets[0].weight;
  const weight = entry.sets.every(s => s.weight === first) ? first : null; // セットごとに違えばnull
  const keep = reason => ({ kind: 'keep', weight, reason });
  if (entry.sets.length < t.sets || entry.sets.some(s => s.reps < t.max)) return keep('reps');
  if (entry.left === undefined || entry.left === null) return keep('unknown');
  if (entry.left < neededLeft(t.week)) return keep('hard');
  return { kind: 'up', step, weight: weight === null ? null : Math.round((weight + step) * 100) / 100 };
}

/** 余力をまだ聞いていない、全セット完了した種目。過去の記録の編集中は聞かない。 */
export const pendingLeft = state => (state.active.editingId ? undefined : state.active.entries.find(e =>
  e.sets.every(s => s.done) && isGraded(state, e) && e.left === null && !e.skipped));

export function initialState() {
  return {
    version: 1,
    custom: [],
    templates: programTemplates([]),
    workouts: [],
    active: null,
    steps: {}, // 種目ごとの重量の刻み。未設定ならDEFAULT_STEP
    lastExportAt: null,
    changedAt: null, // 記録を最後に保存・修正した日時
    keepAwake: false, // 記録中に画面を消さない
    // start: 4日メニューの開始日（YYYY-MM-DD）。program自体がなければ、メニューを未追加の旧データ
    // samplesRemoved: 初版の例を外し終えたか
    program: { start: null, samplesRemoved: true },
  };
}

// 同じ名前の種目を自分で追加済みなら、一覧にはそちらだけを出す
export const exercises = state =>
  [...BUILTIN.filter(b => !state.custom.some(c => c.name === b.name)), ...state.custom];
export const findExercise = (state, id) =>
  state.custom.find(e => e.id === id) ?? BUILTIN.find(e => e.id === id);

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
    if (entry) best = { startedAt: w.startedAt, ...entry };
  }
  return best;
}

/**
 * 空欄のときに使う値。前回の同じセット、なければ今回の一つ前のセット。
 * 一つ前のセットの回数が決まっていなければ、repsはnull。
 */
export function suggestion(entry, i, prev) {
  if (prev?.sets[i]) return prev.sets[i];
  if (i === 0) return null;
  const before = entry.sets[i - 1];
  const s = suggestion(entry, i - 1, prev);
  const weight = parseNum(before.weight) ?? s?.weight;
  const reps = parseNum(before.reps) ?? repsHint(before, s);
  return validWeight(weight) ? { weight, reps: validReps(reps) ? reps : null } : null;
}

/** 空欄の回数を補う値。重さを変えたときは前回と同じ回数とは限らないので、補わない。 */
export function repsHint(set, suggested) {
  const weight = parseNum(set.weight) ?? suggested?.weight;
  return suggested && weight === suggested.weight ? suggested.reps : null;
}

/** 入力と候補から確定値を出す。足りなければ { error, field }。 */
export function resolveSet(set, suggested, bw) {
  const weight = parseNum(set.weight) ?? suggested?.weight ?? (bw ? 0 : null);
  const reps = parseNum(set.reps) ?? repsHint(set, suggested);
  if (weight === null) return { error: '重量を入力してください', field: 'weight' };
  if (!validWeight(weight)) return { error: '重量は0〜2000の数字で入力してください', field: 'weight' };
  if (reps === null) {
    const changed = suggested && weight !== suggested.weight;
    return { error: changed ? '重さを変えたので、回数を入力してください' : '回数を入力してください', field: 'reps', weight };
  }
  if (!validReps(reps)) return { error: '回数は1以上の整数で入力してください', field: 'reps', weight };
  return { weight, reps };
}

/**
 * 入力欄の変更を反映する。空欄のまま完了して自動で補った回数(auto)は、
 * 重さを変えたら取り消す。完了後に値が足りなくなったときも、完了を取り消す。
 */
export function typeInto(set, field, text) {
  const before = parseNum(set.weight);
  set[field] = text;
  if (field === 'reps') set.auto = false;
  else if (set.auto && parseNum(text) !== before) Object.assign(set, { reps: '', auto: false, done: false });
  if (set.done && resolveSet(set, null, false).error) set.done = false;
}

/** 回数を1タップで選ぶための5つの候補。目標の上限まで、目標がなければ前回の2回上まで。 */
export function repChoices(target, before) {
  const top = target?.max ?? (before ? before.reps + 2 : null);
  if (!top) return null;
  const last = Math.max(5, top);
  return [4, 3, 2, 1, 0].map(n => last - n);
}

export const stepOf = (state, exerciseId) => state.steps[exerciseId] ?? DEFAULT_STEP;

/** 完了していないセットの重量をまとめて増減する。空欄なら候補の値を起点にする。 */
export function shiftWeights(entry, prev, delta) {
  // 空欄のセットは直前のセットを候補にするため、先に全セットの起点を求めてから書き換える
  const bases = entry.sets.map((set, i) => {
    const typed = parseNum(set.weight);
    return validWeight(typed) ? typed : suggestion(entry, i, prev)?.weight ?? 0;
  });
  entry.sets.forEach((set, i) => {
    if (set.done) return;
    const next = Math.round(Math.min(2000, Math.max(0, bases[i] + delta)) * 100) / 100;
    if (next === bases[i]) return;
    set.weight = String(next);
    if (set.auto) Object.assign(set, { reps: '', auto: false });
  });
}

/** 書き出していない記録があり、前回の書き出し（なければ最初の記録）から30日たったか。 */
export function backupDue(state, now = new Date()) {
  const [newest] = state.workouts;
  const last = state.lastExportAt;
  // 過去の記録の修正も未書き出しとして数える。changedAtのない旧データは、最新の記録の開始日時で判断する
  if (!newest || (last && (state.changedAt ?? newest.startedAt) <= last)) return false;
  return now - new Date(last ?? state.workouts.at(-1).startedAt) >= BACKUP_DAYS * 86400000;
}

const blankSets = n => Array.from({ length: n }, () => ({ weight: '', reps: '', done: false, auto: false }));

export function addEntry(state, exerciseId, sets, target = null) {
  if (state.active.entries.some(e => e.exerciseId === exerciseId)) return false;
  const n = sets ?? previous(state, exerciseId)?.sets.length ?? 3;
  state.active.entries.push({ exerciseId, sets: blankSets(n), target, left: null, skipped: false });
  return true;
}

export function startWorkout(state, template, now = new Date()) {
  state.active = {
    editingId: null, templateId: template?.id ?? null, name: template?.name ?? '', startedAt: now.toISOString(), entries: [],
  };
  const week = weekOf(state, now);
  for (const item of template?.items ?? []) {
    const plan = planFor(item, week);
    if (plan) addEntry(state, plan.exerciseId, plan.sets, plan.target);
  }
}

export function editWorkout(state, id) {
  const w = state.workouts.find(x => x.id === id);
  state.active = {
    editingId: w.id, templateId: w.templateId ?? null, name: w.name, startedAt: w.startedAt,
    entries: w.entries.map(e => ({
      exerciseId: e.exerciseId,
      sets: e.sets.map(s => ({ weight: String(s.weight), reps: String(s.reps), done: true, auto: false })),
      target: e.target ?? null, left: e.left ?? null, skipped: false,
    })),
  };
}

export const countSets = active => {
  const all = active.entries.flatMap(e => e.sets);
  return { done: all.filter(s => s.done).length, total: all.length };
};

/** ✓の付いたセットだけを履歴に残す。1つもなければ何もせずfalse。 */
export function finishWorkout(state, now = new Date()) {
  const a = state.active;
  const entries = a.entries
    .map(e => ({
      exerciseId: e.exerciseId,
      sets: e.sets.filter(s => s.done)
        .map(s => ({ weight: parseNum(s.weight), reps: parseNum(s.reps) })),
      ...(e.target && { target: e.target }),
      ...(e.left !== null && e.left !== undefined && { left: e.left }),
    }))
    .filter(e => e.sets.length);
  if (!entries.length) return false;
  const workout = { id: a.editingId ?? uid(), ...(a.templateId && { templateId: a.templateId }), name: a.name, startedAt: a.startedAt, entries };
  state.workouts = [...state.workouts.filter(w => w.id !== workout.id), workout]
    .sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1));
  state.changedAt = now.toISOString();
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

/** セットを終えたあとに開く種目。交互に行う組なら相手へ、残りがあれば同じ種目、なければ次へ。 */
export function entryAfter(active, entry) {
  const done = e => e.sets.filter(s => s.done).length;
  const open = e => done(e) < e.sets.length;
  const leader = active.entries.find(e => e.target?.pair === entry.exerciseId);
  const partner = leader ?? active.entries.find(e => e.exerciseId === entry.target?.pair);
  if (partner && open(partner) && (leader ? done(partner) <= done(entry) : done(partner) < done(entry))) return partner;
  return open(entry) ? entry : nextSet(active, null)?.entry ?? entry;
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

/** そのメニューを最後に行った日時。メニュー名を変えても続くようIDでも探す。 */
export const lastDone = (state, t) =>
  state.workouts.find(w => w.templateId === t.id || w.name === t.name)?.startedAt ?? null;

/** 行ったことのあるメニューが2つ以上あるとき、最も間が空いたもの。 */
export function longestAgo(state) {
  const tried = state.templates.filter(t => lastDone(state, t));
  if (tried.length < 2) return null;
  return tried.reduce((a, b) => (lastDone(state, b) < lastDone(state, a) ? b : a));
}

/**
 * 4日メニューから、今日やるもの(today)、今週まだのもの(missed)、次に来るもの(next)を選ぶ。
 * 開始日より前の日は数えない。開始日が未設定なら、やり残しは判断しない。
 */
export function guide(state, now = new Date()) {
  const plan = state.templates.filter(t => t.day !== undefined);
  const started = d => !state.program.start || dayText(d) >= state.program.start;
  const after = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
  const sinceMonday = (now.getDay() + 6) % 7;
  const doneSince = (t, n) => { const last = lastDone(state, t); return !!last && daysAgo(last, now) <= n; };
  const on = (n, t) => t.day === after(n).getDay() && started(after(n));

  const today = plan.find(t => on(0, t) && !doneSince(t, 0)) ?? null;
  const missed = !state.program.start ? [] : plan.filter(t => !doneSince(t, sinceMonday) &&
    Array.from({ length: sinceMonday }, (_, i) => -1 - i).some(n => on(n, t)));
  let next = null;
  for (let days = 1; days <= 400 && !next && plan.length; days++) {
    const template = plan.find(t => on(days, t));
    if (template) next = { template, days };
  }
  return { today, missed, next };
}

/** 4日メニューのうち、消してしまった日。 */
export const missingDays = state =>
  programTemplates(state.custom).filter(p => !state.templates.some(t => t.day === p.day));

/** メニュー編集欄の目標回数を数値にする。両方空欄なら目標なし。不正ならundefined。 */
export function parseGoal(min, max) {
  const [a, b] = [min, max].map(v => parseNum(v ?? ''));
  if (a === null && b === null) return { min: null, max: null };
  return validReps(a) && validReps(b) && a <= b ? { min: a, max: b } : undefined;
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

  const validGoal = g => !!g && typeof g === 'object' &&
    ((g.min === null && g.max === null) || (validReps(g.min) && validReps(g.max) && g.min <= g.max));
  const validSets = n => Number.isInteger(n) && n >= 1 && n <= 20;
  const copyGoal = g => ({
    ...(g.sets !== undefined && { sets: g.sets }), min: g.min, max: g.max,
    ...(str(g.how) && { how: g.how }), ...(str(g.note) && { note: g.note }), ...(known.has(g.pair) && { pair: g.pair }),
  });
  // 記録に付く目標と余力は判定の補助なので、不正なら捨てて重量・回数を優先する
  const copyTemplateId = o => (str(o.templateId) ? { templateId: o.templateId } : {});
  const copyTarget = t => (validGoal(t) && validSets(t.sets) && Number.isInteger(t.week) && t.week >= 1
    ? { ...copyGoal(t), week: t.week } : null);
  const copyLeft = n => (Number.isInteger(n) && n >= 0 && n <= MAX_LEFT ? n : null);

  const templates = data.templates.map(t => {
    need(t && str(t.id) && str(t.name) && Array.isArray(t.items), 'メニュー');
    need(unique(t.items.map(i => i?.exerciseId)), 'メニュー内の重複');
    return {
      id: t.id, name: t.name,
      ...(Number.isInteger(t.day) && t.day >= 0 && t.day <= 6 && { day: t.day }),
      items: t.items.map(i => {
        need(known.has(i.exerciseId), 'メニューの種目');
        if (i.early || i.late) {
          need((!i.early || validGoal(i.early)) && (!i.late || (validGoal(i.late) && validSets(i.late.sets))), 'メニューの目標');
          return { exerciseId: i.exerciseId, early: i.early ? copyGoal({ ...i.early, sets: undefined }) : null, late: i.late ? copyGoal(i.late) : null };
        }
        need(validSets(i.sets), 'メニューの種目');
        return { exerciseId: i.exerciseId, sets: i.sets, ...(i.max && validGoal(i) && { min: i.min, max: i.max }) };
      }),
    };
  });
  const entriesOf = (owner, mapSet, extra) => {
    need(Array.isArray(owner.entries) && unique(owner.entries.map(e => e?.exerciseId)), '記録の種目');
    return owner.entries.map(e => {
      need(known.has(e.exerciseId) && Array.isArray(e.sets), '記録の種目');
      return { exerciseId: e.exerciseId, sets: e.sets.map(mapSet), ...extra(copyTarget(e.target), copyLeft(e.left), e) };
    });
  };
  const workouts = data.workouts.map(w => {
    need(w && str(w.id) && str(w.name) && date(w.startedAt), '記録');
    return {
      id: w.id, ...copyTemplateId(w), name: w.name, startedAt: w.startedAt, entries: entriesOf(w, s => {
        need(s && validWeight(s.weight) && validReps(s.reps), '重量・回数');
        return { weight: s.weight, reps: s.reps };
      }, (target, left) => ({ ...(target && { target }), ...(left !== null && { left }) })),
    };
  }).sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1));
  need(unique(workouts.map(w => w.id)) && unique(templates.map(t => t.id)), 'IDの重複');

  const a = data.active;
  const active = a ? (need(str(a.name) && date(a.startedAt), '入力中の記録'), {
    editingId: workouts.some(w => w.id === a.editingId) ? a.editingId : null,
    templateId: str(a.templateId) ? a.templateId : null, name: a.name, startedAt: a.startedAt,
    entries: entriesOf(a, s => {
      need(s && str(s.weight) && str(s.reps), '入力中のセット');
      const done = !!s.done && validWeight(parseNum(s.weight)) && validReps(parseNum(s.reps));
      return { weight: s.weight, reps: s.reps, done, auto: !!s.auto };
    }, (target, left, e) => ({ target, left, skipped: !!e.skipped })),
  }) : null;

  // 後から加えた項目。古いデータにはなく、欠けても記録には影響しないので、不正なら初期値に戻す
  const steps = Object.fromEntries(
    Object.entries(data.steps ?? {}).filter(([id, step]) => known.has(id) && STEPS.includes(step)));
  const lastExportAt = date(data.lastExportAt) ? data.lastExportAt : null;
  const changedAt = date(data.changedAt) ? data.changedAt : null;
  // 4日メニューを入れる前のデータには、一度だけ先頭に足す。消したあとに戻ってこないよう、有無はprogramで判断する
  if (!data.program) templates.unshift(...programTemplates(custom));
  const start = data.program?.start;
  const program = { start: isDay(start) ? start : null, samplesRemoved: true };
  // 例を外すのも一度だけ。あとから同じ内容で作ったメニューは残す
  const kept = data.program?.samplesRemoved ? templates : templates.filter(t => !isOldSample(t));
  return { version: 1, custom, templates: kept, workouts, active, steps, lastExportAt, changedAt, program, keepAwake: !!data.keepAwake };
}
