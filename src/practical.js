// Практические задачи 1–10: генерация исходных данных, решение по Инструкции по дефектации
// (Прил. 4 к РЭКУС-НК, разд. 5) и проверка ответа студента.
// Решения повторяют data/answers.md (раздел «Практические задачи»).
//
//   const task = generateTask(4, seed);     // { id, seed, params, statement }
//   const sol  = solveTask(task.id, task.params);
//   const res  = checkAnswer(task, answer); // answer — см. checkAnswer
import { normalize } from './rubric.js';

// ---------- нормы ----------

// Табл. 2 Инструкции: допустимый коррозионный износ, % от построечной толщины
// [носовая четверть, средняя часть, кормовая четверть].
export const WEAR_NORMS = {
  upper_deck: { name: 'верхняя палуба', kw: 'верхн[а-я]* палуб', n: [30, 20, 30] },
  stringer: { name: 'палубный стрингер', kw: 'стрингер', n: [25, 20, 25] },
  lower_deck: { name: 'нижняя палуба, платформы, второе дно', kw: 'нижн[а-я]* палуб|платформ|втор[а-я]* дн', n: [40, 30, 40] },
  bottom: { name: 'наружная обшивка, днище', kw: 'днищ', n: [30, 20, 30] },
  side: { name: 'наружная обшивка, борт', kw: 'борт', n: [30, 30, 30] },
  waterline: { name: 'наружная обшивка, район переменной ватерлинии', kw: 'ватерлини|(?<![а-я])вл(?![а-я])', n: [25, 25, 25] },
  sheer: { name: 'ширстрек', kw: 'ширстрек', n: [30, 20, 30] },
  frames: { name: 'набор', kw: 'набор|шпангоут', n: [20, 20, 20] },
  bulkhead: { name: 'переборки', kw: 'переборк', n: [30, 30, 30] },
};
export const ZONES = [
  { name: 'носовая четверть', kw: 'нос' },
  { name: 'средняя часть', kw: 'средн' },
  { name: 'кормовая четверть', kw: 'корм' },
];
const COAMING_NORM = 20; // комингса в табл. 2 нет — по аналогии с набором (п. 5.4)
const DENT_MAX_F = 20; // оставляемая общая стрелка вмятины, мм (п. 5.6)
const DENT_RATIO = 20; // f / lмин ≤ 1/20 (п. 5.6)
const DENT_REPLACE_F = 60; // по конспекту: больше ~60 мм — замена участка
const PIT_MAX = 50; // единичная раковина глубже 50 % t₀ — обязательная заварка (п. 5.3)
const AREA_PART = 30; // поражено < 30 % — меняют только участок (п. 5.3)

export const STEELS = [
  { grade: 'ВСт3сп', heatMax: 25, re: 'вст ?[3з] ?сп|(?<![а-я])ст ?[3з]' },
  { grade: '09Г2', heatMax: 20, re: '09 ?г ?2' },
  { grade: '10ХСНД', heatMax: 14, re: '10 ?хснд' },
  { grade: 'ЮЗ', heatMax: 0, noHeat: true, re: '(?<![а-я])юз(?![а-я])' },
];
export const ALLOYS = [
  { grade: 'АМг5', re: 'амг ?-?5(?![0-9])' },
  { grade: 'АМг6', re: 'амг ?-?6(?![0-9])' },
  { grade: 'АМг61', re: 'амг ?-?61' },
];

// ---------- способы ремонта ----------

export const METHODS = {
  none: { label: 'Ремонт не требуется: запись в акт и формуляр, наблюдение', works: ['окрас|зачистк|~акт|наблюд|не требу|формуляр'] },
  heat_straighten: { label: 'Тепловая безударная правка на месте (пятна, штрихи)', works: ['правк'] },
  combined_straighten: { label: 'Тепловая комбинированная правка (нагрев + домкрат/скоба)', works: ['правк'] },
  reinforce: { label: 'Подкрепление (накладка, планка той же марки)', works: ['подкрепл|накладк|планк'] },
  replace_part: { label: 'Замена повреждённого участка (вставка)', works: ['вставк|замен|вварк|вырез'] },
  replace_whole: { label: 'Замена конструкции на всей поражённой длине (лист, шпангоут целиком)', works: ['замен'] },
  polymer_pit: { label: 'Зачистка и заделка язвы полимером (наплавкой), окраска', works: ['полимер|заделк|наплавк|зачистк'] },
  weld_pit: { label: 'Обязательная заварка язвы с проверкой на непроницаемость', works: ['завар'] },
  reweld_seam: { label: 'Вырубка дефектного шва и заварка', works: ['вырубк|вырубить|вырубают|строжк', 'завар'] },
};

const TASK_METHODS = {
  1: ['none', 'heat_straighten', 'combined_straighten', 'replace_part'],
  2: ['none', 'reinforce', 'replace_part', 'replace_whole'],
  3: ['none', 'reinforce', 'replace_part', 'replace_whole'],
  4: ['none', 'heat_straighten', 'combined_straighten', 'replace_part'],
  5: ['none', 'polymer_pit', 'weld_pit', 'replace_part'],
  6: ['none', 'reinforce', 'replace_part', 'replace_whole'],
  7: ['none', 'reinforce', 'replace_part', 'replace_whole'],
  8: ['none', 'reweld_seam', 'replace_part'],
  9: ['none', 'reinforce', 'replace_part', 'replace_whole'],
  10: ['none', 'heat_straighten', 'combined_straighten', 'replace_part'],
};
export const methodOptions = (taskId) => TASK_METHODS[taskId].map((code) => ({ code, label: METHODS[code].label }));

export const TASK_TITLES = {
  1: 'Вмятина листа обшивки, длина меньше 1 шпации',
  2: 'Коррозионное разрушение шпангоута',
  3: 'Коррозионный износ стенки комингса',
  4: 'Вмятина листа обшивки, длина <, = или > шпации',
  5: 'Отдельная язва на листе обшивки из сплава',
  6: 'Коррозионное разрушение листа обшивки из сплава',
  7: 'Коррозионный износ корпусной конструкции из сплава',
  8: 'Течь сварного шва цистерны бытовой воды',
  9: 'Коррозионный износ листа обшивки (доля длины листа)',
  10: 'Вмятина листа обшивки и прилегающего шпангоута',
};

