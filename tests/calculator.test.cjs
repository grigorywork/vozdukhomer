// Run from the repository root with node --test tests/calculator.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
new vm.Script(script); // Also catch syntax errors in the browser UI before publication.
const { readSpecification: read, omitRows } = vm.runInNewContext(
  script.slice(0, script.indexOf("const { openWorkbook }")) + "\n({ readSpecification, omitRows })");
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, x + " != " + y);

test("Заявка целиком, привязка фрагментов и сводка", () => {
  const request = "Воздуховод сечением 500х300 нужно 20 метров, ещё такого же 15 метров, круглого диаметром 250 — 10 метров.";
  const r = read(request);
  assert.equal(r.valid, 3);
  assert.equal(r.rows.length, 3);
  assert.equal(r.groups.length, 2);
  assert.equal(r.groups[0].length, 35);
  close(r.groups[0].area, 56);
  close(r.groups[1].area, 2.5 * Math.PI);
  assert.equal(r.ductLength, 45);
  close(r.sum, 56 + 2.5 * Math.PI);
  assert.equal(r.rows[1].item.inherited, true);
  assert.equal(r.rows[1].raw, "ещё такого же 15 метров");
  for (const { index, raw } of r.rows) assert.equal(request.slice(index, index + raw.length), raw);
});

test("Порядок слов, единицы, запятые, количество", () => {
  for (const [source, metres, area] of [
    ["Мне нужно 10 метров воздуховода 500х300", 10, 16],
    ["Сечение 500×300, длина 10 м", 10, 16],
    ["Диаметр 250, длина 10 м", 10, 2.5 * Math.PI],
    ["круглый 250 мм длиной 3 м", 3, 0.75 * Math.PI],
    ["3 воздуховода 500х300 по 2 м", 6, 9.6],
    ["500×300 2 м 3 шт\nещё такого же — 1,5 м", 7.5, 12],
    ["Ø250 2,5 м, Ø250 1.5 м", 4, Math.PI],
    ["500х300 1,5 м,600х300 2,5 м", 4, 6.9],
    ["500×300 2 м, 3 шт", 6, 9.6],
    ["50х30 см 5 м и ещё такого же 3 м", 8, 12.8]
  ]) {
    const r = read(source);
    assert.equal(r.valid, r.rows.length, source);
    close(r.ductLength, metres);
    close(r.sum, area);
  }
});

test("Не подставлять сечение без явной ссылки или после разрыва", () => {
  for (const source of [
    "ещё такого же 4 м", "Ø250 2 м\n4 м", "Ø250 2 м\n\nещё 4 м",
    "Ø250 2 м\nошибка\nещё 4 м", "Ø250 2 м\nЗаглушка Ø250\nещё 4 м",
    "Ø250 2 м\nИтого\nещё 4 м", "Ø250 2 м\nСечение\tДлина\nещё 4 м",
    "Ø250 2 м, ещё круглого 250 мм", "500×300 2 м, ещё такого же диаметра 4 м"
  ]) {
    const r = read(source);
    assert.ok(r.rows.at(-1).error, source);
    assert.ok(!r.rows.at(-1).item, source);
    assert.ok(r.ductLength <= 2, source);
  }
});

test("Не учитывать неоднозначные и некорректные данные", () => {
  for (const source of [
    "500х300 или 600х300 10 м", "500х300 2 м 3 м", "500х300 10 м²",
    "500х300 0 м", "Ø250 -10 м", "Круглый воздуховод 500х300 2 м",
    "Прямоугольный воздуховод Ø250 2 м", "3 воздуховода 500х300 2 м"
  ]) {
    const r = read(source);
    assert.equal(r.sum, 0, source);
    assert.ok(r.rows[0].error, source);
  }
});

test("Таблицы, общая длина и фасонка", () => {
  const r = read("Наименование\tСечение\tЕд. изм.\tКол-во\nВоздуховод\t500х300\tм\t12,5\nЗаглушка\t500х300\tшт\t2");
  assert.equal(r.valid, 2);
  assert.equal(r.groups.length, 1);
  close(r.ductLength, 12.5);
  close(r.groups[0].area, 20);
  close(r.sum, 20.3);
  const csv = read("Ширина;Высота;Общая длина;Кол-во\n500;300;6;3");
  close(csv.sum, 9.6);
  const sizes = read("50×30 см 3 м\n500х300 2 м\n300х500 1 м\nØ500 2 м");
  assert.equal(sizes.groups.length, 3);
  close(sizes.groups[0].length, 5);
});

test("Примеры в справке с фасонными деталями", () => {
  const snippets = [...html.matchAll(/<li><code>([^<]+)<\/code>/g)];
  assert.ok(snippets.length >= 10);
  for (const [, source] of snippets) {
    const r = read(source);
    assert.equal(r.valid, 1, source);
    assert.equal(r.rows.length, 1, source);
    assert.ok(r.sum > 0, source);
  }
});

test("Удаление и возврат отдельных фраз сохраняют исходное сечение и пунктуацию", () => {
  const text = "Ø200 2 м, 500×300 5 м, ещё такого же 1,5 м 2 шт, Ø250 10 м.";
  const rows = read(text).rows;
  assert.equal(rows.length, 4);
  const removed = new Set([1]);
  const current = () => omitRows(text, rows, removed);
  const r = read(current());
  assert.equal(r.valid, 3);
  close(r.rows[1].item.area, 4.8);
  close(r.ductLength, 15);
  removed.add(0);
  removed.add(3);
  close(read(current()).sum, 4.8);
  removed.delete(1);
  close(read(current()).sum, 12.8);
  removed.clear();
  assert.equal(current(), text);
});

test("Удаление строк сохраняет заголовки Excel, пустые строки и размеры продолжения", () => {
  const text = "Ø250 6 м\nещё 3 м\n\nНаименование\tСечение\tДлина\nВоздуховод\t500х300\t10\nИтого";
  const rows = read(text).rows;
  const result = omitRows(text, rows, new Set([0, 2]));
  assert.equal(result, "\nØ250 3 м\n\nНаименование\tСечение\tДлина\n\nИтого");
  close(read(result).sum, 0.75 * Math.PI);
  assert.equal(omitRows(text, rows, new Set()), text);
});
