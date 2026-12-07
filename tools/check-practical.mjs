// Тесты практических задач: node tools/check-practical.mjs
// 1) примеры из data/answers.md решаются так же, как в эталоне;
// 2) на случайных билетах эталонный ответ получает 5, неверное решение — 2;
// 3) проверка ВРР ловит типичные пропуски.
import assert from 'node:assert/strict';
import { generateTask, solveTask, checkAnswer, referenceAnswer, methodOptions } from '../src/practical.js';

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; } catch (e) { failures.push(`${name}: ${e.message}`); }
}
const task = (id, params) => ({ id, params });

// ---------- 1. примеры из эталона ----------

const EXAMPLES = [
  ['P1 09Г2 t6 f40 → правка', 1, { steel: '09Г2', t: 6, f: 40 }, { needed: true, method: 'heat_straighten', norm: 30 }],
  ['P1 09Г2 t6 f25 → не нужен', 1, { steel: '09Г2', t: 6, f: 25 }, { needed: false, method: 'none', norm: 30 }],
  ['P1 ЮЗ → замена, не правка', 1, { steel: 'ЮЗ', t: 6, f: 40 }, { needed: true, method: 'replace_part' }],
  ['P2 10ХСНД 25% на 1/5 → участок', 2, { steel: '10ХСНД', T: 8, K: 25, frac: '1/5' }, { needed: true, method: 'replace_part', norm: 20, row: 'ост. 6 мм' }],
  ['P2 25% на 1/3 → весь шпангоут', 2, { steel: '10ХСНД', T: 8, K: 25, frac: '1/3' }, { needed: true, method: 'replace_whole' }],
  ['P3 T10 25% → t 7,5, замена', 3, { steel: '09Г2', T: 10, K: 25 }, { needed: true, method: 'replace_part', norm: 20, row: 'ост. 7,5 мм' }],
  ['P4 ВСт3сп 700×400 f30 → 1/13, правка', 4, { steel: 'ВСт3сп', t: 8, spacing: 500, rel: '>', L: 700, W: 400, f: 30 }, { needed: true, method: 'combined_straighten', norm: 20, row: '1/13' }],
  ['P4 < шпации → как бухтина', 4, { steel: 'ВСт3сп', t: 8, spacing: 500, rel: '<', f: 35 }, { needed: false, method: 'none', norm: 40 }],
  ['P5 АМг61 t6 язва 3,5 мм → 58%, заварка', 5, { alloy: 'АМг61', t: 6, d: 30, depth: 3.5 }, { needed: true, method: 'weld_pit', norm: 50, row: '58 %' }],
  ['P6 АМг61 ВЛ 35% → норма 25, ост. 3,9', 6, { alloy: 'АМг61', T: 6, region: 'waterline', zone: 1, K: 35 }, { needed: true, method: 'replace_part', norm: 25, row: 'ост. 3,9 мм' }],
  ['P7 переборка АМг5 32% → ост. 3,4', 7, { alloy: 'АМг5', T: 5, structure: 'bulkhead', zone: 1, K: 32 }, { needed: true, method: 'replace_part', norm: 30, row: 'ост. 3,4 мм' }],
  ['P7 переборка 25% → не нужен', 7, { alloy: 'АМг5', T: 5, structure: 'bulkhead', zone: 1, K: 25 }, { needed: false, method: 'none' }],
  ['P8 ВСт3сп t8 250 мм → вырубка 350, V', 8, { steel: 'ВСт3сп', t: 8, L: 250 }, { needed: true, method: 'reweld_seam', row: '350 мм' }],
  ['P8 t14 → X-разделка', 8, { steel: 'ВСт3сп', t: 14, L: 150 }, { needed: true, row: 'X-образная' }],
  ['P9 10ХСНД днище средн. 24% на 1/3 → участок', 9, { steel: '10ХСНД', T: 10, region: 'bottom', zone: 1, K: 24, frac: '1/3' }, { needed: true, method: 'replace_part', norm: 20, row: 'ост. 7,6 мм' }],
  ['P9 то же в корме → не нужен (норма 30)', 9, { steel: '10ХСНД', T: 10, region: 'bottom', zone: 2, K: 24, frac: '1/3' }, { needed: false, norm: 30 }],
  ['P10 09Г2 900×600 f35 → 1/17, правка', 10, { steel: '09Г2', t: 8, spacing: 500, L: 900, W: 600, f: 35, frameCrack: false }, { needed: true, method: 'combined_straighten', norm: 20, row: '1/17' }],
  ['P10 трещина шпангоута → замена участка', 10, { steel: '09Г2', t: 8, spacing: 500, L: 900, W: 600, f: 15, frameCrack: true }, { needed: true, method: 'replace_part' }],
  ['P10 малая вмятина → не нужен', 10, { steel: '09Г2', t: 8, spacing: 500, L: 900, W: 600, f: 15, frameCrack: false }, { needed: false, method: 'none' }],
];

for (const [name, id, params, exp] of EXAMPLES) {
  test(name, () => {
    const s = solveTask(id, params);
    assert.equal(s.needed, exp.needed, 'решение о ремонте');
    if (exp.method) assert.equal(s.method, exp.method, 'способ');
    if (exp.norm !== undefined) assert.equal(s.norm.value, exp.norm, 'норма');
    if (exp.row) assert.ok(Object.values(s.row).join(' | ').includes(exp.row), `в строке ВРР нет «${exp.row}»: ${Object.values(s.row).join(' | ')}`);
  });
}

// ---------- 2. случайные билеты ----------

