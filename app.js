import * as S from './store.js';

const $ = id => document.getElementById(id);
let state = load();
let tab = 'record';
let draft = null; // 編集中のメニュー

/* ---------- 保存 ---------- */

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(S.KEY);
    return raw ? S.validate(JSON.parse(raw)) : S.initialState();
  } catch (err) {
    console.error(err);
    // 読めないデータを上書きして失わないよう、別名で退避してから初期状態で始める
    try { if (raw) localStorage.setItem(`${S.KEY}-broken-${Date.now()}`, raw); } catch { /* 容量不足 */ }
    setTimeout(() => toast('保存データを読み込めませんでした。設定からバックアップを読み込んでください'));
    return S.initialState();
  }
}

function save() {
  try {
    localStorage.setItem(S.KEY, JSON.stringify(state));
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
  else if (ok) $('toast').classList.remove('show'); // 解決済みの注意を残さない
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

const header = (title, ...rest) => h('header', { className: 'top' }, h('h1', null, title), rest);

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4000);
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

function recordView() {
  if (state.active) return sessionView();
  const start = t => { S.startWorkout(state, t); resetSession(); commit(); scrollTo(0, 0); };
  const pick = S.longestAgo(state);
  return [
    header('今日のトレーニング', weekStrip()),
    S.backupDue(state) && h('section', { className: 'card notice' },
      h('h2', null, `記録を${S.BACKUP_DAYS}日以上書き出していません`),
      h('p', { className: 'sub' }, '端末の故障や機種変更に備えて、ファイルに保存してください。'),
      button('書き出す', exportData, 'main')),
    state.templates.map(t => {
      const last = S.lastDone(state, t.name);
      return button([
        h('span', { className: 'grow' },
          h('strong', null, t.name),
          h('span', { className: 'when' }, last ? `前回 ${shortDate(last)}（${agoText(last)}）${t === pick ? '・久しぶり' : ''}` : 'まだ記録なし'),
          h('span', { className: 'sub' }, t.items.map(i => exName(i.exerciseId)).join('、'))),
        h('span', { className: 'go' }, '始める'),
      ], () => start(t), `card menu ${t === pick ? 'pick' : ''}`, { 'aria-label': `${t.name}を始める` });
    }),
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
      h('p', null, `${a.editingId ? `${dateText(a.startedAt)}を編集中・` : ''}${done}/${total}セット完了`),
      h('div', { className: 'segments', 'aria-hidden': 'true' },
        a.entries.map(e => h('span', null, e.sets.map(s => h('i', { className: s.done ? 'on' : '' }))))),
      button(a.editingId ? '保存' : '終了', finish, 'end')),
    a.entries.map(e => entryCard(e, e === open)),
    button('種目を追加', () => openPicker(a.entries.map(e => e.exerciseId), id => {
      S.addEntry(state, id); openId = id; commit(); showOpenCard();
    }), 'wide'),
    button(a.editingId ? '編集をやめる' : '記録せずにやめる', () => {
      const touched = a.entries.some(e => e.sets.some(s => s.done || s.weight || s.reps));
      if (touched && !confirm(a.editingId ? '変更を捨てて、元の記録に戻しますか？' : '入力した内容を捨てますか？')) return;
      state.active = null; resetSession(); commit();
    }, 'plain danger wide'),
  ];
}

function finish() {
  const a = state.active;
  const { done, total } = S.countSets(a);
  if (!done) return toast('セットを1つ以上完了すると保存できます');
  if (done < total && !confirm(`完了していない${total - done}セットは保存されません。終了しますか？`)) return;
  const edited = !!a.editingId;
  S.finishWorkout(state);
  resetSession();
  tab = 'history';
  commit(edited ? '記録を更新しました' : '記録を保存しました');
  scrollTo(0, 0);
}

function showOpenCard() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelector('.entry.open')?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
}

/** 入力値か候補の値でセットを完了にする。足りなければ、その欄に移る。 */
function completeSet(entry, i) {
  const ex = S.findExercise(state, entry.exerciseId);
  const set = entry.sets[i];
  const r = S.resolveSet(set, S.suggestion(entry, i, S.previous(state, ex.id)), ex.bw);
  if (r.error) {
    if (openEntry() !== entry) { openId = ex.id; render(); }
    $(`${ex.id}-${i}-${r.field}`).focus();
    return toast(r.error);
  }
  Object.assign(set, { weight: String(r.weight), reps: String(r.reps), done: true });
  justDone = set;
  // この種目が終わったら、次の種目を開く
  const next = entry.sets.every(s => s.done) && S.nextSet(state.active, null);
  if (next) openId = next.entry.exerciseId;
  commit();
  if (next) showOpenCard();
}