// ---------- случайные числа ----------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const int = (rng, lo, hi, step = 1) => lo + step * Math.floor(rng() * (Math.floor((hi - lo) / step) + 1));
/** Целое из [lo, hi], не равное ни одному из avoid (чтобы не было спорных «ровно на границе»). */
function intAvoid(rng, lo, hi, avoid) {
  for (let i = 0; i < 50; i++) {
    const v = int(rng, lo, hi);
    if (!avoid.includes(v)) return v;
  }
  return hi;
}
const steel = (rng, allowYZ = true) => (allowYZ && rng() < 0.1 ? STEELS[3] : pick(rng, STEELS.slice(0, 3)));
const fmt = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
const residual = (T, K) => Math.round(T * (1 - K / 100) * 10) / 10;
const pct = (x) => Math.round(x * 100);
const FRACTIONS = [
  { v: 1 / 10, s: '1/10' }, { v: 1 / 5, s: '1/5' }, { v: 1 / 4, s: '1/4' }, { v: 1 / 3, s: '1/3' },
  { v: 2 / 3, s: '2/3' }, { v: 3 / 4, s: '3/4' }, { v: 1, s: 'вся' },
];

const INTRO =
  'По предложенным данным определить необходимость проведения ремонта на основании норм ' +
  'предельно-допустимых износов, заполнить соответствующие разделы ведомости ремонтных работ. ';

// ---------- генераторы ----------

function genDentSize(rng, spacing, rel) {
  const L = rel === '=' ? spacing : spacing + int(rng, 100, 600, 50);
  const W = int(rng, 250, 700, 50);
  return { L, W };
}
/** Стрелка вмятины: примерно поровну «в норме» и «сверх нормы». */
function dentF(rng, L, W) {
  const allowed = Math.min(Math.min(L, W) / DENT_RATIO, DENT_MAX_F);
  if (rng() < 0.5) return Math.max(3, Math.floor(allowed) - int(rng, 0, Math.floor(allowed) - 5));
  return intAvoid(rng, Math.floor(allowed) + 1, 70, [DENT_REPLACE_F]);
}

const GENERATORS = {
  1(rng) {
    const s = steel(rng);
    const t = pick(rng, [4, 5, 6, 8, 10, 12]);
    const f = intAvoid(rng, Math.max(3, Math.round(2.5 * t)), Math.round(8 * t), [5 * t]);
    return { steel: s.grade, t, f };
  },
  2(rng) {
    const s = steel(rng, false);
    const T = pick(rng, [6, 7, 8, 9, 10]);
    const K = intAvoid(rng, 8, 35, [20]);
    const frac = pick(rng, FRACTIONS.slice(0, 6));
    return { steel: s.grade, T, K, frac: frac.s };
  },
  3(rng) {
    const s = steel(rng, false);
    const T = pick(rng, [6, 8, 10, 12]);
    const K = intAvoid(rng, 8, 35, [COAMING_NORM]);
    return { steel: s.grade, T, K };
  },
  4(rng) {
    const s = steel(rng);
    const t = pick(rng, [5, 6, 8, 10, 12]);
    const spacing = pick(rng, [400, 500, 550, 600]);
    const rel = pick(rng, ['<', '=', '>']);
    if (rel === '<') {
      const f = intAvoid(rng, Math.round(2.5 * t), Math.round(8 * t), [5 * t]);
      return { steel: s.grade, t, spacing, rel, f };
    }
    const { L, W } = genDentSize(rng, spacing, rel);
    const f = dentF(rng, L, W);
    return { steel: s.grade, t, spacing, rel, L, W, f };
  },
  5(rng) {
    const a = pick(rng, ALLOYS);
    const t = pick(rng, [4, 5, 6, 8, 10]);
    const d = int(rng, 5, 50);
    let depth = Math.round(t * int(rng, 15, 85) / 10) / 10;
    if (pct(depth / t) === PIT_MAX) depth = Math.round((depth + 0.2) * 10) / 10;
    return { alloy: a.grade, t, d, depth };
  },
  6(rng) {
    const a = pick(rng, ALLOYS);
    const T = pick(rng, [4, 5, 6, 8]);
    const region = pick(rng, ['bottom', 'side', 'waterline', 'sheer']);
    const zone = int(rng, 0, 2);
    const norm = WEAR_NORMS[region].n[zone];
    const K = intAvoid(rng, Math.max(5, norm - 12), norm + 12, [norm]);
    return { alloy: a.grade, T, region, zone, K };
  },
  7(rng) {
    const a = pick(rng, ALLOYS);
    const T = pick(rng, [3, 4, 5, 6, 8]);
    const structure = pick(rng, ['bulkhead', 'lower_deck', 'upper_deck', 'stringer']);
    const zone = int(rng, 0, 2);
    const norm = WEAR_NORMS[structure].n[zone];
    const K = intAvoid(rng, Math.max(5, norm - 12), norm + 12, [norm]);
    return { alloy: a.grade, T, structure, zone, K };
  },
  8(rng) {
    const s = steel(rng, false);
    const t = pick(rng, [4, 6, 8, 10, 12, 14, 16]);
    const L = int(rng, 80, 900, 10);
    return { steel: s.grade, t, L };
  },
  9(rng) {
    const s = steel(rng, false);
    const T = pick(rng, [6, 8, 10, 12]);
    const region = pick(rng, ['bottom', 'side', 'waterline', 'sheer']);
    const zone = int(rng, 0, 2);
    const norm = WEAR_NORMS[region].n[zone];
    const K = intAvoid(rng, Math.max(5, norm - 12), norm + 12, [norm]);
    const frac = pick(rng, FRACTIONS.slice(1));
    return { steel: s.grade, T, region, zone, K, frac: frac.s };
  },
  10(rng) {
    const s = steel(rng);
    const t = pick(rng, [6, 8, 10, 12]);
    const spacing = pick(rng, [400, 500, 550, 600]);
    const { L, W } = genDentSize(rng, spacing, '>');
    const f = dentF(rng, L, W);
    const frameCrack = rng() < 0.2;
    return { steel: s.grade, t, spacing, L, W, f, frameCrack };
  },
};

