// Проверка ответа нейросетью. Ключ вводит сам пользователь; он хранится только в localStorage
// его телефона и уходит напрямую провайдеру (без нашего сервера).
// Провайдеры: Claude (Anthropic Messages API) и любой OpenAI-совместимый API (OpenAI, OpenRouter, DeepSeek, Gemini…).

const KEY = 'sr-ai-v1';

export const PROVIDERS = {
  anthropic: {
    label: 'Claude (Anthropic)',
    keyHint: 'Ключ вида sk-ant-… — console.anthropic.com → API Keys',
    models: [
      ['claude-opus-5-5', 'Claude Opus 5.5 — точнее всего'],
      ['claude-sonnet-5-5', 'Claude Sonnet 5.5 — быстрее и дешевле'],
      ['claude-haiku-5-5', 'Claude Haiku 5.5 — самый дешёвый'],
    ],
  },
  openai: { label: 'OpenAI', base: 'https://api.openai.com/v1', keyHint: 'platform.openai.com → API keys', model: 'gpt-5-mini' },
  openrouter: { label: 'OpenRouter (любые модели)', base: 'https://openrouter.ai/api/v1', keyHint: 'openrouter.ai → Keys', model: 'anthropic/claude-sonnet-5.5' },
  deepseek: { label: 'DeepSeek', base: 'https://api.deepseek.com/v1', keyHint: 'platform.deepseek.com → API keys', model: 'deepseek-chat' },
  gemini: { label: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', keyHint: 'aistudio.google.com → Get API key (бесплатно, лимит — в разделе Rate Limit)', model: 'gemini-3.5-flash-lite' },
  custom: { label: 'Другой OpenAI-совместимый', base: '', keyHint: 'Адрес API и ключ вашего сервиса', model: '' },
};

const DEFAULTS = { provider: 'anthropic', key: '', model: '', base: '', auto: true };
export function loadAI() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
export function saveAI(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
export function clearAI() { localStorage.removeItem(KEY); }

const resolveBase = (s) => (s.provider === 'custom' ? s.base : PROVIDERS[s.provider]?.base || '').replace(/\/+$/, '');
export const resolveModel = (s) => s.model || (s.provider === 'anthropic' ? PROVIDERS.anthropic.models[0][0] : PROVIDERS[s.provider]?.model || '');
export const aiReady = (s = loadAI()) => !!(s.key && resolveModel(s) && (s.provider === 'anthropic' || resolveBase(s)));

// ---------- промпт ----------

const SYSTEM = `Ты — экзаменатор военной кафедры по дисциплине «Технология судоремонта» (ремонт кораблей ВМФ).
Проверяешь письменный ответ курсанта на теоретический вопрос курсового экзамена.

Правила:
- Эталонный ответ и список ключевых пунктов — источник истины. Оценивай смысл, а не совпадение слов: пункт раскрыт, если курсант передал его суть своими словами.
- Особенно внимательно проверяй цифры, нормы, единицы и названия документов. Любое неверное число — фактическая ошибка.
- Обязательные пункты отмечены [обязательно]: без них оценка не выше 4.
- Шкала: 5 — раскрыто ≥85 % и нет грубых ошибок; 4 — ≥70 %; 3 — ≥50 %; 2 — меньше половины или грубые ошибки по сути.
- Не придумывай факты сверх эталона. Если курсант добавил верное, но отсутствующее в эталоне, — не снижай оценку.
- Пиши по-русски, кратко и по делу, обращайся к курсанту на «вы».

Ответь только JSON-объектом:
{"grade": 2..5, "percent": 0..100, "summary": "2–3 предложения: общий вывод и главное, что исправить",
 "covered": ["раскрытые пункты"], "missed": ["пропущенные или неверно раскрытые пункты"],
 "errors": ["фактические ошибки: что написано → как правильно"]}`;

const SCHEMA = {
  type: 'object',
  properties: {
    grade: { type: 'integer', enum: [2, 3, 4, 5] },
    percent: { type: 'integer' },
    summary: { type: 'string' },
    covered: { type: 'array', items: { type: 'string' } },
    missed: { type: 'array', items: { type: 'string' } },
    errors: { type: 'array', items: { type: 'string' } },
  },
  required: ['grade', 'percent', 'summary', 'covered', 'missed', 'errors'],
  additionalProperties: false,
};

export function userPrompt(q, rubric, answer) {
  const points = rubric.points.map((p) => `- ${p.text}${p.critical ? ' [обязательно]' : ''}`).join('\n');
  return `Вопрос ${q.id}: ${q.question}

<эталон>
${q.reference_answer}
</эталон>

<ключевые_пункты>
${points}
</ключевые_пункты>

<ответ_курсанта>
${answer}
</ответ_курсанта>`;
}

// ---------- вызов ----------

export class AIError extends Error {}

const BAD_FORMAT = 'Нейросеть ответила не в том формате. Попробуйте ещё раз или выберите другую модель.';

async function post(url, headers, body, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let r;
  try {
    r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
  } catch (e) {
    if (e.name === 'AbortError') throw new AIError('Нейросеть не ответила за отведённое время. Попробуйте ещё раз.');
    throw new AIError('Не удалось связаться с сервисом: нет сети или провайдер не разрешает запросы из браузера (тогда возьмите Claude или OpenRouter).');
  } finally { clearTimeout(timer); }
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* не JSON */ }
  if (!r.ok) {
    const msg = data?.error?.message || data?.message || text.slice(0, 200);
    const human = {
      400: 'Сервис отклонил запрос.', 401: 'Неверный ключ API.', 403: 'У ключа нет доступа к этой модели.',
      404: 'Модель или адрес API не найдены.', 429: 'Превышен лимит запросов или закончились средства на счёте.',
      529: 'Сервис перегружен, попробуйте через минуту.',
    }[r.status];
    const err = new AIError(`${human || `Ошибка ${r.status}.`}${msg ? ` (${msg})` : ''}`);
    err.status = r.status;
    err.raw = msg;
    throw err;
  }
  if (!data) throw new AIError(BAD_FORMAT);
  return data;
}

function parseJSON(s) {
  const m = String(s).match(/\{[\s\S]*\}/);
  if (!m) throw new AIError(BAD_FORMAT);
  try { return JSON.parse(m[0]); } catch { throw new AIError(BAD_FORMAT); }
}

// Claude — родной Messages API. Запрос из браузера разрешён заголовком anthropic-dangerous-direct-browser-access:
// это безопасно, потому что ключ принадлежит самому пользователю и хранится только на его устройстве.
async function callAnthropic(s, system, user, { schema = SCHEMA, maxTokens = 16000, timeout = 120000 } = {}) {
  const data = await post('https://api.anthropic.com/v1/messages', {
    'x-api-key': s.key,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true',
    'anthropic-beta': 'server-side-fallback-2026-07-01',
  }, {
    model: resolveModel(s),
    max_tokens: maxTokens,
    fallbacks: 'default', // если модель откажется, запрос сам уйдёт на запасную
    output_config: { effort: 'medium', ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
    system,
    messages: [{ role: 'user', content: user }],
  }, timeout);
  if (data.stop_reason === 'refusal') throw new AIError('Модель отказалась проверять этот ответ.');
  if (data.stop_reason === 'max_tokens') throw new AIError('Ответ нейросети оборвался. Попробуйте ещё раз.');
  return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
}

async function callOpenAI(s, system, user, { json = true, timeout = 120000 } = {}) {
  const url = `${resolveBase(s)}/chat/completions`;
  const body = { model: resolveModel(s), messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
  const headers = { Authorization: `Bearer ${s.key}` };
  let data;
  try {
    data = await post(url, headers, json ? { ...body, response_format: { type: 'json_object' } } : body, timeout);
  } catch (e) {
    // часть сервисов не знает response_format — повторяем без него
    if (json && e.status === 400 && /response_format|json/i.test(e.raw || '')) data = await post(url, headers, body, timeout);
    else throw e;
  }
  return data.choices?.[0]?.message?.content || '';
}

const call = (s, system, user, opts) => (s.provider === 'anthropic' ? callAnthropic(s, system, user, opts) : callOpenAI(s, system, user, opts));

/** Проверка ответа на теоретический вопрос → {grade, percent, summary, covered[], missed[], errors[]} */
export async function gradeTheory(q, rubric, answer, s = loadAI()) {
  const r = parseJSON(await call(s, SYSTEM, userPrompt(q, rubric, answer)));
  const grade = [2, 3, 4, 5].includes(+r.grade) ? +r.grade : null;
  if (!grade) throw new AIError('Нейросеть не поставила оценку. Попробуйте ещё раз.');
  const arr = (x) => (Array.isArray(x) ? x.map(String).filter(Boolean) : []);
  return {
    grade,
    percent: Math.max(0, Math.min(100, Math.round(+r.percent || 0))),
    summary: String(r.summary || ''),
    covered: arr(r.covered), missed: arr(r.missed), errors: arr(r.errors),
  };
}

/** Короткий запрос для кнопки «Проверить подключение». */
export async function testConnection(s) {
  const raw = await call(s, 'Ответь одним словом.', 'Скажи «готово».', { schema: null, json: false, maxTokens: 2000, timeout: 60000 });
  if (!raw.trim()) throw new AIError('Сервис ответил пустым сообщением.');
  return raw.trim().slice(0, 40);
}
