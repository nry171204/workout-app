import * as S from './store.js';

const $ = id => document.getElementById(id);
let migrated = false; // 旧形式から読み込んだか
let lastSaved = null; // 最後に読み書きした内容。ほかの画面で変更されたかを見分ける
let state = load();
let tab = 'record';
let draft = null; // 編集中のメニュー
let shownDay = ''; // 画面を描いた日。日付が変わったら描き直す
let updated = false; // 新しい版の準備ができたか
const HISTORY_PAGE = 30;
let historyCount = HISTORY_PAGE;

/* ---------- 保存 ---------- */

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(S.KEY);
    lastSaved = raw;
    if (!raw) return S.initialState();
    const data = S.validate(JSON.parse(raw));
    migrated = JSON.stringify(data) !== raw;
    return data;
  } catch (err) {
    console.error(err);
    // 読めないデータを上書きして失わないよう、別名で退避してから初期状態で始める
    try { if (raw) localStorage.setItem(`${S.KEY}-broken-${Date.now()}`, raw); } catch { /* 容量不足 */ }
    setTimeout(() => toast('保存データを読み込めませんでした。設定からバックアップを読み込んでください'));
    return S.initialState();
  }
}

function save() {
  if ($('toast').querySelector('button')) hideToast(); // 新しい変更まで巻き戻さないよう、取り消しは直後だけ
  try {
    const raw = JSON.stringify(state);
    localStorage.setItem(S.KEY, raw);
    lastSaved = raw;
    return true;
  } catch (err) {
    console.error(err);
    toast('保存できませんでした。設定からバックアップを書き出してください');
    return false;
  }
}

/** 変更を保存して描き直す。 */
function commit(message) {
  const ok = save();
  render();
  if (ok && message) toast(message);
  else if (ok) hideToast(); // 解決済みの注意を残さない
}

/** 変更を加え、しばらくの間「元に戻す」を出す。 */
function commitWithUndo(message, change) {
  const before = { raw: JSON.stringify(state), tab };
  const revert = () => {
    state = JSON.parse(before.raw);
    tab = before.tab;
    draft = null;
    resetSession();
  };
  change();
  const ok = save();
  if (!ok) revert(); // 保存できなかった変更を画面にだけ残さない
  render();
  if (ok) toast(message, ['元に戻す', () => { revert(); commit('元に戻しました'); }]);
}

/* ---------- 部品 ---------- */

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}
const button = (label, onclick, className = '', props = {}) =>
  h('button', { type: 'button', className, onclick, ...props }, label);

const ICONS = {
  record: 'M3 10v4M6.5 7v10M17.5 7v10M21 10v4M6.5 12h11',
  templates: 'M4 6h1.5M4 12h1.5M4 18h1.5M9.5 6H20M9.5 12H20M9.5 18H20',
  history: 'M4.5 6h15v14h-15zM4.5 10.5h15M9 3.5v4M15 3.5v4',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  chevron: 'M7 10l5 5 5-5',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
};
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const path = document.createElementNS(NS, 'path');
  for (const [k, v] of [['viewBox', '0 0 24 24'], ['class', `icon ${name}`], ['aria-hidden', 'true']]) svg.setAttribute(k, v);
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/** 数字を大きく、単位や日本語を小さく見せる。 */
const fig = text => text.split(/([\d.×・+ 　]+)/).filter(Boolean).map(p => (/^[\d.×・+ 　]/.test(p) ? p : h('small', null, p)));
/** 種目・セット数・目標回数の1行。tagはボタンの中ならspan。 */
const planLine = (p, tag) => h(tag, null,
  h('span', null, exName(p.exerciseId)),
  h('span', { className: 'num' }, `${p.sets}セット`),
  p.target && h('span', { className: 'num reps' }, ` ${S.goalText(p.target)}`));

const header = (title, ...rest) => h('header', { className: 'top' }, h('h1', null, title), rest);

let toastTimer;
function toast(text, action) {
  $('toast').replaceChildren(h('span', { className: 'grow' }, text), ...(action ? [button(...action)] : []));
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 8000 : 4000);
}
function hideToast() {
  $('toast').classList.remove('show');
  $('toast').replaceChildren();
}

const dateText = iso => new Date(iso).toLocaleDateString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' });
const shortDate = iso => new Date(iso).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' });
const monthText = iso => iso && new Date(iso).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long' });
const weekdayText = iso => new Date(iso).toLocaleDateString('ja-JP', { weekday: 'short' });
const exName = id => S.findExercise(state, id).name;

/* ---------- 記録 ---------- */

let openId;       // 開いている種目。undefinedなら最初の未完了、nullなら全部閉じている
let moreId = null; // 「その他の変更」を開いている種目
let justDone = null; // 直前に完了したセット（✓を一度だけ動かすため）
let dockedAt = -Infinity;

const resetSession = () => { openId = undefined; moreId = null; justDone = null; };

function weekStrip() {
  const days = S.weekDays(state);
  const count = days.filter(d => d.done).length;
  return h('div', { className: 'week' },
    h('p', null, count ? `今週は${count}日トレーニングしました` : '今週の記録はまだありません'),
    h('ol', { 'aria-hidden': 'true' }, days.map((d, i) => h('li', { className: `${d.done ? 'done' : ''} ${d.today ? 'today' : ''}` },
      h('span', null, '月火水木金土日'[i]), h('b', { className: 'num' }, String(d.date.getDate()))))));
}

const updateNotice = () => updated && h('section', { className: 'card notice' },
  h('h2', null, '新しい版の準備ができました'),
  h('p', { className: 'sub' }, '記録はそのまま残ります。'),
  button('更新する', () => location.reload(), 'main'));

/** ダンベル共通の刻みを選ぶ欄。 */
const dbStepSelect = () => h('select', {
  id: 'db-step', 'aria-label': 'ダンベルの刻み',
  onchange: e => { state.dbStep = Number(e.target.value); commit(`ダンベルの刻みを${kg(state.dbStep)}にしました`); },
}, state.dbStep === null && h('option', { value: '', disabled: true, selected: true }, '選ぶ'),
S.STEPS.map(n => h('option', { value: String(n), selected: n === state.dbStep }, `${n}kg`)));

