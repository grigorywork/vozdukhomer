// Run from the repository root with node --test tests/calculator.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
new vm.Script(script); // Also catch syntax errors in the browser UI before publication.
const { readSpecification: read, omitRows, keepParts } = vm.runInNewContext(
  script.slice(0, script.indexOf("const { openWorkbook }")) + "\n({ readSpecification, omitRows, keepParts })");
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

test("Варианты текста, единицы и опечатки", () => {
  for (const [source, canonical] of [
    ["преход 200 на 300 длиной 400 мм", "Переход Ø200 → Ø300 L400"],
    ["перех. с 200 на 300 L=400 2 шт", "Переход Ø200 → Ø300 L400 2 шт"],
    ["Переход 500 на 300 на 400 на 200 L350", "Переход 500×300 → 400×200 L350"],
    ["Переход 500 на 300 на Ø250 длина 300 мм", "Переход 500×300 → Ø250 L300"],
    ["В/в 500 на 300 4 м.п.", "500×300 4 м"],
    ["3 шт х 2 м воздуховода 500 на 300", "500×300 6 м"],
    ["Возд. 600х300 4 м × 2 шт", "600×300 8 м"],
    ["Мне надо 8 погонных метров воздуховода 500 на 250", "500×250 8 м"],
    ["Прошу посчитать 5 м Ø250", "Ø250 5 м"],
    ["д. 160 4,5 пог.м.", "Ø160 4.5 м"],
    ["Отв. Ø250 90° R375", "Отвод Ø250 90° R375"]
  ]) {
    const r = read(source);
    assert.equal(r.valid, 1, source);
    close(r.sum, read(canonical).sum);
  }
  const short = read("преход 200 на 300");
  assert.match(short.rows[0].error, /длину перехода/);
  assert.equal(short.sum, 0);
});

test("Полные заголовки ВОР, коды и встроенный фильтр", () => {
  const names = [
    "Система противодымной вентиляции ДП7.3б (Подпор в шахту (верхняя зона))",
    "Вытяжная вентиляция В10 (Склад)",
    "Система приточной вентиляции П6.2",
    "Дымоудаление ДУ-12",
    "ДП5.1.7а", "В2", "ДВ3"
  ];
  const source = names.map(title => "| " + title + " |\n| --- |\nВентилятор осевой\n500×300 2 м\nЗаглушка 500×300 2 шт").join("\n");
  const original = read(source);
  const filtered = keepParts(source, original);
  assert.equal(filtered.removed, names.length);
  assert.ok(!filtered.text.includes("Вентилятор"));
  const r = read(filtered.text);
  assert.equal(r.rows.length, names.length * 2);
  assert.equal(r.groups.length, names.length);
  names.forEach((system, i) => {
    assert.equal(r.groups[i].system, system);
    assert.equal(r.rows[i * 2 + 1].item.system, system);
  });
  close(r.sum, original.sum);
});

test("Система из объединённой колонки не исчезает при удалении первой строки", () => {
  const text = "Наименование системы\tНаименование\tСечение\tЕд. изм.\tКол-во\nВ2\tВентилятор\t-\tшт\t1\n\tВоздуховод\t500×300\tм\t12,5\n\tЗаглушка\t500×300\tшт\t2\nДВ3\tВоздуховод\t500×300\tм\t8\nпреход 200 на 300";
  const result = read(keepParts(text, read(text)).text);
  assert.equal(result.groups.length, 2);
  assert.equal(result.groups[0].system, "В2");
  assert.equal(result.groups[1].system, "ДВ3");
  assert.equal(result.rows[1].item.system, "В2");
  assert.equal(result.rows.at(-1).system, "ДВ3");
  assert.match(result.rows.at(-1).error, /длину перехода/);
  close(result.sum, 33.1);
});

test("Автоматический разбор сокращений воздуховода", () => {
  for (const prefix of ["воздуховод 400", "Возд. 400", "В/В 400", "ВВ 400", "Ø400", "Д400", "Воздуховод 400 мм", "Воздуховод ф400"]) {
    const partial = read(prefix);
    assert.equal(partial.recognized, 1, prefix);
    assert.equal(partial.valid, 0, prefix);
    close(partial.rows[0].draft.section.d, .4);
    for (const length of ["6 м", "6м.п.", "6 пог.м.", "L6000 мм", "длиной 6 метров"]) {
      const result = read(prefix + " " + length);
      assert.equal(result.valid, 1, prefix + " " + length);
      close(result.ductLength, 6);
      close(result.sum, 2.4 * Math.PI);
    }
  }
  close(read("3 воздуховода 400 по 1,25 м").ductLength, 3.75);
  close(read("Воздуховод 400х300х1000 мм 2шт").sum, 2.8);
});

