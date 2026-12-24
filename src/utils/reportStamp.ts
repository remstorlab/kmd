// ── Штамп «Сформировано дата время» ──────────────────────────────────────────
// Рисуется на canvas и вставляется в отчёт картинкой (PNG): в Word и Excel его нельзя
// отредактировать как текст. Экспорт находит штамп по data-xls="stamp" на обёртке.

const pad = (n: number) => String(n).padStart(2, "0");
export const fmtDate = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
export const fmtTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export interface StampImage { src: string; width: number; height: number }

const SCALE = 3; // запас разрешения для печати
const FONT_PX = 11;

export function makeStamp(at: Date): StampImage {
  const text = `Сформировано ${fmtDate(at)} ${fmtTime(at)}`;
  const font = `${FONT_PX}px "Times New Roman", serif`;
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return { src: "", width: 0, height: 0 };
  probe.font = font;
  const padX = 6, padY = 3;
  const width = Math.ceil(probe.measureText(text).width) + padX * 2;
  const height = FONT_PX + padY * 2 + 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * SCALE;
  canvas.height = height * SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#555555";
  ctx.lineWidth = 0.75;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  ctx.fillStyle = "#333333";
  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.fillText(text, padX, height / 2 + 0.5);
  return { src: canvas.toDataURL("image/png"), width, height };
}

// Штамп отчёта (если есть): data-URL картинки и её размер в CSS-пикселях
export function findStamp(root: HTMLElement): StampImage | null {
  const img = root.querySelector<HTMLImageElement>('[data-xls="stamp"] img');
  if (!img || !img.src.startsWith("data:image/png")) return null;
  return { src: img.src, width: Number(img.getAttribute("width")) || img.width, height: Number(img.getAttribute("height")) || img.height };
}

export const pngBytes = (dataUrl: string) => {
  const bin = atob(dataUrl.split(",")[1] ?? "");
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