const needsDbStep = () => state.dbStep === null && state.templates.some(t => t.items.some(i =>
  state.steps[i.exerciseId] === undefined && S.isDumbbell(S.findExercise(state, i.exerciseId))));

const hasProgram = () => state.templates.some(t => t.day !== undefined);
const dayLabel = text => { const [, m, d] = text.split('-').map(Number); return `${m}/${d}`; };

function setStart(value) {
  if (!S.isDay(value)) return toast('開始日を選んでください');
  S.setStart(state, value);
  commit(`開始日を${dayLabel(value)}にしました`);
}

function programCard() {
  const { start } = state.program;
  if (!start) {
    const date = h('input', { type: 'date', id: 'start-date', value: S.dayText(new Date()) });
    return h('section', { className: 'card notice' },
      h('h2', null, '4日メニューの開始日を決めてください'),
      h('p', { className: 'sub' }, '開始日から数えた週で、種目・セット数・回数が変わります。決めるまでは1週目として表示します。'),
      h('label', { className: 'field' }, '開始日', date),
      button('この日から数える', () => setStart(date.value), 'main'));
  }
  const week = S.weekOf(state);
  const { today, missed, next } = S.guide(state);
  const when = next && (next.days === 1 ? '明日' : `${next.days}日後`);
  return h('section', { className: 'program row' },
    h('div', { className: 'grow' },
      h('h2', null, start > S.dayText(new Date()) ? `${dayLabel(start)}から開始` : `${week}週目`),
      !today && !missed.length && next && h('p', null, `次は${next.template.name}（${when}）`),
      h('p', { className: 'sub' }, `余力の目安は${S.effortText(week)}`)),
    button('開始日を変更', () => { tab = 'settings'; render(); scrollTo(0, 0); $('start-date').focus(); }, 'small'));
}

function recordView() {
  if (state.active) return sessionView();
  const start = t => { S.startWorkout(state, t); resetSession(); commit(); scrollTo(0, 0); };
  const { today, missed } = S.guide(state);
  // 4日メニューがあれば曜日に従い、なければ間の空いたものを勧める
  const pick = today ?? missed[0] ?? (hasProgram() ? null : S.longestAgo(state));
  const week = S.weekOf(state);
  // 勧める1つは中身まで大きく出し、ほかは1行ずつにまとめる
  const menuButton = t => {
    const last = S.lastDone(state, t);
    const mark = t === today ? '今日のメニュー' : missed.includes(t) ? '今週まだ' : t === pick && '久しぶり';
    const when = last && `前回 ${shortDate(last)}（${agoText(last)}）`;
    const plans = t.items.map(i => S.planFor(i, week)).filter(Boolean);
    const status = h('span', { className: 'when' }, mark && h('span', { className: 'mark' }, mark), mark && when && '・', when || (!mark && 'まだ記録なし'));
    return button(t === pick
      ? [h('span', null, h('strong', null, t.name), status), h('span', { className: 'items' }, plans.map(p => planLine(p, 'span'))), h('span', { className: 'go' }, '始める')]
      : [h('span', { className: 'grow' }, h('strong', null, t.name), status,
        h('span', { className: 'sub line' }, plans.map(p => exName(p.exerciseId)).join('、'))), h('span', { className: 'go' }, '始める')],
    () => start(t), `menu ${t === pick ? 'pick' : ''}`);
  };
  return [
    header('今日のトレーニング', weekStrip()),
    updateNotice(),
    S.backupDue(state) && h('section', { className: 'card notice' },
      h('h2', null, `記録を${S.BACKUP_DAYS}日以上書き出していません`),
      h('p', { className: 'sub' }, '端末の故障や機種変更に備えて、ファイルに保存してください。'),
      button('書き出す', exportData, 'main')),
    hasProgram() && programCard(),
    needsDbStep() && h('section', { className: 'card notice' },
      h('h2', null, 'ダンベルは何kg刻みですか？'),
      h('p', { className: 'sub' }, '次の重さを、ジムにある重さで出すために使います。あとから設定で変えられます。'),
      dbStepSelect()),
    pick && menuButton(pick),
    h('div', { className: 'card menus' }, state.templates.filter(t => t !== pick).map(menuButton)),
    button('メニューなしで始める', () => start(null), 'wide'),
  ];
}

const agoText = iso => { const n = S.daysAgo(iso); return n === 0 ? '今日' : n === 1 ? '昨日' : `${n}日前`; };

function openEntry() {
  const { entries } = state.active;
  if (openId === undefined) return entries.find(e => e.sets.some(s => !s.done)) ?? entries[0];
  return entries.find(e => e.exerciseId === openId);
}

function sessionView() {
  const a = state.active;
  const { done, total } = S.countSets(a);
  const open = openEntry();
  return [
    header(a.name || 'トレーニング',
      h('p', null, `${a.editingId ? `${dateText(a.startedAt)}を編集中・` : ''}${done}/${total}セット完了`, h('span', { id: 'elapsed' }, elapsedText())),
      h('div', { className: 'segments', 'aria-hidden': 'true' },
        a.entries.map(e => h('span', null, e.sets.map(s => h('i', { className: s.done ? 'on' : '' }))))),
      button(a.editingId ? '保存' : '終了', finish, 'end')),
    !a.editingId && S.daysAgo(a.startedAt) > 0 && h('section', { className: 'card notice' },
      h('h2', null, `${dateText(a.startedAt)}に始めた記録です`),
      h('p', { className: 'sub' }, `終わっていれば「終了」を押してください。記録の日付は${shortDate(a.startedAt)}になります。`)),
    a.entries.map(e => entryCard(e, e === open)),
    button('種目を追加', () => openPicker(a.entries.map(e => e.exerciseId), id => {
      S.addEntry(state, id); openId = id; commit(); showOpenCard();
    }), 'wide'),
    button(a.editingId ? '編集をやめる' : '記録せずにやめる', () => {
      const touched = a.entries.some(e => e.sets.some(s => s.done || s.weight || s.reps));
      if (touched && !confirm(a.editingId ? '変更を捨てて、元の記録に戻しますか？' : '入力した内容を捨てますか？')) return;
      commitWithUndo(a.editingId ? '編集をやめました' : '記録せずにやめました', () => { state.active = null; resetSession(); });
    }, 'plain danger wide'),
  ];
}