/** 親指の届く画面下に、次にやるセットと完了ボタンを置く。 */
function renderDock() {
  const dock = $('dock');
  dock.hidden = !(tab === 'record' && state.active?.entries.length);
  document.body.classList.toggle('docked', !dock.hidden);
  if (dock.hidden) return dock.replaceChildren();
  const next = S.nextSet(state.active, openEntry()?.exerciseId);
  if (!next) {
    dock.replaceChildren(
      h('div', { className: 'grow' }, h('strong', null, '全セット完了')),
      button(state.active.editingId ? '保存' : '終了', finish, 'do', { id: 'dock-end', 'aria-label': state.active.editingId ? '記録を保存する' : 'トレーニングを終了する' }));
    return;
  }
  const { entry, index } = next;
  const ex = S.findExercise(state, entry.exerciseId);
  const r = S.resolveSet(entry.sets[index], S.suggestion(entry, index, S.previous(state, ex.id)), ex.bw);
  const where = `${ex.name} ${index + 1}セット目`;
  dock.replaceChildren(
    h('div', { className: 'grow' },
      h('div', { className: 'where' }, where),
      h('strong', { className: r.error ? '' : 'num' }, r.error ? '重量と回数を入力' : S.formatSet(r, ex.bw).replace('×', ' × '))),
    button(r.error ? '入力' : [icon('check'), '完了'], e => {
      if (e.timeStamp - dockedAt < 500) return; // 二度押しで次のセットまで完了にしない
      dockedAt = e.timeStamp;
      completeSet(entry, index);
    }, 'do', { id: 'dock-do', 'aria-label': `${r.error ? '入力' : '完了'}: ${where}` }));
}

function entryCard(entry, open) {
  const ex = S.findExercise(state, entry.exerciseId);
  const prev = S.previous(state, entry.exerciseId);
  const finished = entry.sets.every(s => s.done);
  const doneSets = entry.sets.filter(s => s.done).map(s => ({ weight: S.parseNum(s.weight), reps: S.parseNum(s.reps) }));
  const summary = doneSets.length ? S.formatSets(doneSets, ex.bw)
    : `${entry.sets.length}セット${prev ? `・前回 ${S.formatSets(prev.sets, ex.bw)}` : ''}`;
  return h('section', { className: `card entry ${open ? 'open' : ''} ${finished ? 'finished' : ''}` },
    h('h2', null, button([
      finished && icon('check'),
      h('span', { className: 'grow' }, h('span', { className: 'name' }, ex.name),
        open ? prev && h('span', { className: 'sub' }, `前回 ${shortDate(prev.startedAt)}`) : h('span', { className: 'sub num' }, summary)),
      icon('chevron'),
    ], () => { openId = open ? null : ex.id; commit(); if (!open) showOpenCard(); }, 'fold', { id: `${ex.id}-fold`, 'aria-expanded': String(open) })),
    open && [
      h('div', { className: 'set head', 'aria-hidden': 'true' }, ['', '前回', ex.bw ? '追加kg' : 'kg', '回', '完了'].map(t => h('span', null, t))),
      entry.sets.map((set, i) => setRow(entry, set, i, ex, prev)),
      stepper(entry, ex, prev),
    ]);
}

