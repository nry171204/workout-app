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

export function setStart(state, day, now = new Date()) {
  // 設定した時点までの週は、アプリに記録がなくても行っていたものとして数える
  Object.assign(state.program, { start: day, since: dayText(now) });
}

/**
 * 何週目か（1から）。開始日から7日ごとに区切り、トレーニングした週だけを数える。
 * 休んだ週の分は進まない。開始日が未設定か未来なら1週目とする。
 */
export function weekOf(state, at = new Date()) {
  const { start, since } = state.program;
  if (!start) return 1;
  const toDate = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
  const block = d => Math.floor(Math.round((localDay(d) - toDate(start)) / 86400000) / 7);
  const credited = since ? block(toDate(since)) : 0;
  const trained = new Set(state.workouts.map(w => block(new Date(w.startedAt))));
  let week = 1;
  for (let b = 0; b < block(at); b++) if (b < credited || trained.has(b)) week++;
  return week;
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

const round2 = n => Math.round(n * 100) / 100;
export const mainSets = entry => entry.sets.filter(s => !s.warm);

/**
 * 前回の記録から次の重さを決める。判断できる情報がなければnull。準備セットは見ない。
 * - keep: まず同じ重さで回数を増やす
 * - up: 全セットが回数の上限に届き、余力もあれば、刻み1つ分上げる
 * - down: 半分を超えるセットが下限に届かなければ、届きそうな重さまで下げる
 * deltaは増減、weightは次の重さ、fromは前回の重さ。刻みが未設定ならdeltaとweightはnull。
 * セットごとに重さが違えば、weightとfromはnull。
 */
export function advise(entry, step) {
  const t = entry?.target;
  const sets = entry ? mainSets(entry) : [];
  if (!t?.max || !sets.length) return null;
  const from = sets.every(s => s.weight === sets[0].weight) ? sets[0].weight : null;
  const keep = reason => ({ kind: 'keep', from, weight: from, delta: 0, reason });
  const move = (kind, delta) => ({ kind, from, delta, weight: from === null || delta === null ? null : round2(from + delta) });

  if (sets.filter(s => s.reps < t.min).length * 2 > sets.length) {
    if (sets.some(s => !s.weight)) return keep('floor'); // 重りなしより軽くはできない
    if (!step) return move('down', null);
    const steps = stepsDown(sets, entry.left ?? 0, t, step);
    return steps ? move('down', -round2(steps * step)) : keep('floor');
  }
  if (sets.length < t.sets || sets.some(s => s.reps < t.max)) return keep('reps');
  if (entry.left === undefined || entry.left === null) return keep('unknown');
  if (entry.left < neededLeft(t.week)) return keep('hard');
  return move('up', step);
}

/** 余力を残して下限の回数ができる重さまで、刻みいくつ分下げるか。Epleyの推定式 1RM = 重さ×(1+回数/30) を使う。 */
function stepsDown(sets, left, target, step) {
  const mean = key => sets.reduce((sum, s) => sum + s[key], 0) / sets.length;
  const weight = mean('weight');
  const goal = weight * (1 + (mean('reps') + left) / 30) / (1 + (target.min + neededLeft(target.week)) / 30);
  const wanted = Math.max(1, Math.ceil((weight - goal) / step - 1e-9));
  const possible = Math.ceil(Math.min(...sets.map(s => s.weight)) / step) - 1; // 0kg以下にはしない
  return Math.max(0, Math.min(wanted, possible));
}

// 初回の重さの目安。本人と決めた値だけを置く。バーの重さはジムで違うため、仮に20kgとする
const BAR = 20;
const barOnly = { weight: BAR, label: `${BAR}kg（バーだけ）`, text: `バーが${BAR}kgでなければ、下の重量を直してください。` };
const FIRST = {
  bench: barOnly,
  squat: barOnly,
  rdl: barOnly,
  'incline-db': { weight: 18, label: '18kg', text: 'いまできている重さです。' },
  bulgarian: { weight: 0, label: '重りなし', text: '最初はダンベルを持たずに行います。' },
};

/** 初めて記録する種目の目安。数字の根拠がない種目は、文だけを返す(weightはnull)。 */
export function firstGuide(state, entry) {
  if (!isGraded(state, entry)) return null;
  const ex = findExercise(state, entry.exerciseId);
  const known = FIRST[BUILTIN.find(b => b.name === ex.name)?.id];
  if (known) return known;
  return {
    weight: null, label: null, text: isDumbbell(ex)
      ? '12回できて、あと3回はできそうな重さから始めます。'
      : `${effortText(entry.target.week)}できる余力が残る重さを選んでください。`,
  };
}

/** 始めてからの分。過去の記録の編集中と、終え忘れとみられる3時間以上はnull。 */
export function elapsedMinutes(active, now = new Date()) {
  if (active.editingId) return null;
  const minutes = Math.floor((now - new Date(active.startedAt)) / 60000);
  return minutes >= 0 && minutes < 180 ? minutes : null;
}

/**
 * 記録中の種目について、前回の記録(prev)、次の重さ(advice)、空欄を補う候補(plan)を返す。
 * 初めての種目では、代わりに初回の目安(guide)を返す。
 * 重さを変える案に従う間(follow)は、planの重さを案に置き換える。回数は決めつけない。
 */
export function basis(state, entry) {
  const prev = previous(state, entry.exerciseId);
  if (!prev) {
    const guide = state.active.editingId ? null : firstGuide(state, entry);
    // 目安は1セット目だけに入れ、2セット目からは実際にやった重さを引き継ぐ
    const plan = guide && guide.weight !== null ? { sets: [{ weight: guide.weight, reps: null, guess: true }] } : null;
    return { prev, advice: null, plan, guide };
  }
  const advice = isGraded(state, entry) ? advise(prev, stepOf(state, entry.exerciseId)) : null;
  if (!advice || advice.kind === 'keep' || !entry.follow) return { prev, advice, plan: prev };
  const sets = prev.sets.map(s => (s.warm ? s : {
    weight: advice.delta === null ? null : Math.max(0, round2(s.weight + advice.delta)), reps: null, last: s,
  }));
  return { prev, advice, plan: { ...prev, sets } };
}

/** 案に従うか、前回の重さでやるかを切り替える。済んだセットはそのまま。 */
export function setFollow(entry, follow) {
  entry.follow = follow;
  for (const s of mainSets(entry)) if (!s.done) Object.assign(s, { weight: '', reps: '', auto: false });
}

/** 余力をまだ聞いていない、全セット完了した種目。過去の記録の編集中は聞かない。 */
export const pendingLeft = state => (state.active.editingId ? undefined : state.active.entries.find(e =>
  e.sets.every(s => s.done) && mainSets(e).length > 0 && isGraded(state, e) && e.left === null && !e.skipped));

export function initialState() {
  return {
    version: 1,
    custom: [],
    templates: programTemplates([]),
    workouts: [],
    active: null,
    steps: {}, // 種目ごとに変えた重量の刻み
    dbStep: null, // ダンベル共通の刻み。ジムで違うので、設定されるまで決めつけない
    lastExportAt: null,
    keepAwake: false, // 記録中に画面を消さない
    // start: 4日メニューの開始日（YYYY-MM-DD）。program自体がなければ、メニューを未追加の旧データ
    // samplesRemoved: 初版の例を外し終えたか
    // since: 開始日を設定した日。それより前の週は、記録がなくても数える
    program: { start: null, since: null, samplesRemoved: true },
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
 * 空欄のときに使う値。前回の同じ番目のセット、なければ今回の一つ前のセット。
 * 準備セットと本番のセットは別々に数える。回数が決まらなければrepsはnull。
 * planは前回の記録か、次の重さに置き換えた案（basis）。案のセットは元の値をlastに持つ。
 */
export function suggestion(entry, i, plan) {
  const set = entry.sets[i];
  const alike = s => !!s.warm === !!set.warm;
  const group = entry.sets.filter(alike);
  const n = group.indexOf(set);
  const past = plan?.sets.filter(alike)[n];
  if (past && past.weight !== null) return past;
  if (n === 0 || set.warm) return past ?? null;
  const before = group[n - 1];
  const s = suggestion(entry, entry.sets.indexOf(before), plan);
  const weight = parseNum(before.weight) ?? s?.weight;
  if (!validWeight(weight)) return past ?? null;
  if (past) return { weight, reps: null, last: past.last };
  const reps = parseNum(before.reps) ?? repsHint(before, s);
  return { weight, reps: validReps(reps) ? reps : null };
}

/** 空欄の回数を補う値。前回と重さが違うときは同じ回数とは限らないので、補わない。 */
export function repsHint(set, suggested) {
  if (!suggested) return null;
  const weight = parseNum(set.weight) ?? suggested.weight;
  if (suggested.last && weight === suggested.last.weight) return suggested.last.reps;
  return weight === suggested.weight ? suggested.reps : null;
}

/** 入力と候補から確定値を出す。足りなければ { error, field }。 */
export function resolveSet(set, suggested, bw) {
  const weight = parseNum(set.weight) ?? suggested?.weight ?? (bw ? 0 : null);
  const reps = parseNum(set.reps) ?? repsHint(set, suggested);
  if (weight === null) return { error: '重量を入力してください', field: 'weight' };
  if (!validWeight(weight)) return { error: '重量は0〜2000の数字で入力してください', field: 'weight' };
  if (reps === null) {
    const changed = suggested && !suggested.guess && weight !== (suggested.last ?? suggested).weight;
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

/** 前回の記録のうち、同じ番目のセット。準備セットと本番のセットは別々に数える。 */
export function lastTime(entry, i, prev) {
  const alike = s => !!s.warm === !!entry.sets[i].warm;
  return prev?.sets.filter(alike)[entry.sets.slice(0, i).filter(alike).length] ?? null;
}

/**
 * 回数を1タップで選ぶための5つの候補。目標の上限まで、目標がなければ基準の2回上まで。
 * 基準(reps)は前回か直前のセットの回数で、必ず候補に含める。どちらもなければnull。
 */
export function repChoices(target, reps) {
  const top = target?.max ?? (reps ? reps + 2 : null);
  if (!top) return null;
  let last = Math.max(5, top, reps ?? 0);
  if (reps && reps < last - 4) last = Math.max(5, reps + 3); // 目標より少なかったら、1回下から並べる
  return [4, 3, 2, 1, 0].map(n => last - n);
}

const DUMBBELLS = new Set(['bulgarian', 'goblet', 'side-raise', 'rear-raise', 'hammer']);
export const isDumbbell = ex => DUMBBELLS.has(ex.id) || ex.name.includes('ダンベル');

/** 重量の刻み。種目ごとの設定、ダンベル共通の設定の順に見る。ダンベルで未設定ならnull。 */
export const stepOf = (state, exerciseId) => state.steps[exerciseId] ??
  (isDumbbell(findExercise(state, exerciseId)) ? state.dbStep : DEFAULT_STEP);

/** 完了していない本番セットの重量をまとめて増減する。空欄なら候補の値を起点にする。 */
export function shiftWeights(entry, plan, delta) {
  // 空欄のセットは直前のセットを候補にするため、先に全セットの起点を求めてから書き換える
  const bases = entry.sets.map((set, i) => {
    const typed = parseNum(set.weight);
    return validWeight(typed) ? typed : suggestion(entry, i, plan)?.weight ?? 0;
  });
  entry.sets.forEach((set, i) => {
    if (set.done || set.warm) return;
    const next = round2(Math.min(2000, Math.max(0, bases[i] + delta)));
    if (next === bases[i]) return;
    set.weight = String(next);
    if (set.auto) Object.assign(set, { reps: '', auto: false });
  });
}

/** 書き出していない記録があり、前回の書き出し（なければ最初の記録）から30日たったか。 */
export function backupDue(state, now = new Date()) {
  const [newest] = state.workouts;
  const last = state.lastExportAt;
  if (!newest || (last && newest.startedAt <= last)) return false;
  return now - new Date(last ?? state.workouts.at(-1).startedAt) >= BACKUP_DAYS * 86400000;
}

// auto: 空欄のまま完了し、回数を自動で補った。warm: 準備セット
export const blankSet = (warm = false) => ({ weight: '', reps: '', done: false, auto: false, warm });

/** 準備セットを、いまある準備セットの後（本番の前）に入れる。 */
export function addWarm(entry) {
  const first = entry.sets.findIndex(s => !s.warm);
  entry.sets.splice(first < 0 ? entry.sets.length : first, 0, blankSet(true));
}

/** 本番に入ったら、やらなかった準備セットは残さない。 */
export function dropSkippedWarm(entry) {
  entry.sets = entry.sets.filter(s => s.done || !s.warm);
}

export function addEntry(state, exerciseId, sets, target = null) {
  if (state.active.entries.some(e => e.exerciseId === exerciseId)) return false;
  const last = previous(state, exerciseId);
  const n = sets ?? ((last && mainSets(last).length) || 3);
  state.active.entries.push({
    exerciseId, sets: Array.from({ length: n }, () => blankSet()), target, left: null, skipped: false, follow: true,
  });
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
      sets: e.sets.map(s => ({ weight: String(s.weight), reps: String(s.reps), done: true, auto: false, warm: !!s.warm })),
      target: e.target ?? null, left: e.left ?? null, skipped: false, follow: false,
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
        .map(s => ({ weight: parseNum(s.weight), reps: parseNum(s.reps), ...(s.warm && { warm: true }) })),
      ...(e.target && { target: e.target }),
      ...(e.left !== null && e.left !== undefined && { left: e.left }),
    }))
    .filter(e => e.sets.length);
  if (!entries.length) return false;
  const workout = { id: a.editingId ?? uid(), ...(a.templateId && { templateId: a.templateId }), name: a.name, startedAt: a.startedAt, entries };
  state.workouts = [...state.workouts.filter(w => w.id !== workout.id), workout]
    .sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1));
  state.active = null;
  return true;
}