function elapsedText() {
  const minutes = state.active && S.elapsedMinutes(state.active);
  return minutes === null ? '' : `・${minutes}分${minutes >= 60 ? '（目安60分）' : '経過'}`;
}
function tickClock() {
  if ($('elapsed')) $('elapsed').textContent = elapsedText();
}

function finish() {
  const a = state.active;
  const { done, total } = S.countSets(a);
  if (!done) return toast('セットを1つ以上完了すると保存できます');
  if (done < total && !confirm(`完了していない${total - done}セットは保存されません。終了しますか？`)) return;
  commitWithUndo(a.editingId ? '記録を更新しました' : '記録を保存しました', () => {
    S.finishWorkout(state);
    resetSession();
    tab = 'history';
    historyCount = HISTORY_PAGE;
  });
  scrollTo(0, 0);
}

function showOpenCard() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelector('.entry.open')?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
}

function focusField(entry, i, field) {
  if (openEntry() !== entry) { openId = entry.exerciseId; render(); }
  $(`${entry.exerciseId}-${i}-${field}`).focus();
}

/** 入力値か候補の値でセットを完了にする。足りなければ、その欄に移る。 */
function completeSet(entry, i) {
  const ex = S.findExercise(state, entry.exerciseId);
  const set = entry.sets[i];
  const r = S.resolveSet(set, S.suggestion(entry, i, S.basis(state, entry).plan), ex.bw);
  if (r.error) {
    focusField(entry, i, r.field);
    return toast(r.error);
  }
  Object.assign(set, { auto: S.parseNum(set.reps) === null, weight: String(r.weight), reps: String(r.reps), done: true });
  if (!set.warm) S.dropSkippedWarm(entry);
  if (document.activeElement?.matches('input')) document.activeElement.blur(); // キーボードを閉じ、下の完了ボタンを見せる
  openId = ex.id;
  justDone = set;
  if (entry.sets.every(s => s.done) && !state.active.editingId) {
    entry.left = null;
    entry.skipped = false;
    if (S.pendingLeft(state) === entry) return commit(); // 余力の回答を待ってから次へ進む
  }
  advance(entry);
}

/** 次にやる種目を開く。 */
function advance(entry, message) {
  const next = S.entryAfter(state.active, entry);
  const moved = next !== openEntry();
  openId = next.exerciseId;
  commit(message);
  if (moved) showOpenCard();
}

const kg = w => `${w}kg`;
/** 次の重さの判定を文にする。 */
function adviceText(a) {
  if (a.kind !== 'keep') {
    const up = a.kind === 'up';
    const size = a.weight !== null ? S.weightText(a.weight) : a.delta !== null ? `${up ? '+' : '−'}${kg(Math.abs(a.delta))}` : `（${up ? '次に重い' : '軽い'}ダンベル）`;
    return [`${up ? '上げる' : '下げる'}${a.delta === null ? '' : ' '}${size}`, up
      ? '前回は全セット上限まで・余力あり'
      : '前回は下限に届かず。届きそうな重さの目安'];
  }
  return [`据え置き${a.weight === null ? '' : ` ${S.weightText(a.weight)}`}`, {
    reps: '同じ重さで、全セット上限まで回数を増やします',
    hard: '回数は上限に届きましたが、余力が目安より少なめでした',
    unknown: '回数は上限に届きましたが、余力が未入力でした',
    floor: '回数の下限に届きませんでしたが、これより軽くできないため、同じ重さで回数を増やします',
  }[a.reason]];
}

const finishedSets = entry => entry.sets.filter(s => s.done).map(s => ({ weight: S.parseNum(s.weight), reps: S.parseNum(s.reps), warm: s.warm }));

function setLeft(entry, left) {
  entry.left = left;
  const a = S.advise({ ...entry, sets: finishedSets(entry) }, S.stepOf(state, entry.exerciseId));
  return a ? `次回は${adviceText(a)[0]}` : undefined;
}

function leftButtons(entry, onPick) {
  const name = exName(entry.exerciseId);
  return h('div', { className: 'left', role: 'group', 'aria-label': `${name}はあと何回できたか` },
    Array.from({ length: S.MAX_LEFT + 1 }, (_, n) => button(`${n}${n === S.MAX_LEFT ? '+' : ''}`, e => onPick(n, e), 'num', {
      'aria-label': `あと${n}回${n === S.MAX_LEFT ? '以上' : ''}`, 'aria-pressed': String(entry.left === n),
    })));
}

// 画面下のボタンは同じ場所で役割が変わるので、二度押しで次の操作まで進めない
const once = run => (...args) => {
  const { timeStamp } = args.at(-1);
  if (timeStamp - dockedAt < 500) return;
  dockedAt = timeStamp;
  run(...args);
};

