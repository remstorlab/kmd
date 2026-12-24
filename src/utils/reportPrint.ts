// ── Печать и экспорт сформированного отчёта в Word ───────────────────────────
// Печатная форма отчёта (DOM внутри reportRef) клонируется в самостоятельный HTML-документ:
//   • вычисленные стили (шрифт, выравнивание, рамки, отступы) переносятся в inline-стили —
//     документ не зависит от Tailwind и одинаково выглядит при печати и в Word;
//   • сетки (grid / flex-строки — строки подписей, колонки блоков) превращаются в таблицы без рамок;
//   • поля ввода заменяются их значениями, data-xls="skip" (подсказки по работе с формой) не выводится;
//   • широкие отчёты (более 8 колонок в таблице) выводятся в альбомной ориентации.

import { findStamp } from "./reportStamp";

// Ссылка на картинку штампа в документе Word (MHTML-вложение)
const WORD_STAMP_SRC = "stamp.png";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const TEXT_PROPS = ["font-weight", "font-style", "text-align", "text-transform", "letter-spacing", "vertical-align", "white-space", "color"];
const BOX_PROPS = ["padding-top", "padding-right", "padding-bottom", "padding-left", "margin-top", "margin-bottom"];
const SIDES = ["top", "right", "bottom", "left"];

const px = (v: string) => parseFloat(v) || 0;

function isLandscape(root: HTMLElement) {
  const cols = Math.max(0, ...Array.from(root.querySelectorAll("table")).map(t =>
    Math.max(0, ...Array.from(t.rows).map(r => Array.from(r.cells).reduce((n, c) => n + c.colSpan, 0)))));
  return cols > 8;
}

// Стиль элемента в виде строки inline-CSS. forWord — размеры шрифта в pt (Word точнее понимает pt)
function styleOf(el: Element, cs: CSSStyleDeclaration, forWord: boolean): string {
  const out: string[] = [];
  const fs = px(cs.fontSize);
  out.push(`font-size:${forWord ? `${(fs * 0.75).toFixed(1)}pt` : `${fs}px`}`);
  for (const p of TEXT_PROPS) {
    const v = cs.getPropertyValue(p);
    if (!v || v === "normal" || v === "none" || v === "baseline" || v === "start") continue;
    if (p === "color" && /^rgb\(0, 0, 0\)$/.test(v)) continue;
    out.push(`${p}:${v}`);
  }
  for (const p of BOX_PROPS) {
    const v = px(cs.getPropertyValue(p));
    if (v) out.push(`${p}:${v}px`);
  }
  for (const s of SIDES) {
    const w = px(cs.getPropertyValue(`border-${s}-width`));
    const st = cs.getPropertyValue(`border-${s}-style`);
    if (w && st !== "none") out.push(`border-${s}:${forWord ? "0.5pt" : `${w}px`} ${st} ${cs.getPropertyValue(`border-${s}-color`)}`);
  }
  const bg = cs.backgroundColor;
  if (el.tagName !== "DIV" && bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "rgb(255, 255, 255)") out.push(`background:${bg}`);
  return out.join(";");
}

// Колонки сетки: ширины из grid-template-columns (px) — в проценты
function gridCols(cs: CSSStyleDeclaration, childCount: number): number[] {
  if (cs.display.includes("grid")) {
    const parts = cs.gridTemplateColumns.split(/\s+/).map(px).filter(v => v > 0);
    if (parts.length) return parts;
  }
  return Array(Math.max(childCount, 1)).fill(1);
}

