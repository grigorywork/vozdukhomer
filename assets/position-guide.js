// The calculator owns the source, preview and save logic. This view only explains its values.
window.openPositionGuide = function openPositionGuide({ row, text, preview, save }) {
  const guides = {
    duct: ["Прямой воздуховод", "Измерьте длину между торцами вдоль оси воздуховода."],
    round: ["Круглый воздуховод", "Измерьте длину между торцами вдоль оси воздуховода."],
    tee: ["Тройник", "L1 измеряют между торцами магистрали. L2 — от её наружной стенки до конца ответвления."],
    cross: ["Крестовина", "L1 — полная длина магистрали. L2 и L3 измеряют от наружной стенки до конца каждой ветки."],
    elbow: ["Отвод", "Угол α показывает, на сколько градусов поворачивает поток. Радиус R измеряют от центра изгиба до осевой линии."],
    transition: ["Переход", "Измерьте сечения на обоих торцах. L — расстояние между торцами вдоль оси перехода."],
    branch: ["Врезка", "Измерьте L от наружной стенки магистрали до свободного торца врезки."],
    offset: ["Утка", "L измеряют от торца до торца вдоль оси входа. S — расстояние между параллельными осями."],
    bends: ["Утка из двух отводов", "Угол и радиус по оси относятся к каждому отводу. L — длина только прямой вставки между ними."],
    cap: ["Заглушка", "По торцу измерьте диаметр или обе стороны прямоугольника. Для заглушки длина не нужна."],
    flange: ["Фланец", "Измерьте наружный край рамки и внутренний проём. В расчёт входит площадь рамки без проёма."]
  };
  const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 6 });
  const area = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const mm = n => Number.isFinite(n) ? number.format(n * 1000) + " мм" : "Укажите размер";
  function node(tag, cls, value) {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (value !== undefined) element.textContent = value;
    return element;
  }
  const dialog = node("dialog", "pg");
  dialog.setAttribute("aria-labelledby", "pg-title");
  const css = node("style", "", `
    dialog.pg { width: min(568px, calc(100% - 24px)); max-height: 92dvh; }
    .pg .dialog-heading { padding: 14px 18px; }
    .pg .dialog-body { padding: 0 18px 12px; }
    .pg label { display: block; font-size: 13px; font-weight: 600; }
    .pg textarea { height: 66px; min-height: 54px; resize: vertical; font: 14px/1.45 Consolas, monospace; padding: 10px 12px; margin: 6px 0 12px; background: #fff; border: 1px solid #cdd8ea; border-radius: 10px; white-space: pre-wrap; overflow-wrap: anywhere; }
    .pg textarea:focus { border-color: #5584ef; box-shadow: 0 0 0 3px #385ce814; }
    .pg .pg-image { background: #f4f8ff; border-radius: 12px; width: 100%; }
    .pg img { display: block; width: min(100%, 406px); height: auto; margin: auto; }
    .pg .pg-tip { margin: 9px 0; font-size: 13px; }
    .pg .pg-metrics { margin: 0; font-size: 13px; }
    .pg .pg-metrics div { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; padding: 5px 0; border-top: 1px solid var(--line); }
    .pg dd { margin: 0; color: var(--ink); font-weight: 630; text-align: right; overflow-wrap: anywhere; }
    .pg .pg-alert { color: var(--amber); background: var(--amber-wash); border-radius: 9px; font-size: 13px; margin-bottom: 10px; padding: 8px 11px; overflow-wrap: anywhere; }
    .pg .pg-actions { position: sticky; bottom: 0; display: flex; align-items: center; gap: 10px; padding: 12px 18px; background: white; border-top: 1px solid var(--line); }
    .pg output { flex: 1; font-size: 13px; color: var(--secondary); overflow-wrap: anywhere; }
    .pg output strong { display: block; color: var(--blue); font-size: 20px; letter-spacing: -.03em; }
    .pg .pg-save { background: var(--blue); color: white; border-color: transparent; padding-inline: 18px; }
    .pg .pg-save:hover:enabled { color: white; background: #144ac1; }
    @media (max-width: 430px) {
      .pg .dialog-heading, .pg .dialog-body, .pg .pg-actions { padding-inline: 12px; }
      .pg .pg-metrics, .pg .pg-tip { font-size: 12px; }
      .pg .pg-actions { gap: 6px; }
      .pg .pg-save { padding-inline: 11px; }
    }`);
  const header = node("div", "dialog-heading");
  const title = node("h2");
  title.id = "pg-title";
  const close = node("button", "button small", "Закрыть");
  close.onclick = () => dialog.close();
  header.append(title, close);
  const body = node("div", "dialog-body");
  const label = node("label", "", "Строка позиции");
  const source = node("textarea");
  source.id = "pg-source";
  source.spellcheck = false;
  source.value = text;
  label.htmlFor = source.id;
  const alert = node("div", "pg-alert");
  alert.setAttribute("role", "status");
  const picture = node("div", "pg-image");
  const image = node("img");
  picture.append(image);
  const tip = node("p", "pg-tip");
  const metrics = node("dl", "pg-metrics");
  body.append(label, source, alert, picture, tip, metrics);
  const footer = node("div", "pg-actions");
  const total = node("output");
  const submit = node("button", "button pg-save", row.templateItem ? "Применить" : "Сохранить");
  footer.append(total, submit);
  dialog.append(css, header, body, footer);

  function metric(name, value) {
    const pair = node("div");
    pair.append(node("dt", "", name), node("dd", "", value));
    metrics.append(pair);
  }
  function section(s, name = "") {
    const prefix = name ? name + " · " : "";
    if (Number.isFinite(s?.d)) metric(prefix + "Диаметр Ø", mm(s.d));
    else if (s?.a || s?.b) {
      metric(prefix + "Ширина A", mm(s.a));
      metric(prefix + "Высота B", mm(s.b));
    } else metric(name || "Сечение", "Укажите размер");
  }
  function draw(current) {
    const item = current?.item || current?.draft;
    const kind = item?.kind || row.item?.kind || row.draft?.kind;
    const type = kind === "sleeve" || kind === "duct" ? (item?.section?.d ? "round" : "duct")
      : kind === "offset" && (item?.angle || item?.radius) ? "bends" : kind;
    const guide = Object.hasOwn(guides, type) ? guides[type] : null;
    const name = item?.name || guide?.[0] || "Позиция";
    title.textContent = (row.templateItem ? "Шаблон · " : "Правка · ") + name;
    picture.hidden = !guide;
    if (guide && image.dataset.type !== type) {
      image.dataset.type = type;
      image.src = "./assets/" + type + "-guide.svg";
      image.alt = "Схема размеров. " + guide[0];
    }
    tip.textContent = guide?.[1] || "";
    alert.textContent = current?.error || (!item ? "Проверьте запись и размеры одной позиции." : "");
    alert.hidden = !alert.textContent;
    metrics.replaceChildren();
    total.textContent = "Площадь позиции";
    const value = current?.item?.area;
    total.append(node("strong", "", !current?.error && Number.isFinite(value)
      ? (value > 0 && value < .01 ? number : area).format(value) + " м²" : "—"));
    if (!item) return;
    const length = item.length;
    if (kind === "tee" || kind === "cross") {
      section(item.section, "1. Магистраль");
      metric("L1 · Длина магистрали", mm(length));
      for (let i = 0; i < (kind === "tee" ? 1 : 2); i++) {
        const branch = item.branches?.[i];
        section(branch?.section, (i + 2) + ". Ответвление");
        metric("L" + (i + 2) + " · Длина ответвления", mm(branch?.length));
      }
    } else if (kind === "transition" || kind === "flange") {
      const flange = kind === "flange";
      section(item.section, flange ? "1. Наружное" : "1. Вход");
      section(item.otherSection, flange ? "2. Внутреннее" : "2. Выход");
      if (!flange) metric("L · Длина по оси", mm(length));
    } else if (kind === "branch") {
      if (item.otherSection) section(item.section, "1. Магистраль");
      section(item.otherSection || item.section, "2. Врезка");
      metric("L · Длина врезки", mm(length));
    } else {
      section(item.section);
      if (kind === "elbow" || type === "bends") {
        metric("α · Угол поворота", Number.isFinite(item.angle) ? number.format(item.angle) + "°" : "Укажите угол");
        metric("R · Радиус по оси", mm(item.radius));
      }
      if (kind === "offset") {
        metric(type === "bends" ? "L · Длина вставки" : "L · Длина по оси", mm(length));
        if (type !== "bends") metric("S · Смещение осей", mm(item.shift));
      }
      if (kind === "duct" || kind === "sleeve") {
        metric("L · Длина одного участка", kind === "duct" && Number.isFinite(length)
          ? number.format(length) + " м" : mm(length));
      }
    }
    if (Number.isFinite(item.quantity)) metric("Количество", number.format(item.quantity) + " шт");
    if (item.inherited) tip.textContent += " Сечение взято из предыдущей позиции.";
  }
  source.oninput = () => draw(preview(source.value));
  submit.onclick = () => {
    const error = save(source.value);
    if (!error) return dialog.close();
    alert.textContent = error;
    alert.hidden = false;
    alert.scrollIntoView({ block: "nearest" });
  };
  source.onkeydown = event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit.click();
    }
  };
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  draw(row);
  dialog.showModal();
};