/** 親指の届く画面下に、次にやるセットと完了ボタンを置く。 */
function renderDock() {
  const dock = $('dock');
  dock.classList.remove('asking');
  dock.hidden = !(tab === 'record' && state.active?.entries.length);
  document.body.classList.toggle('docked', !dock.hidden);
  if (dock.hidden) return dock.replaceChildren();
  const asked = S.pendingLeft(state);
  if (asked) {
    dock.classList.add('asking');
    dock.replaceChildren(
      h('div', { className: 'where' }, exName(asked.exerciseId)),
      h('div', { className: 'row' },
        h('strong', { className: 'grow' }, 'あと何回できた？'),
        button('答えない', () => { asked.skipped = true; advance(asked); }, 'skip')),
      leftButtons(asked, once(n => advance(asked, setLeft(asked, n)))));
    return;
  }
  const next = S.nextSet(state.active, openEntry()?.exerciseId);
  if (!next) {
    dock.replaceChildren(h('div', { className: 'row' },
      h('strong', { className: 'grow' }, '全セット完了'),
      button(state.active.editingId ? '保存' : '終了', finish, 'do', { id: 'dock-end', 'aria-label': state.active.editingId ? '記録を保存する' : 'トレーニングを終了する' })));
    return;
  }
  const { entry, index } = next;
  const ex = S.findExercise(state, entry.exerciseId);
  const set = entry.sets[index];
  const { prev, plan } = S.basis(state, entry);
  const before = S.suggestion(entry, index, plan);
  const target = set.warm ? null : entry.target;
  const r = S.resolveSet(set, before, ex.bw);
  const where = `${ex.name} ${setName(entry, index)}`;
  const title = h('div', { className: 'where' }, where, target && ['・', h('span', { className: 'keep' }, `目標${S.goalText(target)}`)]);
  // 印を付ける回数。入力済みならその値、なければ前回（前回にないセットなら直前のセット）の回数
  const typed = S.parseNum(set.reps);
  const usual = typed ?? S.repsHint(set, before);
  // 重さを変えて印が付かないときも、目標がなければ前の回数のあたりを並べる
  const near = (typed === null ? usual : null) ?? (target?.max ? null : before?.last?.reps ?? before?.reps);
  const choices = r.weight === undefined ? null : S.repChoices(target, near);
  if (choices && (typed === null || choices.includes(typed))) {
    const mark = typed !== null ? '入力' : S.lastTime(entry, index, prev) ? '前回' : '直前';
    dock.classList.add('asking');
    dock.replaceChildren(
      title,
      h('div', { className: 'row' },
        h('strong', { className: 'grow num fig' }, fig(`${S.weightText(r.weight, ex.bw)}で何回？`)),
        button('ほかの回数', () => focusField(entry, index, 'reps'), 'skip')),
      h('div', { className: 'left', role: 'group', 'aria-label': `${where}の回数` }, choices.map(n =>
        button([String(n), n === usual && h('small', null, mark)], once(() => { S.typeInto(set, 'reps', String(n)); completeSet(entry, index); }),
          `num ${n === usual ? 'same' : ''}`, { 'aria-label': n === usual ? `${n}${mark}${mark === '入力' ? 'した' : 'と同じ'}回数で完了` : `${n}回で完了` }))));
    return;
  }
  dock.replaceChildren(title, h('div', { className: 'row' },
    r.error ? h('strong', { className: 'grow' }, r.field === 'weight' ? '重量と回数を入力' : `${S.weightText(r.weight, ex.bw)}・回数を入力`)
      : h('strong', { className: 'grow num fig' }, fig(S.formatSet(r, ex.bw).replace('×', ' × '))),
    button(r.error ? '入力' : [icon('check'), '完了'], once(() => completeSet(entry, index)), 'do', { id: 'dock-do', 'aria-label': `${r.error ? '入力' : '完了'}: ${where}` })));
}

/** 何セット目か。準備セットは別に数える。 */
function setName(entry, i) {
  const { warm } = entry.sets[i];
  const n = entry.sets.slice(0, i + 1).filter(s => !!s.warm === !!warm).length;
  return `${warm ? '準備' : ''}${n}セット目`;
}

/** 次の重さの案。案の重さは最初から候補に入っているので、前回の重さに戻すボタンを添える。 */
function adviceBlock(entry, advice) {
  const [title, reason] = adviceText(advice);
  const canSwitch = advice.kind !== 'keep' && !state.active.editingId && S.mainSets(entry).some(s => !s.done);
  const label = entry.follow
    ? (advice.from === null ? '前回の重さでやる' : `前回の${S.weightText(advice.from)}でやる`)
    : (advice.weight !== null ? `${S.weightText(advice.weight)}にする` : '重さを変える');
  return h('div', { className: `advice ${advice.kind}` }, h('strong', null, advice.kind !== 'keep' && icon(advice.kind), title), h('span', null, reason),
    canSwitch && button(label, () => { S.setFollow(entry, !entry.follow); commit(); }, 'apply'));
}

function entryCard(entry, open) {
  const ex = S.findExercise(state, entry.exerciseId);
  const { prev, advice, plan, guide } = S.basis(state, entry);
  const finished = entry.sets.every(s => s.done);
  const doneSets = finishedSets(entry);
  const graded = S.isGraded(state, entry);
  const t = entry.target;
  const summary = doneSets.length ? S.formatSets(doneSets, ex.bw) : [
    `${S.mainSets(entry).length}セット${t ? ` ${S.goalText(t)}` : ''}`,
    advice ? adviceText(advice)[0] : prev ? `前回 ${S.formatSets(prev.sets, ex.bw)}` : guide?.label && `目安 ${guide.label}`,
  ].filter(Boolean).join('・');
  const partner = state.active.entries.find(e => e.exerciseId === t?.pair || (e.target?.pair === ex.id));
  return h('section', { className: `card entry ${open ? 'open' : ''} ${finished ? 'finished' : ''}` },
    h('h2', null, button([
      finished && icon('check'),
      h('span', { className: 'grow' }, h('span', { className: 'name' }, ex.name),
        open ? prev && h('span', { className: 'sub' }, `前回 ${shortDate(prev.startedAt)}`) : h('span', { className: 'sub' }, summary)),
      icon('chevron'),
    ], () => { openId = open ? null : ex.id; commit(); if (!open) showOpenCard(); }, 'fold', { id: `${ex.id}-fold`, 'aria-expanded': String(open) })),
    open && [
      t && h('p', { className: 'goal' },
        h('strong', null, `目標 ${S.goalText(t)}`), graded && h('span', null, `余力の目安 ${S.effortText(t.week)}`),
        t.note && h('span', { className: 'note' }, t.note), partner && h('span', { className: 'note' }, `${exName(partner.exerciseId)}と1セットずつ交互`)),
      advice && adviceBlock(entry, advice),
      guide && !S.mainSets(entry).some(s => s.done) && h('div', { className: 'advice first' },
        h('strong', null, `初回の目安${guide.label ? ` ${guide.label}` : ''}`), h('span', null, guide.text)),
      h('div', { className: 'set head', 'aria-hidden': 'true' }, ['', '前回', ex.bw ? '追加kg' : 'kg', '回', '完了'].map(t => h('span', null, t))),
      entry.sets.map((set, i) => setRow(entry, set, i, ex, prev, plan)),
      finished && graded && S.mainSets(entry).length > 0 && S.pendingLeft(state) !== entry && h('div', { className: 'answer' },
        h('span', { className: 'sub' }, 'あと何回できたか'),
        leftButtons(entry, n => commit(setLeft(entry, n)))),
      stepper(entry, ex, plan),
    ]);
}