function convert(el: Element, forWord: boolean): string {
  if (el.nodeType !== 1) return "";
  const h = el as HTMLElement;
  if (h.dataset.xls === "skip") return "";
  const cs = getComputedStyle(h);
  if (cs.display === "none") return "";

  // Штамп «Сформировано …» — картинка справа вверху листа
  if (h.dataset.xls === "stamp") {
    const img = h.querySelector("img");
    if (!img) return "";
    const w = img.getAttribute("width"), hh = img.getAttribute("height");
    const src = forWord ? WORD_STAMP_SRC : img.src;
    return `<p style="text-align:right;margin:0 0 6px 0"><img src="${src}" width="${w}" height="${hh}" alt="Сформировано"></p>`;
  }
  const tag = h.tagName.toLowerCase();

  if (tag === "input" || tag === "textarea" || tag === "select") {
    const v = (h as HTMLInputElement).value ?? "";
    return esc(v);
  }

  const style = styleOf(h, cs, forWord);

  // Сетки и flex-строки → таблица без рамок
  const isGrid = cs.display.includes("grid");
  const isFlexRow = cs.display.includes("flex") && !cs.flexDirection.startsWith("column");
  if ((isGrid || isFlexRow) && h.children.length > 0) {
    const kids = Array.from(h.children).filter(k => (k as HTMLElement).dataset?.xls !== "skip");
    const cols = gridCols(cs, kids.length);
    const sum = cols.reduce((a, b) => a + b, 0);
    const gap = px(cs.columnGap);
    const valign = cs.alignItems === "end" || cs.alignItems === "flex-end" ? "bottom" : cs.alignItems === "center" ? "middle" : "top";
    let rows = "";
    for (let i = 0; i < kids.length; i += cols.length) {
      rows += "<tr>" + cols.map((w, j) => {
        const k = kids[i + j];
        const pad = j > 0 ? `padding-left:${gap}px;` : "";
        return `<td style="width:${((w / sum) * 100).toFixed(1)}%;vertical-align:${valign};${pad}border:none">${k ? convert(k, forWord) : ""}</td>`;
      }).join("") + "</tr>";
    }
    return `<table style="width:100%;border-collapse:collapse;${style}">${rows}</table>`;
  }

  // Подчёркнутые поля для заполнения (span с нижней рамкой)
  if (tag === "span" && px(cs.borderBottomWidth) > 0) {
    const padN = Math.max(1, Math.round(px(cs.paddingLeft) / 4));
    const pad = "&nbsp;".repeat(padN);
    const inner = Array.from(h.childNodes).map(n => n.nodeType === 3 ? esc(n.textContent ?? "") : convert(n as Element, forWord)).join("");
    return `<span style="text-decoration:underline;${style.replace(/border-[a-z]+:[^;]+;?/g, "").replace(/padding-[a-z]+:[^;]+;?/g, "")}">${pad}${inner}${pad}</span>`;
  }

  const inner = Array.from(h.childNodes).map(n => {
    if (n.nodeType === 3) return esc(n.textContent ?? "").replace(/\u00a0/g, "&nbsp;");
    if (n.nodeType === 1) return convert(n as Element, forWord);
    return "";
  }).join("");

  const attrs: string[] = [];
  if (tag === "td" || tag === "th") {
    const c = h as HTMLTableCellElement;
    if (c.rowSpan > 1) attrs.push(`rowspan="${c.rowSpan}"`);
    if (c.colSpan > 1) attrs.push(`colspan="${c.colSpan}"`);
  }

  if (tag === "table") {
    return `<table style="width:100%;border-collapse:collapse;${style}" cellspacing="0" cellpadding="0">${inner}</table>`;
  }

  // Пустой блок с рамкой (линия подписи) — сохраняем высоту
  const isEmpty = !inner.trim();
  const height = isEmpty && px(cs.height) ? `;height:${px(cs.height)}px` : "";
  const filler = isEmpty && (tag === "div" || tag === "td" || tag === "th") ? "&nbsp;" : "";

  // Блоки-обёртки (overflow / отступы) — div, строчные — span
  const outTag = ["p", "h1", "h2", "h3", "table", "thead", "tbody", "tr", "td", "th", "span", "b", "strong", "br"].includes(tag)
    ? tag
    : cs.display.startsWith("inline") ? "span" : "div";
  if (outTag === "br") return "<br>";
  return `<${outTag}${attrs.length ? " " + attrs.join(" ") : ""} style="${style}${height}">${inner}${filler}</${outTag}>`;
}

function reportBody(root: HTMLElement, forWord: boolean): string {
  // Внешняя рамка «листа» на экране в документ не переносится
  return Array.from(root.children).map(c => convert(c, forWord)).join("");
}

const baseCss = `body{font-family:"Times New Roman",serif;color:#000;margin:0}
table{border-collapse:collapse}
p,h1,h2,h3{margin:0}
td,th{mso-line-height-rule:exactly}`;

// ── Печать ───────────────────────────────────────────────────────────────────
export function printReport(root: HTMLElement | null, title: string) {
  if (!root) return;
  const landscape = isLandscape(root);
  const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>${baseCss}
@page{size:A4 ${landscape ? "landscape" : "portrait"};margin:12mm}
tr{page-break-inside:avoid}
thead{display:table-header-group}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
</style></head><body>${reportBody(root, false)}</body></html>`;

  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) { frame.remove(); return; }
  doc.open();
  doc.write(html);
  doc.close();
  const cleanup = () => setTimeout(() => frame.remove(), 500);
  win.addEventListener("afterprint", cleanup);
  setTimeout(() => {
    win.focus();
    win.print();
    // Резерв, если afterprint не сработал
    setTimeout(() => frame.isConnected && frame.remove(), 60000);
  }, 100);
}

// UTF-8 → base64 строками по 76 символов (MIME)
const b64 = (bytes: Uint8Array) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/.{76}/g, "$&\r\n");
};

// ── Экспорт в Word (.doc: веб-архив MHTML — HTML-формат Word с вложенной картинкой штампа) ──
export function exportReportDoc(root: HTMLElement | null, fileName: string) {
  if (!root) return;
  const landscape = isLandscape(root);
  const size = landscape ? "841.9pt 595.3pt" : "595.3pt 841.9pt";
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${esc(fileName.replace(/\.docx?$/i, ""))}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->
<style>${baseCss}
@page Section1{size:${size};mso-page-orientation:${landscape ? "landscape" : "portrait"};margin:34pt 34pt 34pt 34pt}
div.Section1{page:Section1}
</style></head><body><div class="Section1">${reportBody(root, true)}</div></body></html>`;
  const stamp = findStamp(root);
  const B = "----=_NextPart_KMD_REPORT";
  const BASE = "file:///C:/kmd-report/";
  let mht = `MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="${B}"; type="text/html"\r\n\r\n`
    + `--${B}\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: ${BASE}report.htm\r\n\r\n`
    + b64(new TextEncoder().encode(html)) + "\r\n";
  if (stamp) {
    mht += `--${B}\r\nContent-Type: image/png\r\nContent-Transfer-Encoding: base64\r\nContent-Location: ${BASE}${WORD_STAMP_SRC}\r\n\r\n`
      + stamp.src.split(",")[1].replace(/.{76}/g, "$&\r\n") + "\r\n";
  }
  mht += `--${B}--\r\n`;
  const blob = new Blob([mht], { type: "application/msword" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = /\.docx?$/i.test(fileName) ? fileName.replace(/\.docx$/i, ".doc") : `${fileName}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
