// Офлайн-оценка ответа по рубрике (data/rubrics.json).
// Работает и в браузере (PWA), и в Node (tools/check-rubrics.mjs).
//
// Формат пункта рубрики:
//   { id, text, weight, kw: [pattern, ...], need, critical? }
// Пункт засчитывается полностью, если совпало не меньше `need` шаблонов из `kw`;
// при частичном совпадении даётся доля (matched/need)².
// Шаблон — регулярное выражение по нормализованному тексту (см. normalize):
//   строчные буквы, «ё» → «е», десятичная запятая → точка, тире → «-».
//   Символ «~» — граница слова с учётом кириллицы (аналог \b).

const WORD = 'а-яa-z0-9';
const BOUNDARY = `(?:(?<![${WORD}])|(?![${WORD}]))`;

const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '²': '2', '³': '3', '⁺': '+', '⁻': '-' };

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[₀-₉²³⁺⁻]/g, (c) => SUB[c])
    .replace(/[‐‑‒–—―−]/g, '-')
    .replace(/→/g, '->')
    .replace(/…/g, '-')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/(\d)\s*-\s*(\d)/g, '$1-$2')
    .replace(/[«»"“”]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const cache = new Map();
function compile(pattern) {
  let re = cache.get(pattern);
  if (!re) {
    re = new RegExp(pattern.replace(/~/g, BOUNDARY), 'u');
    cache.set(pattern, re);
  }
  return re;
}

export function scorePoint(point, norm) {
  const matched = point.kw.filter((p) => compile(p).test(norm));
  const need = point.need || 1;
  // Частичное раскрытие засчитывается с понижением: половина пункта = четверть его веса.
  const coverage = Math.min(1, matched.length / need) ** 2;
  return { coverage, matched, need };
}

export const GRADE_SCALE = [
  { min: 85, grade: 5 },
  { min: 70, grade: 4 },
  { min: 50, grade: 3 },
  { min: 0, grade: 2 },
];

export function toGrade(percent, missedCritical) {
  let grade = GRADE_SCALE.find((g) => percent >= g.min).grade;
  // Пропущена обязательная цифра или термин — «отлично» не ставим.
  if (missedCritical > 0 && grade === 5) grade = 4;
  return grade;
}

/**
 * @param {object} rubric  элемент rubrics.json → questions[]
 * @param {string} answer  текст ответа студента
 */
export function scoreAnswer(rubric, answer) {
  const norm = normalize(answer);
  let total = 0;
  let got = 0;
  const covered = [];
  const partial = [];
  const missed = [];
  for (const point of rubric.points) {
    const r = scorePoint(point, norm);
    total += point.weight;
    got += point.weight * r.coverage;
    const item = { id: point.id, text: point.text, weight: point.weight, critical: !!point.critical, coverage: r.coverage };
    if (r.coverage >= 1) covered.push(item);
    else if (r.coverage > 0) partial.push(item);
    else missed.push(item);
  }
  const errors = (rubric.traps || [])
    .filter((t) => compile(t.re).test(norm))
    .map((t) => t.msg);
  const percent = total ? Math.round((got / total) * 100) : 0;
  const missedCritical = [...missed, ...partial].filter((p) => p.critical).length;
  return {
    percent,
    grade: toGrade(percent, missedCritical + errors.length),
    covered,
    partial,
    missed,
    errors,
  };
}