function stepper(entry, ex, plan) {
  const step = S.stepOf(state, ex.id);
  const mains = S.mainSets(entry);
  const disabled = mains.every(s => s.done);
  const more = moreId === ex.id;
  const shift = (sign, mark, word) => button(`${mark}${step}`, () => {
    S.shiftWeights(entry, plan, sign * step); commit();
  }, 'num', { id: `${ex.id}-${word}`, disabled, 'aria-label': `${mark}${step} ${ex.name}の残りのセットの重量を${word}` });
  return [
    step === null
      ? h('div', { className: 'stepper ask-step' }, h('span', null, 'ダンベルは何kg刻みですか？'), dbStepSelect())
      : h('div', { className: 'stepper', role: 'group', 'aria-label': `${ex.name}の重量の調整` },
        h('span', null, '残りのセットの重量'), shift(-1, '−', '下げる'), shift(1, '+', '上げる')),
    h('div', { className: 'tools' },
      (state.active.editingId || !mains.some(s => s.done)) &&
        button([icon('plus'), '準備セット'], () => { S.addWarm(entry); openId = ex.id; commit(); }, '', { 'aria-label': '準備セットを追加' }),
      button([icon('plus'), 'セット'], () => { entry.sets.push(S.blankSet()); openId = ex.id; commit(); }, '', { 'aria-label': 'セットを追加' }),
      button(['その他', icon('chevron')], () => { moreId = more ? null : ex.id; render(); }, '', { id: `${ex.id}-more`, 'aria-label': 'その他の変更', 'aria-expanded': String(more) })),
    more && h('div', { className: 'extra' },
      h('label', { className: 'row between' }, '重量の刻み',
        h('select', {
          id: `${ex.id}-step`, 'aria-label': `${ex.name}の重量の刻み`,
          onchange: e => {
            if (e.target.value) state.steps[ex.id] = Number(e.target.value); else delete state.steps[ex.id];
            commit();
          },
        }, S.isDumbbell(ex) && h('option', { value: '' }, state.dbStep === null ? '共通（未設定）' : `共通 ${kg(state.dbStep)}`),
        S.STEPS.map(n => h('option', { value: String(n), selected: n === (state.steps[ex.id] ?? (S.isDumbbell(ex) ? null : step)) }, kg(n))))),
      h('div', { className: 'marks' }, h('span', null, '準備セットにするもの（上から）'),
        h('div', { className: 'row', role: 'group', 'aria-label': `${ex.name}の準備セットにするもの` }, entry.sets.map((s, i) =>
          button(String(i + 1), () => { s.warm = !s.warm; openId = ex.id; commit(); }, 'num mark', { id: `${ex.id}-${i}-warm`, 'aria-pressed': String(!!s.warm), 'aria-label': `上から${i + 1}番目` })))),
      h('div', { className: 'row' },
        button('セットを削除', () => {
          commitWithUndo(`${mains.length}セット目を削除しました`, () => { entry.sets.splice(entry.sets.lastIndexOf(mains.at(-1)), 1); openId = ex.id; });
        }, 'danger', { disabled: mains.length < 2 }),
        button('種目を外す', () => {
          commitWithUndo(`${ex.name}を外しました`, () => {
            state.active.entries = state.active.entries.filter(e => e !== entry);
            openId = undefined; moreId = null;
          });
        }, 'danger', { 'aria-label': `種目を外す: ${ex.name}` }))),
  ];
}

const hint = (set, suggested, field) => String((field === 'weight' ? suggested?.weight : S.repsHint(set, suggested)) ?? '');

function setRow(entry, set, i, ex, prev, plan) {
  const suggested = S.suggestion(entry, i, plan);
  const label = `${ex.name} ${setName(entry, i)}`;
  const key = `${ex.id}-${i}`;
  const isNext = S.nextSet(state.active, ex.id)?.index === i && !set.done;
  const input = (field, inputMode, text) => h('input', {
    type: 'text', inputMode, autocomplete: 'off', maxLength: 7, id: `${key}-${field}`, className: 'num',
    value: set[field], 'aria-label': `${label} ${text}`,
    placeholder: hint(set, suggested, field),
    enterKeyHint: field === 'weight' ? 'next' : 'done',
    onfocus: e => e.target.select(), // 打ち直しやすいよう全体を選ぶ
    onkeydown: e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      if (field === 'weight') $(`${key}-reps`).focus();
      else if (set.done) e.target.blur();
      else completeSet(entry, i);
    },
    oninput: e => {
      S.typeInto(set, field, e.target.value);
      if (field === 'weight') $(`${key}-reps`).value = set.reps; // 自動で補った回数が取り消されることがある
      tick.setAttribute('aria-pressed', String(set.done));
      row.classList.toggle('done', set.done);
      save();
      // 重さを変えると、この行と後の行の候補が変わる
      entry.sets.forEach((x, n) => ['weight', 'reps'].forEach(k => {
        $(`${ex.id}-${n}-${k}`).placeholder = hint(x, S.suggestion(entry, n, plan), k);
      }));
      renderDock();
    },
  });
  const tick = button(icon('check'), () => {
    if (!set.done) return completeSet(entry, i);
    set.done = false;
    openId = ex.id;
    commit();
  }, `tick ${set === justDone ? 'just' : ''}`, { id: `${key}-tick`, 'aria-pressed': String(set.done), 'aria-label': `${label} 完了` });
  const before = S.lastTime(entry, i, prev);
  const row = h('div', { className: `set ${set.done ? 'done' : ''} ${isNext ? 'next' : ''}` },
    h('span', { className: 'num' }, set.warm ? '準' : String(entry.sets.slice(0, i + 1).filter(s => !s.warm).length)),
    h('span', { className: 'num prev' }, before ? S.formatSet(before, ex.bw).replace('kg', '').replace('重りなし', '0').replace('×', '\u200b×') : '–'),
    input('weight', 'decimal', '重量'), input('reps', 'numeric', '回数'), tick);
  return row;
}

