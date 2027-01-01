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
}

/* ---------- 部品 ---------- */

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return el;
}
const button = (label, onclick, className = '', props = {}) =>
  h('button', { type: 'button', className, onclick, ...props }, label);

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4000);
}

const dateText = iso => new Date(iso).toLocaleDateString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' });
const shortDate = iso => new Date(iso).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' });
const exName = id => S.findExercise(state, id).name;

/* ---------- 記録 ---------- */

function recordView() {
  if (state.active) return sessionView();
  const start = t => { S.startWorkout(state, t); commit(); scrollTo(0, 0); };
  return [
    h('h1', null, '今日のトレーニング'),
    S.backupDue(state) && h('section', { className: 'card notice' },
      h('h2', null, `記録を${S.BACKUP_DAYS}日以上書き出していません`),
      h('p', { className: 'sub' }, '端末の故障や機種変更に備えて、ファイルに保存してください。'),
      button('書き出す', exportData, 'main')),
    state.templates.map(t => h('section', { className: 'card row' },
      h('div', { className: 'grow' },
        h('h2', null, t.name),
        h('div', { className: 'sub' }, t.items.map(i => exName(i.exerciseId)).join('、'))),
      button('始める', () => start(t), 'main', { 'aria-label': `${t.name}を始める` }))),
    button('メニューなしで始める', () => start(null), 'wide'),
  ];
}

function sessionView() {
  const a = state.active;
  const { done, total } = S.countSets(a);
  return [
    h('div', { className: 'bar row' },
      h('div', { className: 'grow' },
        h('h1', null, a.name || 'トレーニング'),
        h('div', { className: 'sub' }, `${a.editingId ? `${dateText(a.startedAt)}を編集中・` : ''}${done}/${total}セット完了`)),
      button(a.editingId ? '保存' : '終了', finish, 'main')),
    a.entries.map(entryCard),
    button('種目を追加', () => openPicker(a.entries.map(e => e.exerciseId), id => {
      S.addEntry(state, id); commit();
    }), 'wide'),
    button(a.editingId ? '編集をやめる' : '記録せずにやめる', () => {
      if (!confirm(a.editingId ? '変更を捨てて、元の記録に戻しますか？' : '入力した内容を捨てますか？')) return;
      state.active = null; commit();
    }, 'plain danger wide'),
  ];
}

function finish() {
  const a = state.active;
  const { done, total } = S.countSets(a);
  if (!done) return toast('終わったセットの✓を押すと保存できます');
  if (done < total && !confirm(`✓のない${total - done}セットは保存されません。終了しますか？`)) return;
  const edited = !!a.editingId;
  S.finishWorkout(state);
  tab = 'history';
  commit(edited ? '記録を更新しました' : '記録を保存しました');
  scrollTo(0, 0);
}

function entryCard(entry) {
  const ex = S.findExercise(state, entry.exerciseId);
  const prev = S.previous(state, entry.exerciseId);
  return h('section', { className: 'card' },
    h('div', { className: 'row' },
      h('h2', { className: 'grow' }, ex.name),
      button('外す', () => {
        if (entry.sets.some(s => s.done || s.weight || s.reps) && !confirm(`${ex.name}の入力を捨てて外しますか？`)) return;
        state.active.entries = state.active.entries.filter(e => e !== entry);
        commit();
      }, 'plain', { 'aria-label': `${ex.name}を外す` })),
    h('div', { className: 'sets' },
      ['', prev ? `前回 ${shortDate(prev.startedAt)}` : '前回', ex.bw ? '追加kg' : 'kg', '回', '完了'].map(t => h('div', { className: 'head' }, t)),
      entry.sets.flatMap((set, i) => setRow(entry, set, i, ex, prev))),
    stepper(entry, ex, prev),
    h('div', { className: 'row' },
      button('セットを追加', () => { entry.sets.push({ weight: '', reps: '', done: false }); commit(); }, 'plain'),
      button('セットを削除', () => {
        const last = entry.sets.at(-1);
        if ((last.done || last.weight || last.reps) && !confirm('入力済みのセットを削除しますか？')) return;
        entry.sets.pop(); commit();
      }, 'plain', { disabled: entry.sets.length < 2 })));
}

function stepper(entry, ex, prev) {
  const step = S.stepOf(state, ex.id);
  const disabled = entry.sets.every(s => s.done);
  const shift = (sign, mark, word) => button(`${mark}${step}`, () => {
    S.shiftWeights(entry, prev, sign * step); commit();
  }, '', { id: `${ex.id}-${word}`, disabled, 'aria-label': `${ex.name}の残りのセットを${step}kg${word}` });
  return h('div', { role: 'group', 'aria-label': `${ex.name}の重量の調整` },
    h('div', { className: 'sub' }, '残りのセットの重量をまとめて変更'),
    h('div', { className: 'stepper' },
      shift(-1, '−', '下げる'), shift(1, '＋', '上げる'),
      h('select', {
        id: `${ex.id}-step`, 'aria-label': `${ex.name}の重量の刻み`,
        onchange: e => { state.steps[ex.id] = Number(e.target.value); commit(); },
      }, S.STEPS.map(n => h('option', { value: String(n), selected: n === step }, `${n}kg刻み`)))));
}

