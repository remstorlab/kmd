// ── Экспорт сформированного отчёта в Excel (.xlsx) ───────────────────────────
// Отчёт выгружается в том виде, в каком он сформирован на экране: обходится DOM печатной формы отчёта.
//   • <p>, <h2>, <h3> — строка текста (по центру и на всю ширину таблицы, если у элемента класс text-center);
//   • <table> — таблица с учётом rowSpan / colSpan (объединения ячеек), <th> — заголовок;
//     числа вида «1 234,56» / «−0,25» — числовые ячейки (# ##0,00), целые в ячейках с data-xls="int" — числа;
//     строки tr.font-semibold / tr.font-bold — итоговые (жирные); значения полей ввода берутся из value;
//   • data-xls="sign" — строка подписей: каждый дочерний элемент — отдельная ячейка, «(подпись)» → «________ (подпись)»;
//   • data-xls="skip" — элемент не выгружается (подсказки по работе с формой);
//   • data-xls="stamp" — штамп «Сформировано …»: картинкой справа вверху листа (строка 1).
import { useEffect, useRef } from "react";
import { Sheet, S, downloadXlsx } from "./xlsx";
import { findStamp, pngBytes } from "./reportStamp";

const NUM_RE = /^[−+-]?\d[\d\s ]*,\d+$/;
const INT_RE = /^[−-]?\d+$/;
const toNum = (t: string) => Number(t.replace(/[\s ]/g, "").replace("−", "-").replace(",", "."));
const textOf = (el: Element): string => {
  const inp = el.querySelector("input");
  if (inp) return inp.value.trim();
  return (el.textContent ?? "").replace(/\s+/g, " ").trim();
};

export function exportReportXlsx(root: HTMLElement | null, sheetName: string, fileName: string) {
  if (!root) return;
  const sh = new Sheet(sheetName.slice(0, 31).replace(/[[\]:*?/\\]/g, " "));
  // Ширина листа — по самой широкой таблице
  const width = Math.max(1, ...Array.from(root.querySelectorAll("table")).map(t =>
    Math.max(0, ...Array.from(t.rows).map(r => Array.from(r.cells).reduce((n, c) => n + c.colSpan, 0)))));
  const colLen: number[] = Array(width + 1).fill(0);
  const stamp = findStamp(root);
  let r = 1;
  if (stamp) { sh.height(1, Math.ceil(stamp.height * 0.75) + 4); r = 2; }

  const textRow = (el: Element) => {
    const cls = el.className?.toString() ?? "";
    const raw = textOf(el);
    const t = /uppercase/.test(cls) ? raw.toUpperCase() : raw;
    if (!t) return;
    const tag = el.tagName;
    // Выравнивание по центру — у самого элемента или у его блока внутри формы
    const center = !!el.closest(".text-center") && root.contains(el.closest(".text-center"));
    const bold = tag === "H2" || tag === "H3" || /font-bold/.test(cls) || !!el.querySelector(".font-bold");
    // Жирный по центру — заголовочный стиль листа; жирный слева — S.bold
    const style = center ? (bold ? S.title : S.center) : bold ? S.bold : S.plain;
    if (center) sh.merge(r, 1, r, width, t, style);
    else sh.set(r, 1, t, style);
    r += 1;
  };

  const signRow = (el: Element) => {
    Array.from(el.children).forEach((c, i) => {
      const t = textOf(c);
      sh.set(r, 1 + i * Math.max(1, Math.floor(width / Math.max(el.children.length, 1))), t.startsWith("(") ? `________________ ${t}` : t, S.plain);
    });
    r += 1;
  };

  const table = (t: HTMLTableElement) => {
    const busy = new Set<string>();
    const start = r;
    Array.from(t.rows).forEach((tr, ri) => {
      const row = start + ri;
      const total = /font-(semibold|bold)/.test(tr.className) && tr.parentElement?.tagName === "TBODY";
      let c = 1;
      for (const cell of Array.from(tr.cells)) {
        while (busy.has(`${row}|${c}`)) c += 1;
        const rs = cell.rowSpan || 1, cs = cell.colSpan || 1;
        for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) busy.add(`${row + i}|${c + j}`);
        const txt = textOf(cell);
        const isTh = cell.tagName === "TH";
        let v: string | number = txt;
        let s: number;
        // Строка номеров колонок (1, 2, 3 …) — мелким шрифтом
        if (isTh) s = Array.from(tr.cells).every(x => INT_RE.test(textOf(x))) ? S.small : S.th;
        else if ((cell as HTMLElement).dataset.xls !== "text" && NUM_RE.test(txt)) { v = toNum(txt); s = total ? S.totalNum2Box : S.num2; }
        else if ((cell as HTMLElement).dataset.xls === "int" && INT_RE.test(txt)) { v = toNum(txt); s = total ? S.boxBold : S.tdCenter; }
        else s = total || /font-(semibold|bold)/.test(cell.className) ? (/text-left/.test(cell.className) ? S.tdBold : S.boxBold) : /text-left/.test(cell.className) ? S.td : S.tdCenter;
        sh.merge(row, c, row + rs - 1, c + cs - 1, v, s);
        if (cs === 1) colLen[c] = Math.max(colLen[c] ?? 0, String(v).length);
        c += cs;
      }
    });
    r = start + t.rows.length + 1;
  };

  const walk = (el: Element) => {
    const x = (el as HTMLElement).dataset?.xls;
    if (x === "skip" || x === "stamp") return;
    if (x === "sign") { signRow(el); return; }
    if (el.tagName === "TABLE") { table(el as HTMLTableElement); return; }
    if (["P", "H1", "H2", "H3"].includes(el.tagName)) { textRow(el); return; }
    Array.from(el.children).forEach(walk);
  };
  walk(root);

  sh.cols = colLen.slice(1).map(n => Math.min(60, Math.max(8, Math.round(n * 1.1) + 2)));

  // Штамп — к правому краю последней колонки листа
  if (stamp) {
    const colPx = (i: number) => Math.trunc((sh.cols[i] ?? 8.43) * 7 + 5);
    let c = sh.cols.length - 1, acc = colPx(c);
    while (acc < stamp.width && c > 0) { c -= 1; acc += colPx(c); }
    sh.image = { png: pngBytes(stamp.src), col: c, colOffPx: Math.max(0, acc - stamp.width), row: 0, widthPx: stamp.width, heightPx: stamp.height };
  }
  downloadXlsx(sh, fileName);
}

// Кнопка «Экспорт» на карточке отчёта: отчёт открывается, формируется с параметрами по умолчанию и сразу выгружается
export function useAutoExport(auto: boolean | undefined, generated: boolean, setGenerated: (on: boolean) => void, run: () => void) {
  const done = useRef(false);
  useEffect(() => {
    if (!auto || done.current) return;
    if (!generated) { setGenerated(true); return; }
    done.current = true;
    run();
  }, [auto, generated]); // eslint-disable-line react-hooks/exhaustive-deps
}