/* ---------- 種目の選択 ---------- */

function openPicker(excluded, onPick) {
  const dialog = $('picker');
  let query = '';
  let part = '';
  const results = h('ul', { className: 'list' });
  const choose = id => { dialog.close(); onPick(id); };
  const update = () => {
    const q = query.normalize('NFKC').trim().toLowerCase();
    const hits = S.exercises(state).filter(e =>
      !excluded.includes(e.id) && (!part || e.part === part) && e.name.normalize('NFKC').toLowerCase().includes(q));
    results.replaceChildren(...hits.map(e => h('li', null,
      h('button', { type: 'button', className: 'pick', onclick: () => choose(e.id) },
        h('span', null, e.name), h('span', { className: 'sub' }, e.part)))));
    if (!hits.length) results.append(h('li', { className: 'sub' }, '見つかりません。下の欄から新しい種目を追加できます。'));
  };
  const options = () => S.PARTS.map(p => h('option', { value: p }, p));
  const name = h('input', { type: 'text', maxLength: 40, required: true });
  const newPart = h('select', null, options());
  const bw = h('input', { type: 'checkbox' });
  dialog.replaceChildren(
    h('div', { className: 'row' }, h('h2', { className: 'grow' }, '種目を選ぶ'), button('閉じる', () => dialog.close(), 'plain')),
    h('div', { className: 'find' },
      h('label', { className: 'field' }, '種目名で探す', h('input', { type: 'search', oninput: e => { query = e.target.value; update(); } })),
      h('label', { className: 'field' }, '部位', h('select', { onchange: e => { part = e.target.value; update(); } }, h('option', { value: '' }, 'すべて'), options()))),
    results,
    h('h2', { className: 'section' }, '新しい種目を追加'),
    h('form', {
      onsubmit: e => {
        e.preventDefault();
        const n = name.value.trim();
        if (!n) return toast('種目名を入力してください');
        if (S.exercises(state).some(x => x.name === n)) { alert('同じ名前の種目があります'); return; }
        const ex = { id: S.uid(), name: n, part: newPart.value, bw: bw.checked };
        state.custom.push(ex);
        save();
        choose(ex.id);
      },
    },
    h('label', { className: 'field' }, '種目名', name),
    h('label', { className: 'field' }, '部位', newPart),
    h('label', { className: 'check' }, bw, '自重種目（重量の入力を省略できる）'),
    h('button', { type: 'submit', className: 'main wide' }, '追加して選ぶ')));
  update();
  dialog.showModal();
  dialog.scrollTop = 0;
}

/* ---------- メニュー ---------- */

function templatesView() {
  if (draft) return templateEditor();
  const week = S.weekOf(state);
  return [
    header('メニュー', hasProgram() && h('p', null, `4日メニューは${week}週目の内容です`)),
    state.templates.length ? null : h('p', { className: 'sub' }, 'よく行う種目の組み合わせを登録すると、1タップで始められます。'),
    state.templates.map(t => h('section', { className: 'card' },
      h('div', { className: 'row' },
        h('h2', { className: 'grow' }, t.name),
        button('編集', () => { draft = structuredClone(t); render(); scrollTo(0, 0); }, 'small', { 'aria-label': `${t.name}を編集` })),
      h('ul', { className: 'items' }, t.items.map(i => S.planFor(i, week)).filter(Boolean).map(p => planLine(p, 'li'))))),
    button('メニューを作る', () => { draft = { id: null, name: '', items: [] }; render(); scrollTo(0, 0); }, 'main wide'),
  ];
}

function setsRow(goal, name, id) {
  return h('div', { className: 'row' },
    button('−', () => { goal.sets--; render(); }, '', { id: `minus-${id}`, disabled: goal.sets <= 1, 'aria-label': `${name}のセットを減らす` }),
    h('span', { className: 'num count' }, `${goal.sets}セット`),
    button('+', () => { goal.sets++; render(); }, '', { id: `plus-${id}`, disabled: goal.sets >= 20, 'aria-label': `${name}のセットを増やす` }));
}

function goalRow(goal, label) {
  const input = (key, text) => h('input', {
    type: 'text', inputMode: 'numeric', autocomplete: 'off', maxLength: 4, className: 'num', value: String(goal[key] ?? ''),
    'aria-label': `${label} 目標回数の${text}`, oninput: e => { goal[key] = e.target.value; },
  });
  return h('div', { className: 'row goal-edit' },
    h('span', null, `目標${goal.how ? `（${goal.how}）` : ''}`), input('min', '下限'), '〜', input('max', '上限'), '回');
}

/** 編集中の目標回数を数値に直す。不正な種目があればその名前を返す。 */
function settleGoals(items) {
  for (const item of items) {
    for (const goal of item.early === undefined ? [item] : [item.early, item.late].filter(Boolean)) {
      const parsed = S.parseGoal(goal.min, goal.max);
      if (!parsed) return exName(item.exerciseId);
      Object.assign(goal, parsed);
    }
  }
  return null;
}