// ---------- условия задач ----------

const zoneName = (z) => ZONES[z].name;
const STATEMENTS = {
  1: (p) => `Вмятина листа обшивки корпуса, изготовленного из стали марки ${p.steel}. Стрелка прогиба ${p.f} мм. Tлиста ${p.t} мм. Длина вмятины меньше 1 шпации.`,
  2: (p) => `Коррозионное разрушение шпангоута, изготовленного из стали марки ${p.steel}. Глубина разрушения = ${p.K} % T, длина = ${p.frac === 'вся' ? 'вся' : p.frac} длины шпангоута. Tшп = ${p.T} мм.`,
  3: (p) => `Коррозионный износ стенки комингса грузового люка верхней палубы (средняя часть корабля), сталь ${p.steel}: ${p.K} % T. T = ${p.T} мм.`,
  4: (p) => p.rel === '<'
    ? `Вмятина листа обшивки корпуса, изготовленного из стали марки ${p.steel}. Стрелка прогиба ${p.f} мм. Tлиста ${p.t} мм. Шпация ${p.spacing} мм. Длина вмятины < шпации.`
    : `Вмятина листа обшивки корпуса, изготовленного из стали марки ${p.steel}. Размеры вмятины ${p.L}×${p.W} мм, стрелка прогиба ${p.f} мм. Tлиста ${p.t} мм. Шпация ${p.spacing} мм. Длина вмятины ${p.rel} шпации. Изломов и трещин нет.`,
  5: (p) => `Коррозионное разрушение листа обшивки корпуса, изготовленного из сплава марки ${p.alloy}, в виде отдельной язвы размером ${p.d} мм, глубиной ${fmt(p.depth)} мм. t = ${p.t} мм.`,
  6: (p) => `Коррозионное разрушение листа обшивки (${WEAR_NORMS[p.region].name.replace('наружная обшивка, ', '')}, ${zoneName(p.zone)}), изготовленного из сплава марки ${p.alloy}. Глубина разрушения = ${p.K} % T. T = ${p.T} мм.`,
  7: (p) => `Коррозионный износ корпусной конструкции (${WEAR_NORMS[p.structure].name}, ${zoneName(p.zone)}), изготовленной из сплава марки ${p.alloy}. Степень коррозионного износа = ${p.K} % T. T = ${p.T} мм.`,
  8: (p) => `Течь сварного шва цистерны бытовой воды, изготовленной из стали марки ${p.steel}. Длина текущего сварного шва = ${p.L} мм. Tлиста = ${p.t} мм.`,
  9: (p) => `Коррозионный износ листа обшивки корпуса (${WEAR_NORMS[p.region].name.replace('наружная обшивка, ', '')}, ${zoneName(p.zone)}), изготовленного из стали марки ${p.steel}. Степень коррозионного износа = ${p.K} % T, длина = ${p.frac === 'вся' ? 'вся' : p.frac} длины листа. Tлиста = ${p.T} мм.`,
  10: (p) => `Вмятина листа обшивки и прилегающего шпангоута, сталь ${p.steel}. Размеры вмятины ${p.L}×${p.W} мм, стрелка прогиба ${p.f} мм. Tлиста ${p.t} мм. Шпация ${p.spacing} мм. ${p.frameCrack ? 'В стенке шпангоута обнаружена трещина.' : 'Шпангоут прогнут, трещин нет.'}`,
};

export function generateTask(id, seed = Math.floor(Math.random() * 2 ** 31)) {
  const params = GENERATORS[id](mulberry32(seed + id * 7919));
  return { id, seed, title: TASK_TITLES[id], params, statement: INTRO + STATEMENTS[id](params) };
}

// ---------- решение ----------

const steelOf = (g) => STEELS.find((s) => s.grade === g);
const alloyOf = (g) => ALLOYS.find((a) => a.grade === g);
const fracValue = (s) => FRACTIONS.find((f) => f.s === s).v;
const ACCEPT_STRAIGHTEN = 'замер';
const ACCEPT_TIGHT = 'непроницаем|кероси|вакуум|налив|полив|рентген|(?<![а-я])узк|(?<![а-я])нк(?![а-я])|осмотр|капилляр';

/** Способ ремонта вмятины/бухтины, требующей правки. */
function straightenMethod(s, t, preferred) {
  if (s.noHeat) return { method: 'replace_part', accepted: ['replace_part'], why: `Сталь ${s.grade}: правка с нагревом запрещена (п. 5.10) — замена участка листа.` };
  if (t > s.heatMax) return { method: 'replace_part', accepted: ['replace_part'], why: `${s.grade} толщиной ${t} мм больше ${s.heatMax} мм — тепловая правка не допускается, замена участка.` };
  const other = preferred === 'heat_straighten' ? 'combined_straighten' : 'heat_straighten';
  return { method: preferred, accepted: [preferred, other], why: `${s.grade} толщиной ${t} мм (до ${s.heatMax} мм) правится с нагревом.` };
}