export const isExerciseUsed = (state, id) =>
  state.workouts.some(w => w.entries.some(e => e.exerciseId === id)) ||
  state.templates.some(t => t.items.some(i => i.exerciseId === id)) ||
  !!state.active?.entries.some(e => e.exerciseId === id);

export const weightText = (weight, bw) => (bw ? (weight ? `+${weight}kg` : '自重') : weight ? `${weight}kg` : '重りなし');
export const formatSet = ({ weight, reps }, bw) => `${weightText(weight, bw)}×${reps}`;

/** 同じ重量が続くセットは回数だけを並べる。例: 準備20kg×5　60kg×10・8　65kg×5 */
export function formatSets(sets, bw) {
  const groups = [];
  sets.forEach((s, i) => {
    if (i && sets[i - 1].weight === s.weight && !sets[i - 1].warm === !s.warm) groups[groups.length - 1] += `・${s.reps}`;
    else groups.push((s.warm ? '準備' : '') + formatSet(s, bw));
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
  const done = e => mainSets(e).filter(s => s.done).length;
  const open = e => e.sets.some(s => !s.done);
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
        return { weight: s.weight, reps: s.reps, ...(s.warm === true && { warm: true }) };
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
      return { weight: s.weight, reps: s.reps, done, auto: !!s.auto, warm: !!s.warm };
    }, (target, left, e) => ({
      target, left, skipped: !!e.skipped,
      // 更新の途中で候補の重さが変わらないよう、進行中の種目では案に切り替えない
      follow: typeof e.follow === 'boolean' ? e.follow : !e.sets.some(s => s?.done),
    })),
  }) : null;

  // 後から加えた項目。古いデータにはなく、欠けても記録には影響しないので、不正なら初期値に戻す
  const steps = Object.fromEntries(
    Object.entries(data.steps ?? {}).filter(([id, step]) => known.has(id) && STEPS.includes(step)));
  const lastExportAt = date(data.lastExportAt) ? data.lastExportAt : null;
  // 4日メニューを入れる前のデータには、一度だけ先頭に足す。消したあとに戻ってこないよう、有無はprogramで判断する
  if (!data.program) templates.unshift(...programTemplates(custom));
  const start = data.program?.start;
  const since = data.program?.since;
  const program = {
    start: isDay(start) ? start : null,
    // sinceのない旧データは、書き出した日（なければ今日）までの週を数えておく
    since: isDay(since) ? since : isDay(start) ? dayText(new Date(lastExportAt ?? Date.now())) : null,
    samplesRemoved: true,
  };
  // 例を外すのも一度だけ。あとから同じ内容で作ったメニューは残す
  const kept = data.program?.samplesRemoved ? templates : templates.filter(t => !isOldSample(t));
  return { version: 1, custom, templates: kept, workouts, active, steps, lastExportAt, program, keepAwake: !!data.keepAwake,
    dbStep: STEPS.includes(data.dbStep) ? data.dbStep : null };
}