function stepper(entry, ex, prev) {
  const step = S.stepOf(state, ex.id);
  const disabled = entry.sets.every(s => s.done);
  const more = moreId === ex.id;
  const shift = (sign, mark, word) => button(`${mark}${step}`, () => {
    S.shiftWeights(entry, prev, sign * step); commit();
  }, 'num', { id: `${ex.id}-${word}`, disabled, 'aria-label': `${ex.name}の残りのセットを${step}kg${word}` });
  return [
    h('div', { className: 'stepper', role: 'group', 'aria-label': `${ex.name}の重量の調整` },
      h('span', null, '残りのセットの重量'), shift(-1, '−', '下げる'), shift(1, '+', '上げる')),
    h('div', { className: 'row between' },
      button('セットを追加', () => { entry.sets.push({ weight: '', reps: '', done: false }); openId = ex.id; commit(); }, 'plain'),
      button(['その他の変更', icon('chevron')], () => { moreId = more ? null : ex.id; render(); }, 'plain more', { id: `${ex.id}-more`, 'aria-expanded': String(more) })),
    more && h('div', { className: 'extra' },
      h('label', { className: 'row between' }, '重量の刻み',
        h('select', {
          id: `${ex.id}-step`, 'aria-label': `${ex.name}の重量の刻み`,
          onchange: e => { state.steps[ex.id] = Number(e.target.value); commit(); },
        }, S.STEPS.map(n => h('option', { value: String(n), selected: n === step }, `${n}kg`)))),
      h('div', { className: 'row' },
        button('セットを削除', () => {
          const last = entry.sets.at(-1);
          if ((last.done || last.weight || last.reps) && !confirm('入力済みのセットを削除しますか？')) return;
          entry.sets.pop(); openId = ex.id; commit();
        }, 'danger', { disabled: entry.sets.length < 2 }),
        button('種目を外す', () => {
          if (entry.sets.some(s => s.done || s.weight || s.reps) && !confirm(`${ex.name}の入力を捨てて外しますか？`)) return;
          state.active.entries = state.active.entries.filter(e => e !== entry);
          openId = undefined; moreId = null; commit();
        }, 'danger', { 'aria-label': `${ex.name}を外す` }))),
  ];
}

function setRow(entry, set, i, ex, prev) {
  const suggested = S.suggestion(entry, i, prev);
  const label = `${ex.name} ${i + 1}セット目`;
  const key = `${ex.id}-${i}`;
  const isNext = S.nextSet(state.active, ex.id)?.index === i && !set.done;
  const input = (field, inputMode, text) => h('input', {
    type: 'text', inputMode, autocomplete: 'off', maxLength: 7, id: `${key}-${field}`, className: 'num',
    value: set[field], 'aria-label': `${label} ${text}`,
    placeholder: suggested ? String(suggested[field]) : '',
    oninput: e => {
      set[field] = e.target.value;
      // 完了後に消したり不正な値にした場合は、完了を取り消す
      if (set.done && S.resolveSet(set, null, false).error) {
        set.done = false;
        tick.setAttribute('aria-pressed', 'false');
        row.classList.remove('done');
      }
      save();
      renderDock();
    },
  });
  const tick = button(icon('check'), () => {
    if (!set.done) return completeSet(entry, i);
    set.done = false;
    openId = ex.id;
    commit();
  }, `tick ${set === justDone ? 'just' : ''}`, { id: `${key}-tick`, 'aria-pressed': String(set.done), 'aria-label': `${label} 完了` });
  const before = prev?.sets[i];
  const row = h('div', { className: `set ${set.done ? 'done' : ''} ${isNext ? 'next' : ''}` },
    h('span', { className: 'num' }, String(i + 1)),
    h('span', { className: 'num prev' }, before ? S.formatSet(before, ex.bw).replace('kg', '').replace('×', '\u200b×') : '–'),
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
    h('label', { className: 'field' }, '種目名で探す', h('input', { type: 'search', oninput: e => { query = e.target.value; update(); } })),
    h('label', { className: 'field' }, '部位', h('select', { onchange: e => { part = e.target.value; update(); } }, h('option', { value: '' }, 'すべて'), options())),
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
  return [
    header('メニュー'),
    state.templates.length ? null : h('p', { className: 'sub' }, 'よく行う種目の組み合わせを登録すると、1タップで始められます。'),
    state.templates.map(t => h('section', { className: 'card row' },
      h('div', { className: 'grow' },
        h('h2', null, t.name),
        h('ul', { className: 'items' }, t.items.map(i => h('li', null, h('span', null, exName(i.exerciseId)), h('span', { className: 'num' }, `${i.sets}セット`))))),
      button('編集', () => { draft = structuredClone(t); render(); scrollTo(0, 0); }, '', { 'aria-label': `${t.name}を編集` }))),
    button('メニューを作る', () => { draft = { id: null, name: '', items: [] }; render(); scrollTo(0, 0); }, 'main wide'),
  ];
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
        h('div', { className: 'row' },
          button('−', () => { item.sets--; render(); }, '', { id: `minus-${item.exerciseId}`, disabled: item.sets <= 1, 'aria-label': `${name}のセットを減らす` }),
          h('span', { className: 'num count' }, `${item.sets}セット`),
          button('＋', () => { item.sets++; render(); }, '', { id: `plus-${item.exerciseId}`, disabled: item.sets >= 20, 'aria-label': `${name}のセットを増やす` }),
          h('span', { className: 'grow' }),
          button('外す', () => { draft.items.splice(i, 1); render(); }, 'plain', { 'aria-label': `${name}を外す` })));
    }),
    button('種目を追加', () => openPicker(draft.items.map(i => i.exerciseId), exerciseId => {
      draft.items.push({ exerciseId, sets: 3 }); render();
    }), 'wide'),
    button('保存', () => {
      draft.name = draft.name.trim();
      if (!draft.name) { toast('メニュー名を入力してください'); $('draft-name').focus(); return; }
      if (!draft.items.length) return toast('種目を1つ以上追加してください');
      const i = state.templates.findIndex(t => t.id === draft.id);
      if (i >= 0) state.templates[i] = draft; else state.templates.push({ ...draft, id: S.uid() });
      draft = null; commit('メニューを保存しました');
    }, 'main wide'),
    button('保存せずに戻る', () => { draft = null; render(); }, 'wide'),
    draft.id && button('このメニューを削除', () => {
      if (!confirm(`「${draft.name}」を削除しますか？ トレーニングの記録は残ります。`)) return;
      state.templates = state.templates.filter(t => t.id !== draft.id);
      draft = null; commit('メニューを削除しました');
    }, 'plain danger wide'),
  ];
}