function dentSolve(p, withFrame) {
  const s = steelOf(p.steel);
  const lmin = Math.min(p.L, p.W);
  const allowed = Math.round(Math.min(lmin / DENT_RATIO, DENT_MAX_F) * 10) / 10;
  const ratio = `1/${Math.round(lmin / p.f)}`;
  const crack = withFrame && p.frameCrack;
  const needed = crack || p.f > allowed;
  const facts = [
    `f/lмин = ${p.f}/${lmin} ≈ ${ratio} ${p.f / lmin > 1 / DENT_RATIO ? '>' : '≤'} 1/20`,
    `f = ${p.f} мм ${p.f > DENT_MAX_F ? '>' : '≤'} 20 мм`,
  ];
  let m;
  if (!needed) m = { method: 'none', accepted: ['none'], why: 'Единичная вмятина в пределах норм п. 5.6 — оставить, записать в акт.' };
  else if (s.noHeat) m = straightenMethod(s, p.t, 'combined_straighten');
  else if (crack) m = { method: 'replace_part', accepted: ['replace_part'], why: 'Трещина в шпангоуте — участок шпангоута заменяют (п. 5.18), обшивку правят.' };
  else if (p.f > DENT_REPLACE_F) m = { method: 'replace_part', accepted: ['replace_part', 'combined_straighten'], why: `Стрелка ${p.f} мм больше ~60 мм — по конспекту замена участка (допустима и комбинированная правка).` };
  else m = straightenMethod(s, p.t, 'combined_straighten');
  return { needed, allowed, ratio, facts, crack, ...m };
}

function wearSolve(T, K, norm, partFrac) {
  const t = residual(T, K);
  const needed = K > norm;
  const near = !needed && norm - K <= 2;
  return { t, needed, near, partFrac };
}

