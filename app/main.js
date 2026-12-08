// Тренажёр «Технология судоремонта»: экраны, тренировки, статистика.
// Маршруты: #/ главная · #/run текущая тренировка · #/summary итог · #/list все вопросы · #/stats прогресс
//           #/q/12 вопрос 12 · #/t/3 задача 3 (новые числа)
import { md, esc } from './md.js';
import * as store from './store.js';
import { PROVIDERS, loadAI, saveAI, clearAI, aiReady, resolveModel, gradeTheory, testConnection } from './llm.js';
import { speechSupported, startDictation, stopDictation } from './voice.js';
import { scoreAnswer } from '../src/rubric.js';
import { generateTask, checkAnswer, methodOptions, solveTask, TASK_TITLES } from '../src/practical.js';

const TOPICS = [
  { name: 'Организация эксплуатации и ремонта', q: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  { name: 'Отказы и коррозия', q: [11, 12, 13] },
  { name: 'Непроницаемость и дефектация', q: [14, 15, 16, 17, 18, 19, 20] },
  { name: 'Восстановление деталей', q: [21, 22, 23, 24] },
  { name: 'Дефекты и нормы износа корпуса', q: [25, 26, 27, 28] },
  { name: 'Ремонт корпуса', q: [29, 30, 31, 32] },
  { name: 'Защита от коррозии и консервация', q: [33, 34, 35] },
  { name: 'Практические задачи', t: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
];
const THEORY_IDS = TOPICS.flatMap((t) => t.q || []);
const TASK_IDS = TOPICS.flatMap((t) => t.t || []);
const topicOf = (id) => TOPICS.find((t) => t.q?.includes(id))?.name;

const VRR_FIELDS = [
  ['structure', 'Конструкция, район', 'Наружная обшивка, борт ЛБ, пояс …, шп. …–…'],
  ['material', 'Материал, толщина', 'Марка стали (сплава), t = … мм'],
  ['defect', 'Дефект и результаты замеров', 'Вид дефекта, размеры, стрелка, %, длина'],
  ['norm', 'Норма и вывод', 'Допустимое значение, пункт Инструкции; ремонт требуется / не требуется'],
  ['works', 'Перечень работ', 'Демонтаж → способ ремонта → контроль → окраска'],
  ['acceptance', 'Приёмка и испытания', 'ОТК, ВП; вид испытания'],
];

const app = document.getElementById('app');
let DATA = null;

// ---------- утилиты ----------

const rnd = (n) => Math.floor(Math.random() * n);
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const newSeed = () => rnd(2 ** 31);
const go = (hash) => (location.hash === hash ? route() : (location.hash = hash));
const gradeBadge = (g, sm = false) => `<span class="grade ${sm ? 'sm ' : ''}g${g ?? 0}" aria-label="оценка ${g ?? 'нет'}">${g ?? '—'}</span>`;
const itemTitle = (item) => (item.kind === 'q' ? `Вопрос ${item.id}. ${DATA.theory.get(item.id).question}` : `Задача ${item.id}. ${TASK_TITLES[item.id]}`);

function statBadge(key) {
  const s = store.getStat(key);
  if (!s.n) return '<span class="stat">не отвечал</span>';
  return `<span class="stat">${s.n}× · ср. ${String(s.avgGrade).replace('.', ',')}</span>${gradeBadge(s.last.grade, true)}`;
}

function render(html, title) {
  stopDictation();
  app.innerHTML = html;
  document.title = title ? `${title} — Судоремонт` : 'Судоремонт — тренажёр';
  window.scrollTo(0, 0);
  (app.querySelector('h1, h2') || app).focus?.({ preventScroll: true });
  for (const a of document.querySelectorAll('.top nav a')) {
    a.toggleAttribute('aria-current', location.hash.startsWith(a.getAttribute('href')));
    if (a.hasAttribute('aria-current')) a.setAttribute('aria-current', 'page');
  }
}

// ---------- тренировки ----------

function startSession(kind, title, items) {
  for (const it of items) store.clearDraft(it);
  store.saveSession({ kind, title, items, idx: 0, results: [] });
  go('#/run');
}
const randomTheory = () => ({ kind: 'q', id: THEORY_IDS[rnd(THEORY_IDS.length)] });
const randomTask = () => ({ kind: 't', id: TASK_IDS[rnd(TASK_IDS.length)], seed: newSeed() });
const taskItem = (id) => ({ kind: 't', id, seed: newSeed() });

function weakItems() {
  const items = [];
  for (const id of THEORY_IDS) {
    const s = store.getStat(`q${id}`);
    if (s.n && (s.avgGrade < 4 || s.last.grade < 4)) items.push({ item: { kind: 'q', id }, s });
  }
  for (const id of TASK_IDS) {
    const s = store.getStat(`t${id}`);
    if (s.n && (s.avgGrade < 4 || s.last.grade < 4)) items.push({ item: taskItem(id), s });
  }
  return items.sort((a, b) => a.s.avgGrade - b.s.avgGrade).map((x) => x.item);
}

const ACTIONS = {
  ticket: () => {
    const [a, b] = shuffle(THEORY_IDS);
    startSession('ticket', 'Билет', [{ kind: 'q', id: a }, { kind: 'q', id: b }, randomTask()]);
  },
  random: () => startSession('single', 'Случайный вопрос', [randomTheory()]),
  task: () => startSession('single', 'Случайная задача', [randomTask()]),
  weak: () => {
    const items = weakItems();
    if (!items.length) {
      alert('Слабых вопросов пока нет: здесь появятся вопросы со средней или последней оценкой ниже 4.');
      return;
    }
    startSession('weak', 'Повтор слабых', items.slice(0, 10));
  },
  all: () => startSession('all', 'Все вопросы по порядку', THEORY_IDS.map((id) => ({ kind: 'q', id }))),
};

// ---------- главная ----------

function home() {
  const s = store.loadSession();
  const answered = [...THEORY_IDS.map((id) => `q${id}`), ...TASK_IDS.map((id) => `t${id}`)].filter((k) => store.getStat(k).n).length;
  const resume = s && s.kind !== 'single' && s.idx < s.items.length
    ? `<button class="action primary" data-resume><b>Продолжить: ${esc(s.title)}</b><span>${s.idx + 1} из ${s.items.length}</span></button>`
    : '';
  const weakCount = weakItems().length;
  render(`
    <h1>Технология судоремонта</h1>
    <p class="muted">Тренажёр к курсовому экзамену: 35 вопросов и 10 задач. Отвечено: ${answered} из 45, выучено: ${[...store.learnedSet()].filter((k) => /^[qt]\d/.test(k)).length} из 45.</p>
    <div class="grid">
      ${resume}
      <a class="action" href="#/learn"><b>Учить ответы</b><span>Эталоны по темам, поиск, режим карточек</span></a>
      <button class="action ${resume ? '' : 'primary'}" data-act="ticket"><b>Билет</b><span>2 вопроса и задача, как на экзамене</span></button>
      <button class="action" data-act="random"><b>Случайный вопрос</b><span>Один теоретический вопрос</span></button>
      <button class="action" data-act="task"><b>Случайная задача</b><span>Новые числа каждый раз</span></button>
      <button class="action" data-act="weak"><b>Повторить слабые</b><span>${weakCount ? `${weakCount} с оценкой ниже 4` : 'Пока нет'}</span></button>
      <button class="action" data-act="all"><b>Все вопросы подряд</b><span>С 1-го по 35-й</span></button>
    </div>
    <h2>По темам</h2>
    <div class="chips">
      ${TOPICS.map((t, i) => `<button class="chip" data-topic="${i}">${esc(t.name)} · ${(t.q || t.t).length}</button>`).join('')}
    </div>
    <div id="install"></div>
  `);
  app.querySelector('[data-resume]')?.addEventListener('click', () => go('#/run'));
  for (const b of app.querySelectorAll('[data-act]')) b.addEventListener('click', () => ACTIONS[b.dataset.act]());
  for (const b of app.querySelectorAll('[data-topic]')) {
    b.addEventListener('click', () => {
      const t = TOPICS[+b.dataset.topic];
      const items = t.q ? shuffle(t.q).map((id) => ({ kind: 'q', id })) : shuffle(t.t).map(taskItem);
      startSession('topic', t.name, items);
    });
  }
  renderInstallHint();
}

// ---------- текущая тренировка ----------

function run() {
  const s = store.loadSession();
  if (!s || !s.items.length) return go('#/');
  if (s.idx >= s.items.length) return go('#/summary');
  const item = s.items[s.idx];
  const head = s.items.length > 1
    ? `<div class="crumbs"><b>${esc(s.title)}</b> · ${s.idx + 1} из ${s.items.length}
         <span class="progress" aria-hidden="true">${s.items.map((_, i) => `<i class="${i < s.idx ? 'done' : i === s.idx ? 'now' : ''}"></i>`).join('')}</span></div>`
    : '';
  if (item.kind === 'q') theoryScreen(s, item, head);
  else taskScreen(s, item, head);
}

function nextButtons(s) {
  const last = s.idx >= s.items.length - 1;
  if (!last) return '<button class="btn primary" data-next>Дальше →</button>';
  if (s.kind === 'single') {
    const again = s.items[0].kind === 'q' ? 'Ещё случайный вопрос' : 'Ещё задача';
    return `<button class="btn primary" data-again>${again}</button><a class="btn ghost" href="#/">На главную</a>`;
  }
  return '<button class="btn primary" data-next>Итоги</button>';
}
function bindNext(s) {
  app.querySelector('[data-next]')?.addEventListener('click', () => {
    s.idx++;
    store.saveSession(s);
    go(s.idx >= s.items.length ? '#/summary' : '#/run');
  });
  app.querySelector('[data-again]')?.addEventListener('click', () => {
    const it = s.items[0];
    startSession('single', s.title, [it.kind === 'q' ? randomTheory() : (s.title === 'Случайная задача' ? randomTask() : taskItem(it.id))]);
  });
}

function saveResult(s, item, res) {
  store.recordResult(item, res);
  s.results[s.idx] = { grade: res.grade, percent: res.percent };
  store.saveSession(s);
}

// ---------- теоретический вопрос ----------

function theoryScreen(s, item, head) {
  const q = DATA.theory.get(item.id);
  const draft = store.loadDraft(item) || { text: '', result: null, revealed: false };
  render(`
    ${head}
    <div class="crumbs">Вопрос ${q.id} · ${esc(topicOf(q.id))}</div>
    <h2 tabindex="-1">${esc(q.question)}</h2>
    <label for="answer">Ваш ответ</label>
    <textarea id="answer" rows="10" placeholder="Своими словами: определения, классификации, цифры и нормы.${speechSupported ? ' Можно надиктовать — кнопка «Говорить».' : ' На телефоне можно диктовать с клавиатуры.'}">${esc(draft.text)}</textarea>
    ${speechSupported ? `<div class="mic-row" id="mic-row">
      <button type="button" class="btn mic" id="mic" aria-pressed="false">🎤 Говорить</button>
      <span class="hint" id="mic-status" aria-live="polite">Нажмите и отвечайте вслух; текст можно поправить перед проверкой.</span>
    </div>` : ''}
    <div class="actions" id="ask">
      <button class="btn primary" id="check">Проверить</button>
      <button class="btn ghost" id="reveal">Не знаю — показать эталон</button>
    </div>
    <p class="error" id="msg" role="alert"></p>
    <div id="result" aria-live="polite"></div>
  `, `Вопрос ${q.id}`);
  const ta = app.querySelector('#answer');
  ta.addEventListener('input', () => store.saveDraft(item, { ...draft, text: ta.value }));
  bindMic(ta, (text) => store.saveDraft(item, { ...draft, text }));

  const showResult = (res, fresh = false) => {
    stopDictation();
    if (app.querySelector('#mic-row')) app.querySelector('#mic-row').hidden = true;
    ta.readOnly = true;
    app.querySelector('#ask').hidden = true;
    app.querySelector('#result').innerHTML = theoryResultHtml(res, q) + `<div class="actions">${nextButtons(s)}</div>`;
    bindNext(s);
    bindAI(s, item, q, ta.value.trim(), res, fresh);
  };

  app.querySelector('#check').addEventListener('click', () => {
    const text = ta.value.trim();
    if (text.length < 15) {
      app.querySelector('#msg').textContent = 'Напишите ответ хотя бы в пару предложений — или нажмите «Не знаю».';
      return;
    }
    const res = scoreAnswer(DATA.rubric.get(q.id), text);
    saveResult(s, item, res);
    store.saveDraft(item, { text: ta.value, result: res });
    showResult(res, true);
  });
  app.querySelector('#reveal').addEventListener('click', () => {
    const res = { percent: 0, grade: 2, covered: [], partial: [], missed: DATA.rubric.get(q.id).points.map((p) => ({ ...p, critical: !!p.critical })), errors: [], gaveUp: true };
    saveResult(s, item, res);
    store.saveDraft(item, { text: ta.value, result: res });
    showResult(res);
  });
  if (draft.result) showResult(draft.result);
}

function bindMic(ta, onText) {
  const btn = app.querySelector('#mic');
  if (!btn) return;
  const status = app.querySelector('#mic-status');
  let ctl = null;
  const onState = ({ listening, interim, error }) => {
    btn.classList.toggle('on', listening);
    btn.setAttribute('aria-pressed', String(listening));
    btn.textContent = listening ? '⏹ Стоп' : '🎤 Говорить';
    status.className = error ? 'error' : 'hint';
    status.textContent = error || (listening ? (interim ? `… ${interim}` : 'Слушаю. Говорите, паузы не страшны.') : 'Текст можно поправить перед проверкой.');
    if (!listening) ctl = null;
  };
  btn.addEventListener('click', () => {
    if (ctl) ctl.stop();
    else ctl = startDictation(ta, onState, onText);
  });
}

function theoryResultHtml(res, q) {
  const li = (p, cls) => `<li>${esc(p.text)}${p.critical ? '<span class="tag">обязательно</span>' : ''}</li>`;
  const missed = [...res.missed].sort((a, b) => b.critical - a.critical || b.weight - a.weight);
  return `
    <div id="ai"></div>
    <div class="card">
      <div class="score">
        ${gradeBadge(res.grade)}
        <div style="flex:1">
          <b>${res.gaveUp ? 'Ответ не дан' : `Раскрыто ${res.percent}% ключевых пунктов`}</b>
          <div class="bar"><i style="width:${res.percent}%"></i></div>
          <small class="muted">Офлайн-оценка по рубрике: проверяет, названы ли ключевые термины и цифры, а не связность изложения.</small>
        </div>
      </div>
      ${res.errors.length ? `<div class="alert bad"><b>Ошибки в фактах</b><ul>${res.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
      ${!res.gaveUp && missed.length ? `<h3>Пропущено (${missed.length})</h3><ul class="pts miss">${missed.map((p) => li(p)).join('')}</ul>` : ''}
      ${res.partial.length ? `<h3>Раскрыто частично (${res.partial.length})</h3><ul class="pts part">${res.partial.map((p) => li(p)).join('')}</ul>` : ''}
      ${res.covered.length ? `<details><summary>Раскрыто (${res.covered.length})</summary><ul class="pts ok">${res.covered.map((p) => li(p)).join('')}</ul></details>` : ''}
    </div>
    <details class="reference" open><summary>Эталонный ответ</summary><div class="md">${md(q.reference_answer)}</div></details>
  `;
}

// ---------- разбор ответа нейросетью (ключ пользователя, см. llm.js) ----------

function aiResultHtml(c, modelName) {
  const list = (title, arr, cls) => (arr.length ? `<h3>${title} (${arr.length})</h3><ul class="pts ${cls}">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  return `
    <div class="score">
      ${gradeBadge(c.grade)}
      <div style="flex:1">
        <b>Разбор нейросетью · ${c.percent}%</b>
        <div class="bar"><i style="width:${c.percent}%"></i></div>
        <small class="muted">${esc(modelName)} · эта оценка идёт в статистику</small>
      </div>
    </div>
    <p>${esc(c.summary)}</p>
    ${c.errors.length ? `<div class="alert bad"><b>Ошибки</b><ul>${c.errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    ${list('Не хватает', c.missed, 'miss')}
    ${c.covered.length ? `<details><summary>Раскрыто (${c.covered.length})</summary><ul class="pts ok">${c.covered.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}`;
}

function bindAI(s, item, q, answer, res, fresh) {
  const box = app.querySelector('#ai');
  if (!box || res.gaveUp) return;
  const draft = store.loadDraft(item) || {};
  const settings = loadAI();
  if (draft.ai) {
    box.innerHTML = `<div class="card">${aiResultHtml(draft.ai, draft.aiModel || '')}</div>`;
    return;
  }
  if (!aiReady(settings)) {
    box.innerHTML = '<p class="hint">Хотите разбор по смыслу, а не по ключевым словам? <a href="#/settings">Подключите нейросеть</a> — Claude или любую другую, своим ключом.</p>';
    return;
  }
  if (!navigator.onLine) {
    box.innerHTML = '<p class="hint">Разбор нейросетью доступен при подключении к интернету.</p>';
    return;
  }
  box.innerHTML = '<div class="actions"><button class="btn primary" id="ai-btn">Разбор нейросетью</button></div>';
  const btn = box.querySelector('#ai-btn');
  const runAI = async () => {
    btn.disabled = true;
    btn.textContent = 'Нейросеть проверяет… (до минуты)';
    try {
      const c = await gradeTheory(q, DATA.rubric.get(q.id), answer, settings);
      const model = resolveModel(settings);
      store.recordResult(item, c, { replaceLast: true, by: 'ai' });
      if (s.results[s.idx]) { s.results[s.idx] = { grade: c.grade, percent: c.percent }; store.saveSession(s); }
      store.saveDraft(item, { ...store.loadDraft(item), ai: c, aiModel: model });
      box.innerHTML = `<div class="card">${aiResultHtml(c, model)}</div>`;
    } catch (err) {
      box.innerHTML = `<div class="alert bad">${esc(err.message)} Офлайн-оценка ниже остаётся в силе.
        <div class="actions"><button class="btn" id="ai-retry">Повторить</button><a class="btn ghost" href="#/settings">Настройки</a></div></div>`;
      box.querySelector('#ai-retry').addEventListener('click', () => bindAI(s, item, q, answer, res, true));
    }
  };
  btn.addEventListener('click', runAI);
  if (fresh && settings.auto) runAI();
}

// ---------- настройки нейросети ----------

function settingsScreen() {
  const st = loadAI();
  const p = PROVIDERS[st.provider] || PROVIDERS.anthropic;
  const isClaude = st.provider === 'anthropic';
  render(`
    <h1>Нейросеть для проверки</h1>
    <p class="muted">Без нейросети ответы проверяются офлайн по ключевым словам. С нейросетью — по смыслу, с разбором ошибок.
      Каждый подключает свой ключ: запросы идут с телефона прямо к выбранному сервису и оплачиваются с вашего счёта.</p>
    <form id="ai-form" novalidate>
      <label for="ai-provider">Сервис</label>
      <select id="ai-provider">
        ${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}" ${k === st.provider ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
      </select>
      ${st.provider === 'custom' ? `
        <label for="ai-base">Адрес API</label>
        <input id="ai-base" type="url" inputmode="url" autocomplete="off" placeholder="https://…/v1" value="${esc(st.base)}">` : ''}
      <label for="ai-key">Ключ API</label>
      <input id="ai-key" type="password" autocomplete="off" spellcheck="false" value="${esc(st.key)}" placeholder="Вставьте ключ">
      <p class="hint">${esc(p.keyHint)}</p>
      <label for="ai-model">Модель</label>
      ${isClaude
        ? `<select id="ai-model">${p.models.map(([id, l]) => `<option value="${id}" ${id === resolveModel(st) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
        : `<input id="ai-model" autocomplete="off" spellcheck="false" value="${esc(st.model)}" placeholder="${esc(p.model || 'название модели')}">
           <p class="hint">Пусто — ${p.model ? esc(p.model) : 'укажите модель'}.</p>`}
      <label class="check"><input type="checkbox" id="ai-auto" ${st.auto ? 'checked' : ''}> Разбирать ответ сразу после «Проверить»</label>
      <div class="actions">
        <button class="btn primary" type="submit">Сохранить и проверить связь</button>
        ${st.key ? '<button class="btn danger" type="button" id="ai-clear">Удалить ключ</button>' : ''}
      </div>
      <p id="ai-msg" role="status"></p>
    </form>
    <div class="alert info">
      <b>Как получить ключ Claude</b>
      <ol>
        <li>Зайдите на console.anthropic.com и зарегистрируйтесь.</li>
        <li>В разделе Billing пополните баланс (хватит нескольких долларов: один разбор — порядка цента и меньше).</li>
        <li>В разделе API Keys создайте ключ и вставьте его сюда.</li>
      </ol>
      Ключ хранится только на этом устройстве. Не вводите его на чужом телефоне и никому не пересылайте.
    </div>
  `, 'Нейросеть');

  const form = app.querySelector('#ai-form');
  const val = (id) => form.querySelector(id)?.value.trim() ?? '';
  const current = () => ({ provider: val('#ai-provider'), key: val('#ai-key'), model: val('#ai-model'), base: val('#ai-base') || st.base, auto: form.querySelector('#ai-auto').checked });
  form.querySelector('#ai-provider').addEventListener('change', () => {
    saveAI({ ...current(), model: '' });
    settingsScreen();
  });
  form.querySelector('#ai-clear')?.addEventListener('click', () => {
    if (confirm('Удалить ключ с этого устройства?')) { clearAI(); settingsScreen(); }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const next = current();
    const msg = form.querySelector('#ai-msg');
    saveAI(next);
    if (!next.key) { msg.className = 'hint'; msg.textContent = 'Сохранено. Без ключа работает только офлайн-проверка.'; return; }
    if (!aiReady(next)) { msg.className = 'error'; msg.textContent = 'Укажите адрес API и модель.'; return; }
    msg.className = 'hint';
    msg.textContent = 'Проверяю связь…';
    try {
      await testConnection(next);
      msg.className = 'ok-text';
      msg.textContent = `Готово: ${resolveModel(next)} отвечает. Теперь после «Проверить» будет разбор нейросетью.`;
    } catch (err) {
      msg.className = 'error';
      msg.textContent = err.message;
    }
  });
}

// ---------- практическая задача ----------

function taskScreen(s, item, head) {
  const task = generateTask(item.id, item.seed);
  const sol = solveTask(task.id, task.params);
  const draft = store.loadDraft(item) || { need: '', method: '', norm: '', vrr: {}, result: null };
  const opts = methodOptions(task.id);
  render(`
    ${head}
    <div class="crumbs">Задача ${task.id} · Практические задачи</div>
    <h2 tabindex="-1">${esc(task.title)}</h2>
    <div class="card statement">${esc(task.statement)}</div>
    <form id="form" novalidate>
      <fieldset>
        <legend>1. Ремонт требуется?</legend>
        <div class="seg">
          <label><input type="radio" name="need" value="yes" ${draft.need === 'yes' ? 'checked' : ''}> Да, требуется</label>
          <label><input type="radio" name="need" value="no" ${draft.need === 'no' ? 'checked' : ''}> Нет</label>
        </div>
      </fieldset>
      <fieldset class="options">
        <legend>2. Способ ремонта</legend>
        ${opts.map((o) => `<label><input type="radio" name="method" value="${o.code}" ${draft.method === o.code ? 'checked' : ''}> <span>${esc(o.label)}</span></label>`).join('')}
      </fieldset>
      ${sol.norm ? `
      <fieldset>
        <legend>3. Норма</legend>
        <div class="unit"><input id="norm" inputmode="decimal" autocomplete="off" aria-label="Значение нормы" value="${esc(draft.norm)}"><span>${esc(sol.norm.unit)}</span></div>
        <p class="hint">Допустимое значение по Инструкции, с которым сравниваете замер.</p>
      </fieldset>` : ''}
      <fieldset>
        <legend>${sol.norm ? 4 : 3}. Строка ведомости ремонтных работ</legend>
        ${VRR_FIELDS.map(([k, label, ph]) => `<label for="vrr-${k}">${label}</label><textarea id="vrr-${k}" data-vrr="${k}" rows="2" placeholder="${esc(ph)}">${esc(draft.vrr[k] || '')}</textarea>`).join('')}
      </fieldset>
      <div class="actions" id="ask"><button class="btn primary" type="submit">Проверить</button></div>
      <p class="error" id="msg" role="alert"></p>
    </form>
    <div id="result" aria-live="polite"></div>
  `, `Задача ${task.id}`);

  const form = app.querySelector('#form');
  const collect = () => ({
    need: form.need.value,
    method: form.method.value,
    norm: form.querySelector('#norm')?.value || '',
    vrr: Object.fromEntries([...form.querySelectorAll('[data-vrr]')].map((t) => [t.dataset.vrr, t.value])),
  });
  form.addEventListener('input', () => store.saveDraft(item, { ...collect(), result: null }));

  const showResult = (res) => {
    for (const el of form.elements) el.disabled = true;
    app.querySelector('#ask').hidden = true;
    app.querySelector('#result').innerHTML = taskResultHtml(res) + `<div class="actions">${nextButtons(s)}</div>`;
    bindNext(s);
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = collect();
    if (!d.need || !d.method) {
      app.querySelector('#msg').textContent = 'Выберите, нужен ли ремонт, и способ ремонта.';
      return;
    }
    const res = checkAnswer(task, { repairNeeded: d.need === 'yes', method: d.method, normValue: d.norm, vrr: d.vrr });
    const slim = { percent: res.percent, grade: res.grade, parts: res.parts, reasoning: res.solution.reasoning, row: res.solution.row };
    saveResult(s, item, res);
    store.saveDraft(item, { ...d, result: slim });
    showResult(slim);
  });
  if (draft.result) showResult(draft.result);
}

function taskResultHtml(res) {
  return `
    <div class="card">
      <div class="score">
        ${gradeBadge(res.grade)}
        <div style="flex:1"><b>${res.percent}% баллов</b><div class="bar"><i style="width:${res.percent}%"></i></div></div>
      </div>
      <ul class="pts">${res.parts.map((p) => `<li class="${p.ok ? 'ok' : 'miss'}" style="padding-left:28px">
        <span aria-hidden="true" style="position:absolute;left:4px;color:var(--${p.ok ? 'ok' : 'bad'});font-weight:800">${p.ok ? '✓' : '✗'}</span>
        ${esc(p.name)}${p.ok ? '' : `<span class="exp">${esc(p.expected)}</span>`}</li>`).join('')}</ul>
      <h3>Решение</h3>
      <ol>${res.reasoning.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
      <h3>Образец строки ВРР</h3>
      <div class="table"><table class="vrr"><tbody>
        ${VRR_FIELDS.map(([k, label]) => `<tr><td>${label}</td><td>${esc(res.row[k])}</td></tr>`).join('')}
      </tbody></table></div>
    </div>`;
}

// ---------- итоги тренировки ----------

function summary() {
  const s = store.loadSession();
  if (!s) return go('#/');
  const done = s.results.filter(Boolean);
  const avg = done.length ? done.reduce((a, r) => a + r.grade, 0) / done.length : 0;
  const overall = s.kind === 'ticket' ? Math.min(Math.round(avg), ...done.map((r) => (r.grade === 2 ? 3 : 5))) : null;
  render(`
    <h1>${esc(s.title)}: итоги</h1>
    ${overall ? `<div class="card score">${gradeBadge(overall)}<div><b>Оценка за билет</b><br><small class="muted">Среднее по вопросам и задаче; с двойкой хотя бы за один пункт — не выше 3.</small></div></div>` : ''}
    ${!overall && done.length ? `<p class="muted">Средняя оценка: ${avg.toFixed(1).replace('.', ',')}</p>` : ''}
    <ul class="rows card">
      ${s.items.map((it, i) => `<li><a href="${it.kind === 'q' ? `#/q/${it.id}` : `#/t/${it.id}`}"><span class="title">${esc(itemTitle(it))}</span>${gradeBadge(s.results[i]?.grade, true)}</a></li>`).join('')}
    </ul>
    <div class="actions">
      ${s.kind === 'ticket' ? '<button class="btn primary" data-act="ticket">Новый билет</button>' : ''}
      <button class="btn" data-act="weak">Повторить слабые</button>
      <a class="btn ghost" href="#/">На главную</a>
    </div>
  `, 'Итоги');
  for (const b of app.querySelectorAll('[data-act]')) b.addEventListener('click', () => ACTIONS[b.dataset.act]());
}

// ---------- учить: ответы для чтения ----------
// #/learn — оглавление с поиском; #/learn/q/N, #/learn/t/N — карточка ответа; #/learn/norms — нормы для задач

const LEARN_ORDER = [...THEORY_IDS.map((id) => `q${id}`), ...TASK_IDS.map((id) => `t${id}`), 'norms'];
const fold = (s) => String(s).toLowerCase().replace(/ё/g, 'е');
const learnHref = (key) => (key === 'norms' ? '#/learn/norms' : `#/learn/${key[0]}/${key.slice(1)}`);
const learnTitle = (key) => {
  if (key === 'norms') return 'Нормы и правила для задач';
  const id = +key.slice(1);
  return key[0] === 'q' ? DATA.theory.get(id).question : TASK_TITLES[id];
};

function learnList() {
  const prefs = store.loadLearnPrefs();
  const learned = store.learnedSet();
  const total = THEORY_IDS.length + TASK_IDS.length;
  const done = [...learned].filter((k) => LEARN_ORDER.includes(k)).length;
  render(`
    <h1>Учить</h1>
    <p class="muted">Эталонные ответы на все вопросы и задачи. Выучено: ${done} из ${total}.</p>
    <div class="bar" aria-hidden="true"><i style="width:${Math.round((done / total) * 100)}%"></i></div>
    <input id="learn-q" type="search" placeholder="Поиск по вопросам и ответам: «бухтина», «0,3 кгс»…" aria-label="Поиск" autocomplete="off">
    <div class="learn-opts">
      <label class="check"><input type="checkbox" id="learn-hide" ${prefs.hide ? 'checked' : ''}> Режим карточек: сначала вспомнить, потом открыть ответ</label>
      <label class="check"><input type="checkbox" id="learn-left"> Только невыученные</label>
    </div>
    <div id="learn-list"></div>
  `, 'Учить');
  const box = app.querySelector('#learn-list');
  const qInput = app.querySelector('#learn-q');
  const leftOnly = app.querySelector('#learn-left');
  const row = (key, num) => `<li><a href="${learnHref(key)}"><span class="num">${num}</span><span class="title">${esc(learnTitle(key))}</span>${learned.has(key) ? '<span class="learned" aria-label="выучено">✓</span>' : ''}</a></li>`;
  const draw = () => {
    const needle = fold(qInput.value.trim());
    const match = (key) => {
      if (leftOnly.checked && learned.has(key)) return false;
      if (!needle) return true;
      const id = +key.slice(1);
      const src = key[0] === 'q' ? DATA.theory.get(id) : DATA.practical.get(id);
      return fold(`${learnTitle(key)} ${src?.reference_answer || ''}`).includes(needle);
    };
    const sections = TOPICS.map((t) => {
      const keys = [...(t.q || []).map((id) => `q${id}`), ...(t.t || []).map((id) => `t${id}`)].filter(match);
      if (!keys.length) return '';
      return `<h2>${esc(t.name)}</h2><ul class="rows card">${keys.map((k) => row(k, k[0] === 'q' ? k.slice(1) : `З${k.slice(1)}`)).join('')}</ul>`;
    }).join('');
    const normsOk = !leftOnly.checked && (!needle || fold(DATA.common.map((c) => c.title + c.text).join(' ')).includes(needle));
    box.innerHTML = sections + (normsOk ? `<h2>Справочно</h2><ul class="rows card">${row('norms', '§')}</ul>` : '')
      || '<p class="muted">Ничего не найдено.</p>';
  };
  qInput.addEventListener('input', draw);
  leftOnly.addEventListener('change', draw);
  app.querySelector('#learn-hide').addEventListener('change', (e) => store.saveLearnPrefs({ ...prefs, hide: e.target.checked }));
  draw();
}

function learnCard(key) {
  const idx = LEARN_ORDER.indexOf(key);
  if (idx < 0) return go('#/learn');
  const prefs = store.loadLearnPrefs();
  const isNorms = key === 'norms';
  const kind = key[0];
  const id = +key.slice(1);
  let crumb, body, extra = '', practice = '';
  if (isNorms) {
    crumb = 'Справочно';
    body = DATA.common.map((c) => `<h3>${esc(c.title)}</h3><div class="md">${md(c.text)}</div>`).join('');
  } else if (kind === 'q') {
    crumb = `Вопрос ${id} · ${esc(topicOf(id))}`;
    body = `<div class="md">${md(DATA.theory.get(id).reference_answer)}</div>`;
    const pts = DATA.rubric.get(id)?.points || [];
    extra = pts.length ? `<details class="reference"><summary>Что проверяет рубрика (${pts.length})</summary>
      <ul class="pts">${pts.map((p) => `<li style="padding-left:4px">${esc(p.text)}${p.critical ? '<span class="tag">обязательно</span>' : ''}</li>`).join('')}</ul></details>` : '';
    practice = `<a class="btn primary" href="#/q/${id}">Ответить на этот вопрос</a>`;
  } else {
    crumb = `Задача ${id} · Практические задачи`;
    body = `<div class="md">${md(DATA.practical.get(id)?.reference_answer || '')}</div>`;
    practice = `<a class="btn primary" href="#/t/${id}">Решить с новыми числами</a>`;
  }
  const hidden = prefs.hide && !isNorms;
  const prev = LEARN_ORDER[idx - 1];
  const next = LEARN_ORDER[idx + 1];
  const isLearned = store.learnedSet().has(key);
  render(`
    <div class="crumbs"><a href="#/learn">← Учить</a><span>${crumb}</span></div>
    <h2 tabindex="-1">${esc(learnTitle(key))}</h2>
    ${hidden ? `<div class="card recall" id="recall">
        <p class="muted">Вспомните ответ: определения, классификации, цифры и нормы. Можно проговорить вслух.</p>
        <button class="btn primary" id="show">Показать ответ</button>
      </div>` : ''}
    <div id="answer-body" ${hidden ? 'hidden' : ''}>
      <div class="card">${body}</div>
      ${extra}
    </div>
    <div class="actions">
      ${isNorms ? '' : `<button class="btn ${isLearned ? '' : 'ghost'}" id="learned" aria-pressed="${isLearned}">${isLearned ? '✓ Выучено' : 'Отметить как выученное'}</button>`}
      ${practice}
    </div>
    <nav class="pager" aria-label="Соседние ответы">
      ${prev ? `<a class="btn ghost" href="${learnHref(prev)}" title="${esc(learnTitle(prev))}">← Назад</a>` : '<span></span>'}
      <span class="muted">${idx + 1} / ${LEARN_ORDER.length}</span>
      ${next ? `<a class="btn ghost" href="${learnHref(next)}" title="${esc(learnTitle(next))}">Дальше →</a>` : '<span></span>'}
    </nav>
  `, isNorms ? 'Нормы' : (kind === 'q' ? `Учить: вопрос ${id}` : `Учить: задача ${id}`));
  app.querySelector('#show')?.addEventListener('click', () => {
    app.querySelector('#recall').hidden = true;
    app.querySelector('#answer-body').hidden = false;
  });
  app.querySelector('#learned')?.addEventListener('click', (e) => {
    const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
    store.setLearned(key, on);
    e.currentTarget.setAttribute('aria-pressed', String(on));
    e.currentTarget.textContent = on ? '✓ Выучено' : 'Отметить как выученное';
    e.currentTarget.classList.toggle('ghost', !on);
  });
}

// ---------- все вопросы ----------

function list() {
  render(`
    <h1>Вопросы и задачи</h1>
    <p class="muted">Нажмите, чтобы ответить. Справа — сколько раз отвечали, средняя и последняя оценки.</p>
    ${TOPICS.map((t) => `
      <h2>${esc(t.name)}</h2>
      <ul class="rows card">
        ${(t.q || []).map((id) => `<li><a href="#/q/${id}"><span class="num">${id}</span><span class="title">${esc(DATA.theory.get(id).question)}</span>${statBadge(`q${id}`)}</a></li>`).join('')}
        ${(t.t || []).map((id) => `<li><a href="#/t/${id}"><span class="num">З${id}</span><span class="title">${esc(TASK_TITLES[id])}</span>${statBadge(`t${id}`)}</a></li>`).join('')}
      </ul>`).join('')}
  `, 'Вопросы');
}

// ---------- прогресс ----------

function stats() {
  const keys = [...THEORY_IDS.map((id) => `q${id}`), ...TASK_IDS.map((id) => `t${id}`)];
  const st = keys.map((k) => store.getStat(k)).filter((s) => s.n);
  const avg = st.length ? st.reduce((a, s) => a + s.avgGrade, 0) / st.length : 0;
  const attempts = st.reduce((a, s) => a + s.n, 0);
  const row = (key, num, label, href) => {
    const s = store.getStat(key);
    const info = s.n
      ? `<span class="stat">${s.n}× · ${s.avgPercent}%<br>ср. ${String(s.avgGrade).replace('.', ',')}</span>${gradeBadge(s.last.grade, true)}`
      : '<span class="stat">—</span>';
    return `<li><a href="${href}"><span class="num">${num}</span><span class="title">${label}</span>${info}</a></li>`;
  };
  render(`
    <h1>Прогресс</h1>
    <div class="kpis">
      <div class="kpi"><b>${st.length}/45</b><span>отвечено</span></div>
      <div class="kpi"><b>${attempts}</b><span>попыток</span></div>
      <div class="kpi"><b>${st.length ? avg.toFixed(1).replace('.', ',') : '—'}</b><span>средняя оценка</span></div>
    </div>
    ${TOPICS.map((t) => `
      <h2>${esc(t.name)}</h2>
      <ul class="rows card">
        ${(t.q || []).map((id) => {
          const q = DATA.theory.get(id).question;
          return row(`q${id}`, id, esc(q.length > 70 ? q.slice(0, 68) + '…' : q), `#/q/${id}`);
        }).join('')}
        ${(t.t || []).map((id) => row(`t${id}`, `З${id}`, esc(TASK_TITLES[id]), `#/t/${id}`)).join('')}
      </ul>`).join('')}
    <p class="hint">Справа: сколько раз отвечали, средний процент, средняя и последняя оценки. Статистика хранится только на этом устройстве.</p>
    <div class="actions"><button class="btn danger" id="reset">Сбросить статистику</button></div>
  `, 'Прогресс');
  app.querySelector('#reset').addEventListener('click', () => {
    if (confirm('Удалить всю статистику на этом устройстве? Это нельзя отменить.')) { store.resetStats(); stats(); }
  });
}

// ---------- установка на телефон ----------

let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; renderInstallHint(); });
function renderInstallHint() {
  const box = document.getElementById('install');
  if (!box || matchMedia('(display-mode: standalone)').matches) return;
  if (installEvent) {
    box.innerHTML = '<div class="alert info">Установите тренажёр на телефон — он будет работать и без интернета. <div class="actions"><button class="btn primary" id="install-btn">Установить</button></div></div>';
    box.querySelector('#install-btn').addEventListener('click', async () => { installEvent.prompt(); installEvent = null; box.innerHTML = ''; });
  } else if (/iphone|ipad/i.test(navigator.userAgent)) {
    box.innerHTML = '<div class="alert info">На iPhone: «Поделиться» → «На экран „Домой“» — тренажёр будет работать и без интернета.</div>';
  }
}

// ---------- маршрутизация ----------

function route() {
  const h = location.hash || '#/';
  let m;
  if ((m = h.match(/^#\/q\/(\d+)$/)) && DATA.theory.has(+m[1])) {
    store.saveSession({ kind: 'single', title: 'Вопрос', items: [{ kind: 'q', id: +m[1] }], idx: 0, results: [] });
    store.clearDraft({ kind: 'q', id: +m[1] });
    history.replaceState(null, '', '#/run');
    return run();
  }
  if ((m = h.match(/^#\/t\/(\d+)$/)) && TASK_IDS.includes(+m[1])) {
    store.saveSession({ kind: 'single', title: `Задача ${m[1]}`, items: [taskItem(+m[1])], idx: 0, results: [] });
    history.replaceState(null, '', '#/run');
    return run();
  }
  if (h === '#/run') return run();
  if (h === '#/summary') return summary();
  if (h === '#/list') return list();
  if (h === '#/learn') return learnList();
  if (h === '#/learn/norms') return learnCard('norms');
  if ((m = h.match(/^#\/learn\/([qt])\/(\d+)$/))) return learnCard(m[1] + m[2]);
  if (h === '#/stats') return stats();
  if (h === '#/settings') return settingsScreen();
  return home();
}

function updateOnline() { document.getElementById('offline').hidden = navigator.onLine; }

async function boot() {
  try {
    const [q, r] = await Promise.all(['data/questions.json', 'data/rubrics.json'].map((u) => fetch(u).then((x) => {
      if (!x.ok) throw new Error(`${u}: ${x.status}`);
      return x.json();
    })));
    DATA = {
      theory: new Map(q.theory.map((x) => [x.id, x])),
      rubric: new Map(r.questions.map((x) => [x.id, x])),
      practical: new Map((q.practical || []).map((x) => [x.id, x])),
      common: q.practical_common || [],
    };
  } catch (e) {
    app.innerHTML = `<div class="alert bad">Не удалось загрузить вопросы (${esc(e.message)}). Проверьте подключение и обновите страницу.</div>`;
    return;
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);
  updateOnline();
  route();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    // Новая версия встала (sw.js с другим VERSION) — перезагружаемся, чтобы не работать на старом коде.
    // Черновик ответа лежит в sessionStorage и переживает перезагрузку.
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      // установленное приложение может висеть открытым днями — проверяем обновление при каждом возврате в него
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    }).catch(() => {});
  }
}
boot();