/* ---------- 履歴 ---------- */

function historyView() {
  return [
    header('履歴'),
    state.workouts.length ? null : h('p', { className: 'sub' }, 'まだ記録がありません。トレーニングを終了すると、ここに残ります。'),
    state.workouts.map((w, i) => [monthText(w.startedAt) !== monthText(state.workouts[i - 1]?.startedAt) && h('h2', { className: 'section' }, monthText(w.startedAt)), h('section', { className: 'card past' },
      h('h3', null, h('span', { className: 'num' }, shortDate(w.startedAt)), ` ${weekdayText(w.startedAt)}`, w.name && h('span', { className: 'sub' }, w.name)),
      h('dl', { className: 'log' }, w.entries.flatMap(e => {
        const ex = S.findExercise(state, e.exerciseId);
        return [h('dt', null, ex.name), h('dd', { className: 'num' }, S.formatSets(e.sets, ex.bw))];
      })),
      h('div', { className: 'row' },
        button('編集', () => {
          if (state.active) return toast('入力中のトレーニングを終えてから編集してください');
          S.editWorkout(state, w.id); resetSession(); tab = 'record'; commit(); scrollTo(0, 0);
        }, 'plain', { 'aria-label': `${dateText(w.startedAt)}の記録を編集` }),
        button('削除', () => {
          if (state.active?.editingId === w.id) return toast('編集中の記録は削除できません');
          if (!confirm(`${dateText(w.startedAt)}の記録を削除しますか？ 元に戻せません。`)) return;
          state.workouts = state.workouts.filter(x => x.id !== w.id);
          commit('記録を削除しました');
        }, 'plain danger', { 'aria-label': `${dateText(w.startedAt)}の記録を削除` })))]),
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
  const old = state;
  state = { ...next, lastExportAt: new Date().toISOString() }; // 読み込んだ内容はファイルに残っている
  draft = null;
  resetSession();
  if (!save()) { state = old; return; }
  render();
  toast('バックアップを読み込みました');
}

function settingsView() {
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importData });
  return [
    header('設定'),
    h('section', { className: 'card' },
      h('h2', null, 'バックアップ'),
      h('p', { className: 'sub' }, '記録はこの端末のブラウザにだけ保存されます。機種変更やブラウザのデータ削除で消えるため、定期的に書き出してください。'),
      h('p', { className: 'sub' }, `最後の書き出し: ${state.lastExportAt ? dateText(state.lastExportAt) : '記録なし'}`),
      button('書き出す', exportData, 'main wide'),
      button('ファイルから読み込む', () => file.click(), 'wide'), file),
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
    button([icon(key), label], () => { tab = key; render(); scrollTo(0, 0); }, '', { id: `tab-${key}`, ...(tab === key && { 'aria-current': 'page' }) })));
  renderDock();
  justDone = null;
  if (focused) $(focused)?.focus({ preventScroll: true });
}

// 別のタブで変更されたら、古い内容で上書きしないよう読み直す
addEventListener('storage', e => {
  if (e.key !== S.KEY && e.key !== null) return;
  $('picker').close();
  draft = null;
  resetSession();
  state = load();
  render();
});

render();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