test("Среднее число тройника задаёт диаметр магистрали", () => {
  const full = read("Тройник Ø500 L600 → Ø400 L250 2 шт").sum;
  assert.ok(full > 0);
  for (const token of ["-", "–", "—", " / ", "×", "х", "x", "*", " на ", " "]) {
    const prefix = "тройник " + ["400", "500", "400"].join(token);
    const partial = read(prefix + " 1шт\\");
    assert.equal(partial.recognized, 1, prefix);
    assert.equal(partial.valid, 0, prefix);
    const draft = partial.rows[0].draft;
    close(draft.section.d, .5);
    close(draft.branches[0].section.d, .4);
    assert.equal(draft.quantity, 1);
    for (const suffix of [" L1=600 L2=250 2 шт", " 2шт L600 L250", ", длина магистрали 600 мм, длина ответвления 250 мм 2 шт"]) {
      const r = read(prefix + suffix);
      assert.equal(r.valid, 1, prefix + suffix);
      close(r.sum, full);
    }
  }
  assert.equal(read("Тройник 315-500-400 L600 L200").valid, 0);
  assert.equal(read("воздуховод 400, тройник 400-500-400 1шт").recognized, 2);
});

test("Короткие размеры в колонках ВОР и в перечне фасонки", () => {
  const sheet = read("Наименование\tСечение\tЕд. изм.\tКол-во\nДВ3\nТройник\t400-500-400\tшт\t2\nВоздуховод\t400\tм\t6");
  assert.equal(sheet.recognized, 2);
  assert.equal(sheet.valid, 1);
  assert.equal(sheet.rows[0].system, "ДВ3");
  close(sheet.rows[0].draft.section.d, .5);
  close(sheet.rows[0].draft.branches[0].section.d, .4);
  assert.equal(sheet.rows[0].draft.quantity, 2);
  close(sheet.sum, 2.4 * Math.PI);
  const full = read("Наименование\tСечение\tДлина, мм\tДлина ответвления, мм\tКол-во\nТройник\t400-500-400\t600\t250\t2");
  close(full.sum, read("Тройник Ø500 L600 → Ø400 L250 2 шт").sum);
  for (const bend of ["отвод 400-90", "отвод 90° ф400", "отвод 400/90", "отвод 90 400", "колено 400 90 градусов"]) {
    const r = read(bend + " 2шт");
    assert.equal(r.rows[0].draft.angle, 90, bend);
    close(r.rows[0].draft.section.d, .4);
    assert.equal(r.rows[0].draft.quantity, 2);
    close(read(bend + " R600 2шт").sum, read("Отвод Ø400 90° R600 2 шт").sum);
  }
  close(read("Заглушка 400 — 3 шт").sum, .12 * Math.PI);
});

test("Вставленный шаблон не влияет на результат до подтверждения", () => {
  const cross = "Крестовина 600×300 L500 → 300×200 L150";
  const source = ["В2", cross, "[Шаблон] " + cross, "[Шаблон] Воздуховод Ø250 6 м"].join("\n");
  const r = read(source);
  assert.equal(r.templateCount, 2);
  assert.equal(r.valid, 1);
  assert.equal(r.recognized, 1);
  assert.equal(r.ductLength, 0);
  assert.equal(r.groups.length, 0);
  assert.equal(r.rows[1].item, undefined);
  assert.equal(r.rows[1].templateItem.kind, "cross");
  assert.equal(r.rows[1].system, "В2");
  close(r.sum, read(cross).sum);
  assert.equal(keepParts(source, r).text, source);
  close(read(source.replace("[Шаблон] ", "")).sum, 2 * r.sum);
});

test("Отводы с сокращениями угла, тире перед количеством и дописанным радиусом", () => {
  for (const source of [
    "отвод 250 90гр -50 шт", "ОТВОД 250 90 ГР. — 50 ШТ.",
    "отв. Ø250 90 град. - 50 штук", "колено ф250/90гр–50шт",
    "Отвод 250-90°-50шт", "отвод 250х90гр. 50 шт",
    "отвод 90гр 250-50шт", "отвод 90° ф250, 50 шт",
    "отвод Д250 90 градусов −50шт", "Отвод 250 мм 90гр.-50шт",
    "Отв.250 90º 50 шт.", "отвод 250 на 90гр -50 шт"
  ]) {
    const r = read(source);
    assert.equal(r.recognized, 1, source);
    assert.equal(r.valid, 0, source);
    assert.equal(r.sum, 0, source);
    assert.match(r.rows[0].error, /радиус/, source);
    const { section, angle, quantity } = r.rows[0].draft;
    close(section.d, .25);
    assert.equal(angle, 90, source);
    assert.equal(quantity, 50, source);
    const filled = read(source + " R375");
    assert.equal(filled.valid, 1, source);
    close(filled.sum, Math.PI * .25 * .375 * Math.PI / 2 * 50);
  }
  const r = read("отвод 500х300 45гр. R400 -12шт");
  close(r.sum, 1.6 * .4 * Math.PI / 4 * 12);
  for (const count of ["0", "1,5", "2.5"]) {
    for (const tail of ["R375 -" + count + "шт", "-" + count + "шт R375"]) {
      const invalid = read("отвод 250 90гр " + tail);
      assert.equal(invalid.valid, 0, tail);
      assert.equal(invalid.sum, 0, tail);
    }
  }
  const sheet = read("Наименование\tСечение\tРадиус, мм\tКол-во\nОтвод 90гр.\t250\t375\t50");
  close(sheet.sum, Math.PI * .25 * .375 * Math.PI / 2 * 50);
});