function setRow(entry, set, i, ex, prev) {
  const suggested = S.suggestion(entry, i, prev);
  const label = `${ex.name} ${i + 1}セット目`;
  const key = `${ex.id}-${i}`;
  const input = (field, inputMode, text) => h('input', {
    type: 'text', inputMode, autocomplete: 'off', maxLength: 7, id: `${key}-${field}`,
    className: set.done ? 'done' : '', value: set[field], 'aria-label': `${label} ${text}`,
    placeholder: suggested ? String(suggested[field]) : '',
    oninput: e => {
      set[field] = e.target.value;
      // 完了後に消したり不正な値にした場合は、完了を取り消す
      if (set.done && S.resolveSet(set, null, false).error) {
        set.done = false;
        tick.setAttribute('aria-pressed', 'false');
        weight.className = reps.className = '';
      }
      save();
    },
  });
  const weight = input('weight', 'decimal', '重量');
  const reps = input('reps', 'numeric', '回数');
  const tick = button('✓', () => {
    if (set.done) {
      set.done = false;
    } else {
      const r = S.resolveSet(set, S.suggestion(entry, i, prev), ex.bw);
      if (r.error) { toast(r.error); (r.field === 'weight' ? weight : reps).focus(); return; }
      Object.assign(set, { weight: String(r.weight), reps: String(r.reps), done: true });
    }
    commit();
  }, 'tick', { id: `${key}-tick`, 'aria-pressed': String(set.done), 'aria-label': `${label} 完了` });
  return [
    h('div', { className: 'sub' }, String(i + 1)),
    h('div', { className: 'prev' }, prev?.sets[i] ? S.formatSet(prev.sets[i], ex.bw).replace('×', '\u200b×') : '–'),
    weight, reps, tick,
  ];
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
    h('h1', null, 'メニュー'),
    state.templates.length ? null : h('p', { className: 'sub' }, 'よく行う種目の組み合わせを登録すると、1タップで始められます。'),
    state.templates.map(t => h('section', { className: 'card row' },
      h('div', { className: 'grow' },
        h('h2', null, t.name),
        h('div', { className: 'sub' }, t.items.map(i => `${exName(i.exerciseId)} ${i.sets}セット`).join('、'))),
      button('編集', () => { draft = structuredClone(t); render(); scrollTo(0, 0); }, '', { 'aria-label': `${t.name}を編集` }))),
    button('メニューを作る', () => { draft = { id: null, name: '', items: [] }; render(); scrollTo(0, 0); }, 'main wide'),
  ];
}

function templateEditor() {
  const move = (i, d) => { const [x] = draft.items.splice(i, 1); draft.items.splice(i + d, 0, x); render(); };
  return [
    h('h1', null, draft.id ? 'メニューを編集' : 'メニューを作る'),
    h('label', { className: 'field' }, 'メニュー名',
      h('input', { type: 'text', id: 'draft-name', maxLength: 40, value: draft.name, placeholder: '例: 胸の日', oninput: e => { draft.name = e.target.value; } })),
    draft.items.map((item, i) => {
      const name = exName(item.exerciseId);
      return h('section', { className: 'card' },
        h('div', { className: 'row' },
          h('h2', { className: 'grow' }, name),
          button('↑', () => move(i, -1), '', { disabled: i === 0, 'aria-label': `${name}を上へ` }),
          button('↓', () => move(i, 1), '', { disabled: i === draft.items.length - 1, 'aria-label': `${name}を下へ` })),
        h('div', { className: 'row' },
          button('−', () => { item.sets--; render(); }, '', { id: `minus-${item.exerciseId}`, disabled: item.sets <= 1, 'aria-label': `${name}のセットを減らす` }),
          h('span', null, `${item.sets}セット`),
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
    h('h1', null, '履歴'),
    state.workouts.length ? null : h('p', { className: 'sub' }, 'まだ記録がありません。トレーニングを終了すると、ここに残ります。'),
    state.workouts.map(w => h('section', { className: 'card' },
      h('h2', null, dateText(w.startedAt)),
      w.name && h('div', { className: 'sub' }, w.name),
      h('dl', { className: 'log' }, w.entries.flatMap(e => {
        const ex = S.findExercise(state, e.exerciseId);
        return [h('dt', null, ex.name), h('dd', null, e.sets.map(s => S.formatSet(s, ex.bw)).join('　'))];
      })),
      h('div', { className: 'row' },
        button('編集', () => {
          if (state.active) return toast('入力中のトレーニングを終えてから編集してください');
          S.editWorkout(state, w.id); tab = 'record'; commit(); scrollTo(0, 0);
        }, 'plain', { 'aria-label': `${dateText(w.startedAt)}の記録を編集` }),
        button('削除', () => {
          if (state.active?.editingId === w.id) return toast('編集中の記録は削除できません');
          if (!confirm(`${dateText(w.startedAt)}の記録を削除しますか？ 元に戻せません。`)) return;
          state.workouts = state.workouts.filter(x => x.id !== w.id);
          commit('記録を削除しました');
        }, 'plain danger', { 'aria-label': `${dateText(w.startedAt)}の記録を削除` })))),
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
  if (!save()) { state = old; return; }
  render();
  toast('バックアップを読み込みました');
}

function settingsView() {
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importData });
  return [
    h('h1', null, '設定'),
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
    button(label, () => { tab = key; render(); scrollTo(0, 0); }, '', { id: `tab-${key}`, ...(tab === key && { 'aria-current': 'page' }) })));
  if (focused) $(focused)?.focus({ preventScroll: true });
}

// 別のタブで変更されたら、古い内容で上書きしないよう読み直す
addEventListener('storage', e => {
  if (e.key !== S.KEY && e.key !== null) return;
  $('picker').close();
  draft = null;
  state = load();
  render();
});

render();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