function templateEditor() {
  const move = (i, d) => { const [x] = draft.items.splice(i, 1); draft.items.splice(i + d, 0, x); render(); };
  return [
    header(draft.id ? 'メニューを編集' : 'メニューを作る'),
    h('label', { className: 'field' }, 'メニュー名',
      h('input', { type: 'text', id: 'draft-name', maxLength: 40, value: draft.name, placeholder: '例: 胸の日', oninput: e => { draft.name = e.target.value; } })),
    draft.items.map((item, i) => {
      const name = exName(item.exerciseId);
      return h('section', { className: 'card' },
        h('div', { className: 'row' },
          h('h2', { className: 'grow' }, name),
          button(icon('up'), () => move(i, -1), '', { disabled: i === 0, 'aria-label': `${name}を上へ` }),
          button(icon('down'), () => move(i, 1), '', { disabled: i === draft.items.length - 1, 'aria-label': `${name}を下へ` })),
        item.early === undefined
          ? [setsRow(item, name, item.exerciseId), goalRow(item, name)]
          : [
            h('h3', null, '1〜4週目'),
            item.early ? [h('p', { className: 'sub' }, '1〜2週目は2セット、3〜4週目は3セット'), goalRow(item.early, `${name} 1〜4週目`)] : h('p', { className: 'sub' }, '行わない'),
            h('h3', null, '5週目から'),
            item.late ? [setsRow(item.late, name, item.exerciseId), goalRow(item.late, `${name} 5週目から`)] : h('p', { className: 'sub' }, '行わない'),
          ],
        button('種目を外す', () => { draft.items.splice(i, 1); render(); }, 'plain danger', { 'aria-label': `種目を外す: ${name}` }));
    }),
    button('種目を追加', () => openPicker(draft.items.map(i => i.exerciseId), exerciseId => {
      draft.items.push({ exerciseId, sets: 3 }); render();
    }), 'wide'),
    button('保存', () => {
      draft.name = draft.name.trim();
      if (!draft.name) { toast('メニュー名を入力してください'); $('draft-name').focus(); return; }
      if (!draft.items.length) return toast('種目を1つ以上追加してください');
      const wrong = settleGoals(draft.items);
      if (wrong) return toast(`${wrong}の目標回数は、下限と上限を両方入力してください（下限≦上限）`);
      const i = state.templates.findIndex(t => t.id === draft.id);
      if (i >= 0) state.templates[i] = draft; else state.templates.push({ ...draft, id: S.uid() });
      draft = null; commit('メニューを保存しました');
    }, 'main wide'),
    button('保存せずに戻る', () => { draft = null; render(); }, 'wide'),
    draft.id && button('このメニューを削除', () => {
      if (!confirm(`「${draft.name}」を削除しますか？ トレーニングの記録は残ります。`)) return;
      commitWithUndo('メニューを削除しました', () => {
        state.templates = state.templates.filter(t => t.id !== draft.id);
        draft = null;
      });
    }, 'plain danger wide'),
  ];
}

/* ---------- 履歴 ---------- */

function historyView() {
  return [
    header('履歴'),
    state.workouts.length ? null : h('p', { className: 'sub' }, 'まだ記録がありません。トレーニングを終了すると、ここに残ります。'),
    state.workouts.slice(0, historyCount).map((w, i) => [monthText(w.startedAt) !== monthText(state.workouts[i - 1]?.startedAt) && h('h2', { className: 'section' }, monthText(w.startedAt)), h('section', { className: 'card past' },
      h('h3', null, h('span', { className: 'num' }, shortDate(w.startedAt)),
        !w.name.startsWith(weekdayText(w.startedAt)) && weekdayText(w.startedAt), w.name), // 「月 上半身A」のように曜日で始まる名前には重ねない
      h('dl', { className: 'items' }, w.entries.map(e => {
        const ex = S.findExercise(state, e.exerciseId);
        return h('div', null, h('dt', null, ex.name), h('dd', { className: 'num fig' }, fig(S.formatSets(e.sets, ex.bw))));
      })),
      h('div', { className: 'row' },
        button('編集', () => {
          if (state.active) return toast('入力中のトレーニングを終えてから編集してください');
          S.editWorkout(state, w.id); resetSession(); tab = 'record'; commit(); scrollTo(0, 0);
        }, 'small', { 'aria-label': `${dateText(w.startedAt)}の記録を編集` }),
        button('削除', () => {
          if (state.active?.editingId === w.id) return toast('編集中の記録は削除できません');
          if (!confirm(`${dateText(w.startedAt)}の記録を削除しますか？`)) return;
          commitWithUndo('記録を削除しました', () => { state.workouts = state.workouts.filter(x => x.id !== w.id); });
        }, 'small danger', { 'aria-label': `${dateText(w.startedAt)}の記録を削除` })))]),
    state.workouts.length > historyCount && button(`さらに表示（残り${state.workouts.length - historyCount}件）`, () => { historyCount += HISTORY_PAGE; render(); }, 'wide'),
  ];
}

/* ---------- 設定 ---------- */

function exportData() {
  const d = new Date();
  state.lastExportAt = d.toISOString();
  const stamp = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const file = new File([JSON.stringify(state, null, 2)], `workout-${stamp}.json`, { type: 'application/json' });
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  // 保存画面で取り消されたかどうかはアプリから分からないので、利用者に確認を促す
  commit('ファイルが保存されたか確認してください');
}

async function importData(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let next;
  try {
    next = S.validate(JSON.parse(await file.text()));
  } catch (err) {
    return toast(err instanceof SyntaxError ? 'このファイルは読み込めません' : err.message);
  }
  if (!confirm(`今の記録${state.workouts.length}件を、ファイルの${next.workouts.length}件に置き換えますか？`)) return;
  commitWithUndo('バックアップを読み込みました', () => {
    state = { ...next, lastExportAt: new Date().toISOString() }; // 読み込んだ内容はファイルに残っている
    draft = null;
    resetSession();
  });
}