const SOLVERS = {
  1(p) {
    const s = steelOf(p.steel);
    const limit = 5 * p.t;
    const needed = p.f > limit;
    const m = needed ? straightenMethod(s, p.t, 'heat_straighten') : { method: 'none', accepted: ['none'], why: 'Бухтина в пределах нормы — запись в акт и формуляр, контроль при следующем доковании.' };
    return {
      needed, ...m, norm: { value: limit, unit: 'мм', label: '[f] = 5t', clauses: ['5.8'] },
      reasoning: [`Длина меньше шпации, набор цел — бухтина (п. 3.10), критерий п. 5.8: правка при f > 5t.`, `5t = 5·${p.t} = ${limit} мм; f = ${p.f} мм ${needed ? '>' : '≤'} ${limit} мм — ремонт ${needed ? 'требуется' : 'не требуется'}.`, m.why],
      row: {
        structure: 'Наружная обшивка, борт …, пояс …, шп. …–…',
        material: `${p.steel}, t = ${p.t} мм`,
        defect: `Бухтина (вмятина менее 1 шпации), f = ${p.f} мм, без трещин`,
        norm: `[f] = 5t = ${limit} мм (п. 5.8); ремонт ${needed ? 'требуется' : 'не требуется'}`,
        works: needed ? (m.method === 'replace_part' ? 'Удалить изоляцию; вырезка участка листа, вварка вставки той же марки и толщины; окраска; восстановить изоляцию' : `Удалить изоляцию с обратной стороны; тепловая безударная правка до f ≤ ${limit} мм; очистка, окраска; восстановить изоляцию`) : 'Не требуются; запись в акт и формуляр, наблюдение',
        acceptance: needed ? (m.method === 'replace_part' ? 'Осмотр и НК швов, испытание на непроницаемость; ОТК, ВП' : 'Замер стрелки после остывания; ОТК, ВП') : '—',
      },
      check: { structure: ['обшивк'], defect: [p.f], accept: m.method === 'replace_part' ? ACCEPT_TIGHT : ACCEPT_STRAIGHTEN },
    };
  },
  2(p) {
    const w = wearSolve(p.T, p.K, 20, fracValue(p.frac));
    const part = w.partFrac * 100 < AREA_PART;
    const m = !w.needed ? { method: 'none', accepted: ['none'] } : part ? { method: 'replace_part', accepted: ['replace_part', 'reinforce'] } : { method: 'replace_whole', accepted: ['replace_whole'] };
    const fracTxt = p.frac === 'вся' ? 'вся длина' : `${p.frac} длины (${pct(w.partFrac)} %)`;
    return {
      needed: w.needed, ...m, norm: { value: 20, unit: '%', label: 'допустимый износ набора', clauses: ['5.3', 'табл. 2'] },
      reasoning: [
        'Шпангоут — набор: допустимый износ 20 % в любом районе (табл. 2), оценивают по наиболее изношенному элементу профиля (п. 4.10).',
        `Остаточная толщина ${fmt(w.t)} мм; ${p.K} % ${w.needed ? '>' : '≤'} 20 % — ремонт ${w.needed ? 'требуется' : 'не требуется'}.`,
        w.needed ? `Поражено ${fracTxt}: ${part ? 'меньше 30 % — меняют только повреждённый участок (вставка) или подкрепляют планкой' : 'больше 30 % — замена шпангоута в пределах поражённой части'} (п. 5.3).` : (w.near ? 'Износ близок к норме — отметить в акте, обязательная дефектация при следующем доковании (п. 5.4).' : 'Зачистить и окрасить.'),
      ],
      row: {
        structure: 'Шпангоут № …, борт …, от … до … пояса',
        material: `${p.steel}, T = ${p.T} мм`,
        defect: `Коррозионный износ стенки ${p.K} % T (ост. ${fmt(w.t)} мм) на ${fracTxt}`,
        norm: `Доп. износ набора 20 % (табл. 2, п. 5.3); ремонт ${w.needed ? 'требуется' : 'не требуется'}`,
        works: !w.needed ? 'Зачистка, грунтовка, окраска; запись в акт' : part ? `Демонтаж мешающего оборудования и изоляции; вырезка повреждённого участка шпангоута; вварка вставки из ${p.steel} того же профиля; зачистка, грунтовка, окраска` : `Демонтаж оборудования и изоляции; замена шпангоута на поражённой длине (стыки на здоровый металл, вразбежку со швами обшивки), сталь ${p.steel}; окраска`,
        acceptance: w.needed ? 'Внешний осмотр швов, НК стыков; ОТК, ВП' : '—',
      },
      check: { structure: ['шпангоут'], defect: [p.K], accept: ACCEPT_TIGHT },
    };
  },
  3(p) {
    const w = wearSolve(p.T, p.K, COAMING_NORM);
    const m = w.needed ? { method: 'replace_part', accepted: ['replace_part'] } : { method: 'none', accepted: ['none'] };
    return {
      needed: w.needed, ...m, norm: { value: COAMING_NORM, unit: '%', label: 'норма по аналогии с набором', clauses: ['5.4'] },
      reasoning: [
        'Комингса в табл. 2 нет — норму берут по сходной конструкции (п. 5.4): стенка комингса работает как балка набора, норма 20 %.',
        `t = T·(1 − K/100) = ${p.T}·(1 − ${p.K}/100) = ${fmt(w.t)} мм; ${p.K} % ${w.needed ? '>' : '≤'} 20 % — ремонт ${w.needed ? 'требуется: замена поражённого участка стенки с проверкой швов на непроницаемость' : 'не требуется: зачистка, окраска'}.`,
      ],
      row: {
        structure: 'Комингс грузового люка, верхняя палуба, шп. …',
        material: `${p.steel}, T = ${p.T} мм`,
        defect: `Коррозионный износ стенки ${p.K} % T (ост. ${fmt(w.t)} мм)`,
        norm: `Норма по аналогии с набором 20 % (п. 5.4, табл. 2); ремонт ${w.needed ? 'требуется' : 'не требуется'}`,
        works: w.needed ? `Демонтаж крышки и уплотнения; вырезка участка стенки; вварка вставки t = ${p.T} мм из ${p.steel}; монтаж крышки, окраска` : 'Зачистка, окраска; запись в акт',
        acceptance: w.needed ? 'Испытание швов керосином, люка — поливом струёй воды; ОТК, ВП' : '—',
      },
      check: { structure: ['комингс'], defect: [p.K], accept: 'кероси|полив|непроницаем|вакуум' },
    };
  },
  4(p) {
    if (p.rel === '<') {
      const r = SOLVERS[1](p);
      r.reasoning[0] = 'Длина вмятины меньше шпации — это бухтина (п. 3.10), решается как задача 1: правка при f > 5t (п. 5.8).';
      return r;
    }
    const d = dentSolve(p, false);
    return {
      needed: d.needed, method: d.method, accepted: d.accepted,
      norm: { value: d.allowed, unit: 'мм', label: 'допустимая стрелка min(lмин/20; 20 мм)', clauses: ['5.6', '5.7'] },
      reasoning: [
        `Длина ${p.rel === '=' ? 'равна' : 'больше'} шпации — вмятина с участием набора; проверить набор (п. 5.18).`,
        `Без правки можно оставить только единичную вмятину с f/lмин ≤ 1/20 и f ≤ 20 мм (п. 5.6): ${d.facts.join('; ')} — ремонт ${d.needed ? 'требуется' : 'не требуется'}.`,
        d.why,
      ],
      row: {
        structure: 'Наружная обшивка, борт …, пояс …, шп. …–…',
        material: `${p.steel}, t = ${p.t} мм`,
        defect: `Вмятина ${p.L}×${p.W} мм (${p.rel === '=' ? 'равна шпации' : 'более шпации'}), f = ${p.f} мм, изломов и трещин нет`,
        norm: `f/l = ${d.ratio}, f = ${p.f} мм; допустимо 1/20 и 20 мм (п. 5.6) — ремонт ${d.needed ? 'требуется' : 'не требуется'}`,
        works: !d.needed ? 'Не требуются; запись в акт, наблюдение' : d.method === 'replace_part' ? 'Осмотр набора; удаление изоляции; вырезка деформированного участка листа, вварка вставки; окраска; восстановление изоляции' : 'Осмотр набора в районе вмятины; удаление изоляции; тепловая комбинированная правка (нагрев + домкрат/скоба) до f/l ≤ 1/20 и f ≤ 20 мм; окраска; восстановление изоляции',
        acceptance: !d.needed ? '—' : d.method === 'replace_part' ? 'НК швов, испытание на непроницаемость; ОТК, ВП' : 'Замер стрелки линейкой; ОТК, ВП',
      },
      check: { structure: ['обшивк'], defect: [p.f], accept: d.method === 'replace_part' ? ACCEPT_TIGHT : ACCEPT_STRAIGHTEN },
    };
  },
  5(p) {
    const depthPct = pct(p.depth / p.t);
    const needed = depthPct > PIT_MAX;
    const kind = p.d <= 2 ? 'точечная коррозия' : p.d <= 50 ? 'язвенная коррозия' : 'коррозия пятнами';
    const m = needed ? { method: 'weld_pit', accepted: ['weld_pit'] } : { method: 'polymer_pit', accepted: ['polymer_pit', 'none'] };
    return {
      needed, ...m, norm: { value: PIT_MAX, unit: '% t₀', label: 'допустимая глубина единичной раковины', clauses: ['5.3'] },
      reasoning: [
        `Размер ${p.d} мм — ${kind} (п. 3.9: до 2 мм точечная, 2–50 мм язва).`,
        `Глубина ${fmt(p.depth)} мм = ${depthPct} % t; ${depthPct} % ${needed ? '>' : '≤'} 50 % (п. 5.3) — ${needed ? 'обязательная заварка с проверкой шва на непроницаемость' : 'обязательная заварка не требуется: зачистка, заделка полимером, окраска, наблюдение'}.`,
        'Сплав: аргонодуговая сварка проволокой АМг; зачистка только нержавеющими щётками или абразивом; проверить изоляцию от стальных деталей (контактная коррозия).',
      ],
      row: {
        structure: 'Наружная обшивка, борт …, шп. …',
        material: `${p.alloy}, t = ${p.t} мм`,
        defect: `Отдельная язва ø ${p.d} мм, глубина ${fmt(p.depth)} мм (${depthPct} % t)`,
        norm: `Глубина ${needed ? '>' : '≤'} 50 % t₀ (п. 5.3) — ${needed ? 'ремонт требуется, заварка обязательна' : 'ремонт не требуется (заделка)'}`,
        works: needed ? 'Зачистка нержавеющей щёткой, разделка, аргонодуговая заварка проволокой АМг, зачистка заподлицо; проверка изоляции от стальных деталей; окраска' : 'Зачистка нержавеющей щёткой, заделка полимерным составом, окраска; наблюдение',
        acceptance: needed ? 'Испытание на непроницаемость (керосин или вакуум-камера), капиллярный контроль; ОТК, ВП' : '—',
      },
      check: { structure: ['обшивк'], defect: [p.d, p.depth], accept: 'непроницаем|кероси|вакуум|капилляр' },
    };
  },
  6(p) {
    const nm = WEAR_NORMS[p.region];
    const norm = nm.n[p.zone];
    const w = wearSolve(p.T, p.K, norm);
    const m = w.needed ? { method: 'replace_part', accepted: ['replace_part', 'replace_whole'] } : { method: 'none', accepted: ['none'] };
    const where = `${nm.name.replace('наружная обшивка, ', '')}, ${zoneName(p.zone)}`;
    return {
      needed: w.needed, ...m, norm: { value: norm, unit: '%', label: `норма табл. 2 (${where})`, clauses: ['5.3', 'табл. 2'] },
      reasoning: [
        `Норма по табл. 2 для района «${where}» — ${norm} %. Отдельных норм для сплавов нет, таблица применяется и к ним (п. 5.2).`,
        `t = ${p.T}·(1 − ${p.K}/100) = ${fmt(w.t)} мм; ${p.K} % ${w.needed ? '>' : '≤'} ${norm} % — ремонт ${w.needed ? 'требуется: замена поражённого участка листа (вставка АМг, аргонодуговая сварка)' : 'не требуется'}.`,
        w.near ? 'Износ близок к норме — замеры ещё в двух сечениях (п. 4.9), запись в акт докового осмотра.' : 'Местные язвы: < 30 % поверхности — заварка, > 30 % — замена; язвы глубже 50 % заваривают обязательно.',
      ],
      row: {
        structure: `Наружная обшивка, ${where}, борт …, шп. …–…`,
        material: `${p.alloy}, T = ${p.T} мм`,
        defect: `Коррозионное разрушение глубиной ${p.K} % T (ост. ${fmt(w.t)} мм)`,
        norm: `Норма ${norm} % (табл. 2, п. 5.3); ремонт ${w.needed ? 'требуется' : 'не требуется'}`,
        works: w.needed ? `Вырезка участка по границам набора; вставка из ${p.alloy} t = ${p.T} мм со скруглёнными углами; аргонодуговая сварка; окраска по схеме для сплавов` : 'Зачистка, окраска; запись в акт',
        acceptance: w.needed ? 'Контроль швов (рентген/капиллярный), испытание на непроницаемость; ОТК, ВП' : '—',
      },
      check: { structure: ['обшивк', nm.kw, ZONES[p.zone].kw], defect: [p.K], accept: ACCEPT_TIGHT },
    };
  },
  7(p) {
    const nm = WEAR_NORMS[p.structure];
    const norm = nm.n[p.zone];
    const w = wearSolve(p.T, p.K, norm);
    const m = w.needed ? { method: 'replace_part', accepted: ['replace_part', 'reinforce', 'replace_whole'] } : { method: 'none', accepted: ['none'] };
    return {
      needed: w.needed, ...m, norm: { value: norm, unit: '%', label: `норма табл. 2 (${nm.name}, ${zoneName(p.zone)})`, clauses: ['5.3', 'табл. 2'] },
      reasoning: [
        `Дана уже вычисленная степень общего износа K — сравниваем с табл. 2: ${nm.name}, ${zoneName(p.zone)} — ${norm} %.`,
        `Остаточная толщина ${fmt(w.t)} мм; ${p.K} % ${w.needed ? '>' : '≤'} ${norm} % — ${w.needed ? 'ремонт требуется: замена (или подкрепление) поражённой части' : 'эксплуатация допускается: зачистка, окраска'}.`,
        w.near ? 'K близко к норме — отметка в акте и обязательная дефектация при следующем доковании.' : '',
      ].filter(Boolean),
      row: {
        structure: `${nm.name[0].toUpperCase() + nm.name.slice(1)}, ${zoneName(p.zone)}, шп. …–…`,
        material: `${p.alloy}, T = ${p.T} мм`,
        defect: `Общий коррозионный износ K = ${p.K} % (ост. ${fmt(w.t)} мм)`,
        norm: `Норма ${norm} % (табл. 2, п. 5.3); ремонт ${w.needed ? 'требуется' : 'не требуется'}`,
        works: w.needed ? `Демонтаж оборудования и изоляции; вырезка поражённого участка; вставка ${p.alloy} t = ${p.T} мм, аргонодуговая сварка; восстановление изоляции; окраска` : 'Зачистка, окраска; запись в акт',
        acceptance: w.needed ? 'Испытание на непроницаемость (полив струёй или керосин); ОТК, ВП' : '—',
      },
      check: { structure: [nm.kw, ZONES[p.zone].kw], defect: [p.K], accept: ACCEPT_TIGHT },
    };
  },
  8(p) {
    const cut = p.L + 100;
    const edge = p.t <= 2 ? 'без разделки' : p.t <= 12 ? 'V-образная разделка' : 'X-образная разделка';
    const edgeRe = p.t <= 2 ? 'без разделк' : p.t <= 12 ? '(?<![а-яa-z])[vу]-? ?(образн|разделк)' : '(?<![а-яa-z])[xх]-? ?(образн|разделк)';
    const back = cut > 300;
    return {
      needed: true, method: 'reweld_seam', accepted: ['reweld_seam'],
      norm: null,
      reasoning: [
        'Цистерна — конструкция группы «а» (в ней жидкость): любая течь недопустима, ремонт нужен всегда (п. 5.15).',
        `Вырубить шов с заходом на здоровый металл (~по 50 мм): ${cut} мм; t = ${p.t} мм — ${edge}.`,
        `Заварка электродами под ${p.steel}: участок ${cut} мм ${back ? '> 300 мм — обратноступенчато' : '≤ 300 мм — в одном направлении'}.`,
        'Испытание наливом воды под напором; покрытие, допущенное для цистерн бытовой воды.',
      ],
      row: {
        structure: 'Цистерна бытовой воды № …, шп. …–…',
        material: `${p.steel}, t = ${p.t} мм`,
        defect: `Течь сварного шва на длине ${p.L} мм`,
        norm: 'Группа «а», течь недопустима (п. 5.15) — ремонт требуется',
        works: `Осушить, очистить, провентилировать; вырубить шов на длине ~${cut} мм; ${edge}; заварка электродами под ${p.steel}${back ? ' обратноступенчато' : ''}; зачистка; покрытие для цистерн бытовой воды`,
        acceptance: 'Испытание цистерны наливом воды под напором; ОТК, ВП',
      },
      check: { structure: ['цистерн'], defect: [p.L], accept: 'налив', works: [edgeRe, ...(back ? ['обратноступенчат'] : [])], normWords: 'недопуст' },
    };
  },
  9(p) {
    const nm = WEAR_NORMS[p.region];
    const norm = nm.n[p.zone];
    const w = wearSolve(p.T, p.K, norm, fracValue(p.frac));
    const part = w.partFrac < 0.5;
    const m = !w.needed ? { method: 'none', accepted: ['none'] } : part ? { method: 'replace_part', accepted: ['replace_part'] } : { method: 'replace_whole', accepted: ['replace_whole'] };
    const where = `${nm.name.replace('наружная обшивка, ', '')}, ${zoneName(p.zone)}`;
    const fracTxt = p.frac === 'вся' ? 'всей длине листа' : `${p.frac} длины листа`;
    return {
      needed: w.needed, ...m, norm: { value: norm, unit: '%', label: `норма табл. 2 (${where})`, clauses: ['5.3', 'табл. 2'] },
      reasoning: [
        `Норма по табл. 2 для района «${where}» — ${norm} %.`,
        `t = ${p.T}·(1 − ${p.K}/100) = ${fmt(w.t)} мм; ${p.K} % ${w.needed ? '>' : '≤'} ${norm} % — ремонт ${w.needed ? 'требуется' : 'не требуется'}.`,
        w.needed ? `Поражено ${fracTxt}: ${part ? 'меньшая часть — замена поражённого участка (вставка) по границам набора' : 'большая часть — замена листа целиком'} (п. 5.3).` : (w.near ? 'K близко к норме — замеры ещё в двух сечениях и отметка в акте (п. 4.9).' : 'Лист годен.'),
      ],
      row: {
        structure: `Наружная обшивка, ${where}, пояс …, шп. …–…`,
        material: `${p.steel}, T = ${p.T} мм`,
        defect: `Коррозионный износ K = ${p.K} % (ост. ${fmt(w.t)} мм) на ${fracTxt}`,
        norm: `Норма ${norm} % (табл. 2, п. 5.3); ремонт ${w.needed ? 'требуется' : 'не требуется'}`,
        works: !w.needed ? 'Зачистка, окраска; запись в акт' : part ? `В доке: разметка, вырезка участка по границам набора; вставка ${p.steel} t = ${p.T} мм по шаблону; сварка обратноступенчато, приварка набора; окраска` : `В доке: замена листа целиком (${p.steel}, t = ${p.T} мм) по шаблону; сварка стыков и пазов, приварка набора; окраска`,
        acceptance: w.needed ? 'Рентген (УЗК) стыковых швов, испытание на непроницаемость; ОТК, ВП' : '—',
      },
      check: { structure: ['обшивк', nm.kw, ZONES[p.zone].kw], defect: [p.K], accept: ACCEPT_TIGHT },
    };
  },
  10(p) {
    const d = dentSolve(p, true);
    return {
      needed: d.needed, method: d.method, accepted: d.accepted,
      norm: { value: d.allowed, unit: 'мм', label: 'допустимая стрелка min(lмин/20; 20 мм)', clauses: ['5.6', '5.18'] },
      reasoning: [
        'Деформирован и шпангоут — вмятина в строгом смысле (п. 3.10); применяют пп. 5.6, 5.7, 5.18.',
        `${d.facts.join('; ')}${d.crack ? '; в шпангоуте трещина' : ''} — ремонт ${d.needed ? 'требуется' : 'не требуется'}.`,
        d.why,
      ],
      row: {
        structure: 'Наружная обшивка и шпангоут № …, борт …, пояс …',
        material: `${p.steel}, t = ${p.t} мм`,
        defect: `Вмятина ${p.L}×${p.W} мм с прогибом шпангоута, f = ${p.f} мм, ${p.frameCrack ? 'трещина в шпангоуте' : 'трещин нет'}`,
        norm: `f/l = ${d.ratio}, f = ${p.f} мм; допустимо 1/20 и 20 мм (пп. 5.6, 5.18) — ремонт ${d.needed ? 'требуется' : 'не требуется'}`,
        works: !d.needed ? 'Не требуются; запись в акт, наблюдение' : d.method === 'replace_part' ? 'Демонтаж изоляции и оборудования; замена участка шпангоута (и при необходимости обшивки), правка обшивки; окраска, восстановление изоляции' : 'Демонтаж изоляции и оборудования; тепловая комбинированная правка шпангоута («треугольники») и обшивки (пятна) с домкратом; окраска, восстановление изоляции',
        acceptance: !d.needed ? '—' : d.method === 'replace_part' ? 'НК швов приварки набора, испытание на непроницаемость; ОТК, ВП' : 'Замер стрелки и отклонения стенки шпангоута; осмотр швов; ОТК, ВП',
      },
      check: { structure: ['обшивк', 'шпангоут'], defect: [p.f], accept: d.method === 'replace_part' ? ACCEPT_TIGHT : ACCEPT_STRAIGHTEN },
    };
  },
};