const N = 400;
const stats = {};
for (let id = 1; id <= 10; id++) {
  stats[id] = { needed: 0, total: 0, methods: new Set() };
  for (let seed = 0; seed < N; seed++) {
    const t = generateTask(id, seed);
    const name = `P${id} seed ${seed}`;
    test(name + ': условие', () => {
      assert.ok(!/undefined|NaN|\[object/.test(t.statement), t.statement);
      assert.deepEqual(generateTask(id, seed).params, t.params, 'одно зерно — один билет');
    });
    const ref = referenceAnswer(t);
    stats[id].total++;
    if (ref.repairNeeded) stats[id].needed++;
    stats[id].methods.add(ref.method);
    test(name + ': эталон → 5', () => {
      assert.ok(methodOptions(id).some((o) => o.code === ref.method), `способа ${ref.method} нет в списке вариантов`);
      const r = checkAnswer(t, ref);
      const bad = r.parts.filter((p) => !p.ok).map((p) => `${p.name}: ${p.expected}`);
      assert.equal(r.percent, 100, bad.join(' / '));
      assert.equal(r.grade, 5);
    });
    test(name + ': неверное решение → 2', () => {
      const r = checkAnswer(t, { ...ref, repairNeeded: !ref.repairNeeded });
      assert.equal(r.grade, 2);
    });
  }
}

// ---------- 3. проверка ВРР ----------

const p1 = task(1, { steel: '09Г2', t: 6, f: 40 });
test('ВРР: ответ студента своими словами засчитывается', () => {
  const r = checkAnswer(p1, {
    repairNeeded: true, method: 'heat_straighten', normValue: '30',
    vrr: {
      structure: 'Наружная обшивка ЛБ, 3 пояс, шп. 45-46',
      material: 'Сталь 09Г2, толщина 6 мм',
      defect: 'Бухтина, стрелка прогиба 40 мм, трещин нет',
      norm: 'Допустимо 5t = 30 мм по п.5.8 Инструкции, стрелка больше — ремонт нужен',
      works: 'Снять изоляцию, тепловая правка пятнами, зачистка и окраска',
      acceptance: 'Замер стрелки после остывания, предъявить ОТК и ВП',
    },
  });
  assert.equal(r.percent, 100, r.parts.filter((p) => !p.ok).map((p) => p.name + ': ' + p.expected).join(' / '));
});
test('ВРР: пропуски находятся', () => {
  const r = checkAnswer(p1, {
    repairNeeded: true, method: 'heat_straighten', normValue: 30,
    vrr: { structure: 'Борт', material: '09Г2', defect: 'Вмятина', norm: 'Ремонт не требуется', works: 'Правка', acceptance: 'ОТК' },
  });
  const failed = r.parts.filter((p) => !p.ok).map((p) => p.name);
  for (const f of ['ВРР: Конструкция, район', 'ВРР: Материал, толщина', 'ВРР: Дефект и замеры', 'ВРР: Норма и вывод', 'ВРР: Перечень работ', 'ВРР: Приёмка и испытания']) {
    assert.ok(failed.includes(f), `не пойман пропуск: ${f}`);
  }
  assert.equal(r.grade, 3);
});
test('ВРР: цифры марки не засчитываются как толщина (10ХСНД 8 мм при T = 10)', () => {
  const t = task(9, { steel: '10ХСНД', T: 10, region: 'bottom', zone: 1, K: 24, frac: '1/3' });
  const ref = referenceAnswer(t);
  const wrong = checkAnswer(t, { ...ref, vrr: { ...ref.vrr, material: '10ХСНД 8 мм' } });
  assert.ok(!wrong.parts.find((p) => p.name === 'ВРР: Материал, толщина').ok);
  const right = checkAnswer(t, { ...ref, vrr: { ...ref.vrr, material: '10ХСНД, 10 мм' } });
  assert.ok(right.parts.find((p) => p.name === 'ВРР: Материал, толщина').ok);
});
test('Неверный способ → не выше 3', () => {
  const r = checkAnswer(p1, { ...referenceAnswer(p1), method: 'replace_whole' });
  assert.ok(r.grade <= 3);
});
test('Норма с запятой и допуском округления', () => {
  const t = task(6, { alloy: 'АМг61', T: 6, region: 'waterline', zone: 1, K: 35 });
  assert.ok(checkAnswer(t, { ...referenceAnswer(t), normValue: '25,0' }).parts.find((p) => p.name === 'Норма').ok);
  assert.ok(!checkAnswer(t, { ...referenceAnswer(t), normValue: '30' }).parts.find((p) => p.name === 'Норма').ok);
});
test('P8: нет X-разделки для t > 12 мм — замечание в работах', () => {
  const t = task(8, { steel: 'ВСт3сп', t: 14, L: 400 });
  const ref = referenceAnswer(t);
  const r = checkAnswer(t, { ...ref, vrr: { ...ref.vrr, works: 'Вырубить шов, V-образная разделка, заварка, окраска' } });
  assert.ok(!r.parts.find((p) => p.name === 'ВРР: Перечень работ').ok);
});

// ---------- итог ----------

console.log('Доля билетов «ремонт нужен» и встречающиеся способы:');
for (const [id, s] of Object.entries(stats)) {
  console.log(`  P${id}: ${Math.round((100 * s.needed) / s.total)} %  ${[...s.methods].join(', ')}`);
}
console.log(`\nПройдено: ${passed}, провалено: ${failures.length}`);
for (const f of failures.slice(0, 25)) console.log('  ✗ ' + f);
process.exit(failures.length ? 1 : 0);