function settingsView() {
  const missing = S.missingDays(state);
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importData });
  return [
    header('設定'),
    updateNotice(),
    h('section', { className: 'card' },
      h('h2', null, 'バックアップ'),
      h('p', { className: 'sub' }, '記録はこの端末のブラウザにだけ保存されます。機種変更やブラウザのデータ削除で消えるため、定期的に書き出してください。'),
      h('p', { className: 'sub' }, `最後の書き出し: ${state.lastExportAt ? dateText(state.lastExportAt) : '記録なし'}`),
      button('書き出す', exportData, 'main wide'),
      file, button('ファイルから読み込む', () => file.click(), 'wide')),
    h('section', { className: 'card' },
      h('h2', null, '4日メニューの開始日'),
      h('p', { className: 'sub' }, state.program.start
        ? `今日は${S.weekOf(state)}週目です。トレーニングした週だけを数えるので、休んだ週の分は進みません。1〜4週目と5週目からで、種目・セット数・回数が変わります。`
        : '未設定のため、1週目として表示しています。'),
      h('label', { className: 'field' }, '開始日',
        h('input', { type: 'date', id: 'start-date', value: state.program.start ?? '', onchange: e => setStart(e.target.value) })),
      missing.length > 0 && button(`消した日を入れ直す（${missing.map(t => t.name).join('、')}）`, () => {
        commitWithUndo('メニューを入れ直しました', () => { state.templates.unshift(...missing); });
      }, 'wide')),
    h('section', { className: 'card' },
      h('h2', null, 'ダンベルの刻み'),
      h('p', { className: 'sub' }, 'ダンベルの全種目に使います。違う刻みの種目は、記録中の「その他の変更」で個別に変えられます。'),
      dbStepSelect()),
    'wakeLock' in navigator && h('section', { className: 'card' },
      h('h2', null, '記録中の画面'),
      h('label', { className: 'check' },
        h('input', { type: 'checkbox', id: 'keep-awake', checked: state.keepAwake, onchange: e => { state.keepAwake = e.target.checked; commit(); } }),
        '記録中は画面を消さない（電池の減りは早くなります）')),
    h('section', { className: 'card' },
      h('h2', null, '追加した種目'),
      state.custom.length
        ? h('ul', { className: 'list' }, state.custom.map(ex => h('li', { className: 'row' },
          h('span', { className: 'grow' }, ex.name),
          button('名前を変更', () => {
            const n = prompt('種目名', ex.name)?.trim().slice(0, 40);
            if (!n || n === ex.name) return;
            if (S.exercises(state).some(x => x.name === n)) return toast('同じ名前の種目があります');
            ex.name = n; commit();
          }, 'plain', { 'aria-label': `${ex.name}の名前を変更` }),
          button('削除', () => {
            if (S.isExerciseUsed(state, ex.id) || draft?.items.some(i => i.exerciseId === ex.id)) return toast('記録かメニューで使っているため削除できません');
            if (!confirm(`「${ex.name}」を削除しますか？`)) return;
            state.custom = state.custom.filter(x => x !== ex); delete state.steps[ex.id]; commit();
          }, 'plain danger', { 'aria-label': `${ex.name}を削除` }))))
        : h('p', { className: 'sub' }, '種目を選ぶ画面で追加した種目が、ここに表示されます。')),
  ];
}

/* ---------- 描画 ---------- */

const VIEWS = {
  record: ['記録', recordView], templates: ['メニュー', templatesView],
  history: ['履歴', historyView], settings: ['設定', settingsView],
};

function render() {
  const focused = document.activeElement?.id;
  $('view').className = tab === 'record' && state.active ? 'session' : '';
  $('view').replaceChildren(...VIEWS[tab][1]().flat(Infinity).filter(Boolean));
  $('tabs').replaceChildren(...Object.entries(VIEWS).map(([key, [label]]) =>
    button([icon(key), label], () => { tab = key; historyCount = HISTORY_PAGE; render(); scrollTo(0, 0); }, '', { id: `tab-${key}`, ...(tab === key && { 'aria-current': 'page' }) })));
  renderDock();
  justDone = null;
  shownDay = S.dayText(new Date());
  keepAwake();
  if (focused) $(focused)?.focus({ preventScroll: true });
}

/** 記録中だけ画面が消えないようにする。対応していない端末では何もしない。 */
let wakeLock = null;
let asking = false;
async function keepAwake() {
  const wanted = () => state.keepAwake && state.active && tab === 'record' && !document.hidden;
  if (!('wakeLock' in navigator) || asking) return;
  if (!wanted()) { wakeLock?.release(); wakeLock = null; return; }
  if (wakeLock && !wakeLock.released) return;
  asking = true;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch { /* 省電力中などは断られる */ }
  asking = false;
  if (!wanted()) { wakeLock?.release(); wakeLock = null; }
}

/** 別の画面で変更されていたら、古い内容で上書きしないよう読み直す。 */
function reread() {
  const raw = localStorage.getItem(S.KEY);
  if (raw === lastSaved) return false;
  $('picker').close();
  draft = null;
  resetSession();
  state = load();
  render();
  return true;
}
addEventListener('storage', e => { if (e.key === S.KEY || e.key === null) reread(); });

// スマホでは開いたまま何日も残るので、戻ってきたときに日付と新しい版を確かめる
let registration = null;
document.addEventListener('visibilitychange', () => {
  keepAwake();
  if (document.hidden) return;
  registration?.update().catch(() => {});
  tickClock();
  if (!reread() && shownDay !== S.dayText(new Date()) && !draft && !$('picker').open) render();
});

render();
setInterval(tickClock, 15000);
if (migrated) save(); // 旧形式から補った値を、読み直すたびに変えないよう確定する
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker;
  let installed = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!installed) { installed = true; return; } // 初回の保存は更新ではない
    updated = true;
    if (!state.active && !draft && !$('picker').open) render();
  });
  sw.register('sw.js').then(r => { registration = r; }).catch(console.error);
}