export function solveTask(id, params) {
  const sol = SOLVERS[id](params);
  const grade = params.steel || params.alloy;
  sol.materialRe = (steelOf(grade) || alloyOf(grade)).re;
  sol.thickness = params.t ?? params.T;
  return sol;
}

// ---------- проверка ответа ----------

const VRR_FIELDS = [
  ['structure', 'Конструкция, район'],
  ['material', 'Материал, толщина'],
  ['defect', 'Дефект и замеры'],
  ['norm', 'Норма и вывод'],
  ['works', 'Перечень работ'],
  ['acceptance', 'Приёмка и испытания'],
];

const BOUND = '(?<![а-яa-z0-9])';
const re = (src) => new RegExp(src.replace(/~/g, BOUND), 'u');
function hasNumber(text, x) {
  const s = String(Math.round(x * 10) / 10);
  const esc = s.replace('.', '[.]');
  return new RegExp(`(^|[^0-9.])(${esc}|${esc}[.]0)(?![0-9])`).test(text);
}
const NEG = /(^|[^а-я])не (требу|нуж|необход)/;
const POS = /требу|нуж|необход/;
const OK_WORDS = /допуска|годен|в норме|в пределах/;

function checkVrr(sol, vrr = {}) {
  const items = [];
  const t = Object.fromEntries(VRR_FIELDS.map(([k]) => [k, normalize(vrr[k] || '')]));
  const add = (field, ok, msg) => items.push({ field, label: VRR_FIELDS.find(([k]) => k === field)[1], ok, msg: ok ? '' : msg });

  const st = sol.check.structure.filter((k) => !re(k).test(t.structure));
  add('structure', !st.length, `Укажите конструкцию и район (образец: ${sol.row.structure}).`);

  const matOk = re(sol.materialRe).test(t.material);
  // Цифры марки (10ХСНД, 09Г2, АМг61) не должны засчитываться как толщина.
  const thOk = hasNumber(t.material.replace(new RegExp(sol.materialRe, 'gu'), ' '), sol.thickness);
  add('material', matOk && thOk, [!matOk && 'не указана марка материала', !thOk && `не указана толщина ${fmt(sol.thickness)} мм`].filter(Boolean).join('; ') + '.');

  const missNum = sol.check.defect.filter((x) => !hasNumber(t.defect, x));
  add('defect', !missNum.length, `Запишите замеры: ${missNum.map(fmt).join(', ')}.`);

  const clauseOk = sol.norm ? sol.norm.clauses.some((c) => t.norm.includes(c)) : /5[.]15/.test(t.norm);
  const wordsOk = sol.check.normWords ? re(sol.check.normWords).test(t.norm) : true;
  const concl = sol.needed ? POS.test(t.norm) && !NEG.test(t.norm) : NEG.test(t.norm) || OK_WORDS.test(t.norm);
  add('norm', clauseOk && concl && wordsOk, [
    !clauseOk && `сошлитесь на пункт Инструкции (${sol.norm ? sol.norm.clauses.join(' или ') : '5.15'})`,
    !wordsOk && 'укажите, что течь недопустима',
    !concl && `вывод должен быть «ремонт ${sol.needed ? 'требуется' : 'не требуется'}»`,
  ].filter(Boolean).join('; ') + '.');

  const worksKw = [...METHODS[sol.method].works, ...(sol.check.works || [])];
  if (sol.method !== 'none') worksKw.push('окрас|покрыти');
  const missWorks = worksKw.filter((k) => !re(k).test(t.works));
  add('works', !missWorks.length, `Образец: ${sol.row.works}.`);

  if (!sol.needed) add('acceptance', true, '');
  else {
    const accOk = re('отк|(?<![а-я])вп(?![а-я])|военн').test(t.acceptance) && re(sol.check.accept).test(t.acceptance);
    add('acceptance', accOk, `Образец: ${sol.row.acceptance}.`);
  }
  return items;
}

