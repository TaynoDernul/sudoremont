// Хранилище в браузере: статистика по вопросам, текущая тренировка, черновики ответов.
// Всё лежит только на устройстве студента (localStorage / sessionStorage).

const STATS_KEY = 'sr-stats-v1';
const SESSION_KEY = 'sr-session-v1';
const DRAFT_PREFIX = 'sr-draft:';

const read = (storage, key, fallback) => {
  try { return JSON.parse(storage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const write = (storage, key, value) => {
  try { storage.setItem(key, JSON.stringify(value)); } catch { /* приватный режим или переполнение — работаем без сохранения */ }
};

// ---------- статистика ----------
// { "q12": { history: [{ t, percent, grade }] }, "t3": {...} } — q = теория, t = задача

export const statKey = (item) => (item.kind === 'q' ? `q${item.id}` : `t${item.id}`);

// replaceLast: заменить последнюю запись (оценка нейросети уточняет офлайн-оценку той же попытки)
export function recordResult(item, { percent, grade }, { replaceLast = false, by = 'rubric' } = {}) {
  const all = read(localStorage, STATS_KEY, {});
  const key = statKey(item);
  const entry = all[key] || { history: [] };
  if (replaceLast && entry.history.length) entry.history.pop();
  entry.history.push({ t: new Date().toISOString(), percent, grade, by });
  if (entry.history.length > 50) entry.history = entry.history.slice(-50);
  all[key] = entry;
  write(localStorage, STATS_KEY, all);
}

export function getStat(key) {
  const h = read(localStorage, STATS_KEY, {})[key]?.history || [];
  if (!h.length) return { n: 0 };
  const avg = (f) => h.reduce((s, x) => s + x[f], 0) / h.length;
  return { n: h.length, avgPercent: Math.round(avg('percent')), avgGrade: Math.round(avg('grade') * 10) / 10, last: h[h.length - 1], history: h };
}

export const allStats = () => read(localStorage, STATS_KEY, {});
export const resetStats = () => localStorage.removeItem(STATS_KEY);

// ---------- текущая тренировка ----------
// { kind: 'single'|'ticket'|'topic'|'weak'|'all', title, items: [{kind:'q',id}|{kind:'t',id,seed}], idx, results: [] }

export const loadSession = () => read(localStorage, SESSION_KEY, null);
export const saveSession = (s) => write(localStorage, SESSION_KEY, s);

// ---------- черновики ----------

const draftKey = (item) => DRAFT_PREFIX + statKey(item) + (item.seed != null ? `:${item.seed}` : '');
export const loadDraft = (item) => read(sessionStorage, draftKey(item), null);
export const saveDraft = (item, value) => write(sessionStorage, draftKey(item), value);
export const clearDraft = (item) => sessionStorage.removeItem(draftKey(item));
