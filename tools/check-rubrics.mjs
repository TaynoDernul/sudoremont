// Проверка рубрик: node tools/check-rubrics.mjs
// 1) у каждого теоретического вопроса есть рубрика, шаблоны компилируются;
// 2) эталонный ответ получает 100% и не срабатывает ни одна ловушка;
// 3) чужие эталоны и пустой ответ получают низкий балл (рубрика различает вопросы).
import { readFileSync } from 'node:fs';
import { scoreAnswer } from '../src/rubric.js';

const root = new URL('../data/', import.meta.url);
const questions = JSON.parse(readFileSync(new URL('questions.json', root), 'utf8'));
const rubrics = JSON.parse(readFileSync(new URL('rubrics.json', root), 'utf8'));

const CROSS_LIMIT = 50; // чужой эталон не должен набирать больше, %
// Вопросы на одну тему законно пересекаются (наплавка, ПК ПЛ, коррозия и ЭХЗ) — для них порог мягче.
const RELATED = [[12, 13], [13, 35], [21, 22], [27, 28], [33, 35], [34, 35], [21, 30], [22, 29]];
const RELATED_LIMIT = 70;
const limitFor = (a, b) =>
  RELATED.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? RELATED_LIMIT : CROSS_LIMIT;
let problems = 0;
const fail = (msg) => { problems++; console.log('  ✗ ' + msg); };

const byId = new Map(rubrics.questions.map((r) => [r.id, r]));

for (const q of questions.theory) {
  const r = byId.get(q.id);
  console.log(`Вопрос ${q.id}: ${q.question.slice(0, 70)}`);
  if (!r) { fail('нет рубрики'); continue; }
  if (r.points.length < 5 || r.points.length > 13) fail(`пунктов ${r.points.length} (нужно 5–13)`);
  if (!r.points.some((p) => p.critical)) fail('нет ни одного обязательного (critical) пункта');
  for (const p of r.points) {
    if (!(p.weight > 0)) fail(`${p.id}: вес не задан`);
    if ((p.need || 1) > p.kw.length) fail(`${p.id}: need больше числа шаблонов`);
  }

  let res;
  try { res = scoreAnswer(r, q.reference_answer); } catch (e) { fail('шаблон не компилируется: ' + e.message); continue; }
  for (const p of [...res.partial, ...res.missed]) fail(`эталон не покрывает ${p.id} (${Math.round(p.coverage * 100)}%): ${p.text}`);
  for (const e of res.errors) fail('ловушка срабатывает на эталоне: ' + e);

  const empty = scoreAnswer(r, '');
  if (empty.percent !== 0) fail(`пустой ответ даёт ${empty.percent}%`);

  let worst = { percent: 0, over: 0 };
  for (const other of questions.theory) {
    if (other.id === q.id) continue;
    const s = scoreAnswer(r, other.reference_answer);
    const over = s.percent - limitFor(q.id, other.id);
    if (over > worst.over || (worst.over <= 0 && s.percent > worst.percent)) worst = { percent: s.percent, id: other.id, over };
  }
  const mark = worst.over > 0 ? '✗' : '·';
  if (worst.over > 0) problems++;
  console.log(`  ${mark} эталон ${res.percent}% → ${res.grade}; лучший чужой эталон: №${worst.id} — ${worst.percent}%`);
}

const extra = rubrics.questions.filter((r) => !questions.theory.some((q) => q.id === r.id));
for (const r of extra) { problems++; console.log(`✗ рубрика ${r.id} без вопроса`); }

console.log(problems ? `\nПроблем: ${problems}` : '\nВсе рубрики в порядке');
process.exit(problems ? 1 : 0);