/**
 * @param {{id:number, params:object}} task
 * @param {{repairNeeded:boolean, method:string, normValue?:number|string, vrr?:object}} answer
 *   vrr — { structure, material, defect, norm, works, acceptance } (строка ВРР)
 */
export function checkAnswer(task, answer) {
  const sol = solveTask(task.id, task.params);
  const parts = [];

  const decisionOk = answer.repairNeeded === sol.needed;
  parts.push({ name: 'Решение «ремонт нужен / не нужен»', weight: 4, ok: decisionOk, expected: sol.needed ? 'ремонт требуется' : 'ремонт не требуется' });

  const methodOk = sol.accepted.includes(answer.method);
  parts.push({ name: 'Способ ремонта', weight: 3, ok: methodOk, expected: METHODS[sol.method].label });

  if (sol.norm) {
    const got = parseFloat(String(answer.normValue ?? '').replace(',', '.'));
    const tol = Math.max(0.5, Math.abs(sol.norm.value) * 0.03);
    const normOk = Number.isFinite(got) && Math.abs(got - sol.norm.value) <= tol;
    parts.push({ name: 'Норма', weight: 2, ok: normOk, expected: `${fmt(sol.norm.value)} ${sol.norm.unit} — ${sol.norm.label} (п. ${sol.norm.clauses.join(', ')})` });
  }

  for (const v of checkVrr(sol, answer.vrr)) parts.push({ name: `ВРР: ${v.label}`, weight: 1, ok: v.ok, expected: v.msg });

  const total = parts.reduce((s, p) => s + p.weight, 0);
  const got = parts.reduce((s, p) => s + (p.ok ? p.weight : 0), 0);
  const percent = Math.round((got / total) * 100);
  let grade = percent >= 85 ? 5 : percent >= 70 ? 4 : percent >= 50 ? 3 : 2;
  if (!decisionOk) grade = 2; // неверное решение о ремонте — задача не решена
  else if (!methodOk) grade = Math.min(grade, 3);

  return { percent, grade, parts, solution: sol };
}

/** Эталонный ответ — для показа после проверки и для тестов. */
export function referenceAnswer(task) {
  const sol = solveTask(task.id, task.params);
  return { repairNeeded: sol.needed, method: sol.method, normValue: sol.norm ? sol.norm.value : undefined, vrr: { ...sol.row } };
}
