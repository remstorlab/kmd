import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, Pencil, Trash2, Printer, Search, X, FileDown, Paperclip, Download, Check, ChevronLeft, ChevronRight, ArrowUp, ArrowDown, ArrowUpDown, Plus } from "lucide-react";
import { initialMaterialClasses, MaterialCode, StatusColor, StatusGroup, ChemComposition, oborotHint, oborotOver } from "../data/mock";
import { useApp } from "../store/AppContext";

// ── Badge ────────────────────────────────────────────────────────────────────

const badgePalette: Record<string, string> = {
  "На складе": "bg-green-100 text-green-700 border-green-200",
  "Закрыта": "bg-gray-100 text-gray-600 border-gray-200",
  "Выполнено": "bg-green-100 text-green-700 border-green-200",
  "Выполнена": "bg-gray-100 text-gray-600 border-gray-200",
  "Соответствует": "bg-green-100 text-green-700 border-green-200",
  "Без изменений": "bg-green-100 text-green-700 border-green-200",
  "Активен": "bg-green-100 text-green-700 border-green-200",
  "Активно": "bg-green-100 text-green-700 border-green-200",
  "Выдано": "bg-blue-100 text-blue-700 border-blue-200",
  "Завершено": "bg-green-100 text-green-700 border-green-200",
  "Создание": "bg-green-100 text-green-700 border-green-200",
  "Доступно": "bg-green-100 text-green-700 border-green-200",
  "Оформлено": "bg-green-100 text-green-700 border-green-200",

  "Резерв": "bg-yellow-100 text-yellow-700 border-yellow-200",
  "В работе": "bg-yellow-100 text-yellow-700 border-yellow-200",
  "Частично": "bg-yellow-100 text-yellow-700 border-yellow-200",
  "Превышение": "bg-yellow-100 text-yellow-700 border-yellow-200",
  "Подготовлена к плавке": "bg-yellow-100 text-yellow-700 border-yellow-200",

  "В подотчёте": "bg-blue-100 text-blue-700 border-blue-200",
  "Изменена": "bg-blue-100 text-blue-700 border-blue-200",
  "Новая": "bg-green-100 text-green-700 border-green-200",
  "Изменение": "bg-blue-100 text-blue-700 border-blue-200",
  "В норме": "bg-blue-100 text-blue-700 border-blue-200",

  "Заблокирован": "bg-red-100 text-red-700 border-red-200",
  "Заблокировано": "bg-red-100 text-red-700 border-red-200",
  "Утрачена": "bg-red-100 text-red-700 border-red-200",
  "Удаление": "bg-red-100 text-red-700 border-red-200",
  "Удалена": "bg-red-100 text-red-700 border-red-200",
  "Исчезла": "bg-red-100 text-red-700 border-red-200",

  "Закрыт": "bg-gray-100 text-gray-600 border-gray-200",
  "Закрыто": "bg-gray-100 text-gray-600 border-gray-200",
  "Закрыто: списано": "bg-gray-100 text-gray-600 border-gray-200",
  "Не начат": "bg-gray-100 text-gray-600 border-gray-200",
  "Не выдано": "bg-gray-100 text-gray-600 border-gray-200",
  "Не закрыто": "bg-gray-100 text-gray-600 border-gray-200",
  "Закрытие": "bg-gray-100 text-gray-600 border-gray-200",

  "Возвращено в обработку": "bg-blue-100 text-blue-700 border-blue-200",
  "Списано": "bg-red-100 text-red-700 border-red-200",
  "На редактировании": "bg-orange-100 text-orange-700 border-orange-200",
  "Передано в возврат":"bg-purple-100 text-purple-700 border-purple-200",

  "Преобразован": "bg-purple-100 text-purple-700 border-purple-200",
  "Преобразована": "bg-purple-100 text-purple-700 border-purple-200",
  "Объединена": "bg-purple-100 text-purple-700 border-purple-200",

  "ГП": "bg-blue-100 text-blue-700 border-blue-200",
  "ДМ": "bg-amber-100 text-amber-700 border-amber-200",
};

// Цвета бейджа по значению поля «Цвет» справочников статусов
export const statusColorClass: Record<StatusColor, string> = {
  green: "bg-green-100 text-green-700 border-green-200",
  blue: "bg-blue-100 text-blue-700 border-blue-200",
  yellow: "bg-yellow-100 text-yellow-700 border-yellow-200",
  orange: "bg-orange-100 text-orange-700 border-orange-200",
  red: "bg-red-100 text-red-700 border-red-200",
  purple: "bg-purple-100 text-purple-700 border-purple-200",
  gray: "bg-gray-100 text-gray-600 border-gray-200",
};

// group — справочник статусов, из которого берётся цвет; без него — первый справочник, где есть такой статус.
// Значения, которых нет в справочниках статусов (типы событий, ГП/ДМ и т.п.), — по встроенной палитре.
export function Badge({ label, group }: { label: string; group?: StatusGroup }) {
  const statusDicts = useApp()?.statusDicts ?? [];
  const dicts = group ? statusDicts.filter(d => d.group === group) : statusDicts;
  const color = dicts.flatMap(d => d.items).find(i => i.name === label)?.color
    ?? statusDicts.flatMap(d => d.items).find(i => i.name === label)?.color;
  const cls = color ? statusColorClass[color] : badgePalette[label] ?? statusColorClass.gray;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {label}
    </span>
  );
}

// ── Оборот позиции в таблицах ────────────────────────────────────────────────
// Целое ≥ 0 (не задан — 0). При обороте ≥ предельного (поле «Предельный оборот» кода материала) значение выделяется красным с подсказкой
// «Достигнут предельный оборот…»; строку таблицы подсвечивает oborotRowCls.
export const OBOROT_LABEL = "Оборот";
export function OborotValue({ value, code }: { value?: number | null; code?: string | null }) {
  const v = value ?? 0;
  return oborotOver(v, code)
    ? <span className="inline-flex items-center px-1.5 rounded bg-red-100 text-red-700 font-semibold tabular-nums cursor-help" title={oborotHint(code)}>{v}</span>
    : <span className="tabular-nums">{v}</span>;
}
export const oborotRowCls = (value?: number | null, code?: string | null) => (oborotOver(value, code) ? "bg-red-50/70" : "");

// ── Проба в таблицах позиций ─────────────────────────────────────────────────
export const probaText = (proba: number | string | null | undefined) =>
  proba === null || proba === undefined || proba === "" || proba === 0 ? "—" : proba;

// ── Подсказка с химическим составом ──────────────────────────────────────────
// При наведении на содержимое — компактная подсказка «элемент — масса в чистоте, г» (k — доля, напр. выдаваемая часть).
// Подсказка выводится поверх всего (в body), поэтому не обрезается таблицами с прокруткой.

const chemVal = (v: string | undefined) => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

// block — обёртка-блок без собственного подчёркивания (напр. вокруг поля ввода, подчёркнут текст в поле)
export function ChemTip({ chem, k = 1, block = false, children }: { chem?: ChemComposition | null; k?: number; block?: boolean; children: React.ReactNode }) {
  const { chemElements } = useApp();
  const [pos, setPos] = useState<{ x: number; y: number; up: boolean } | null>(null);
  // Элементы в порядке справочника «Химический состав»; затем — ключи, которых в справочнике нет
  const known = chemElements.map(e => ({ id: e.id, label: e.shortName }));
  const extra = Object.keys(chem ?? {}).filter(k => !known.some(e => e.id === k)).map(k => ({ id: k, label: k }));
  const rows = [...known, ...extra].map(e => ({ ...e, v: chemVal(chem?.[e.id]) })).filter(e => e.v !== null);
  if (rows.length === 0) return <>{children}</>;

  const open = (e: React.MouseEvent<HTMLSpanElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const up = r.bottom + 180 > window.innerHeight;
    setPos({ x: r.left, y: up ? r.top - 6 : r.bottom + 6, up });
  };
  return (
    <>
      <span
        onMouseEnter={open}
        onMouseLeave={() => setPos(null)}
        className={block ? "block cursor-help" : "cursor-help border-b border-dotted border-gray-400 hover:border-blue-500 hover:text-blue-600 whitespace-nowrap"}
      >
        {children}
      </span>
      {pos && createPortal(
        <div
          className="fixed z-[80] pointer-events-none bg-slate-900 text-white rounded-lg shadow-lg px-3 py-2 text-xs"
          style={{ left: pos.x, top: pos.y, transform: pos.up ? "translateY(-100%)" : undefined }}
        >
          <div className="text-[10px] uppercase tracking-wide text-slate-400 mb-1">Хим. состав (в чистоте), г</div>
          <div className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 tabular-nums">
            {rows.map(e => (
              <React.Fragment key={e.id}>
                <span className="text-slate-300">{e.label}</span>
                <span className="text-right font-medium">{(e.v! * k).toFixed(2)}</span>
              </React.Fragment>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

// ── Вес чистый позиции: «Au / Ag», г ─────────────────────────────────────────
// Значения — граммы золота и серебра из хим. состава позиции («—», если элемента в составе нет).
// k — доля (выдаваемая часть позиции). При наведении — весь хим. состав.
export const NET_AU_AG = "Вес чист. Au/Ag";
export function NetAuAg({ chem, k = 1 }: { chem?: ChemComposition | null; k?: number }) {
  const au = chemVal(chem?.au);
  const ag = chemVal(chem?.ag);
  if (au === null && ag === null) return <ChemTip chem={chem} k={k}>—</ChemTip>;
  const f = (v: number | null) => (v === null ? "—" : (v * k).toFixed(2));
  return <ChemTip chem={chem} k={k}><span className="tabular-nums">{f(au)} / {f(ag)}</span></ChemTip>;
}

// Итог «Вес чист. Au/Ag» по позициям: суммы Au и Ag отдельно (k — доля выдаваемой части позиции)
export function NetAuAgTotal({ items }: { items: { chem?: ChemComposition | null; k?: number }[] }) {
  let au: number | null = null;
  let ag: number | null = null;
  for (const { chem, k = 1 } of items) {
    const a = chemVal(chem?.au);
    const g = chemVal(chem?.ag);
    if (a !== null) au = (au ?? 0) + a * k;
    if (g !== null) ag = (ag ?? 0) + g * k;
  }
  if (au === null && ag === null) return <>—</>;
  const f = (v: number | null) => (v === null ? "—" : v.toFixed(2));
  return <span className="tabular-nums" title="Сумма чистого веса Au / Ag, г">{f(au)} / {f(ag)}</span>;
}

// ── Статус позиции с подсказкой ──────────────────────────────────────────────
// «В подотчёте» — у кого и по какому документу (операция движения материала, в выдаче которой позиция);
// «Резерв» — по какой шихтовой карте. Подсказка выводится поверх всего (в body).

export function PosStatusBadge({ status, nomenkl }: { status: string; nomenkl?: string }) {
  const { operations, shihtovyeKarty } = useApp();
  const [pos, setPos] = useState<{ x: number; y: number; up: boolean } | null>(null);
  let rows: [string, string][] = [];
  if (nomenkl && status === "В подотчёте") {
    const has = (o: (typeof operations)[number]) => (o.vydachaPos ?? []).some(p => p.nomenkl === nomenkl);
    const op = operations.find(o => o.stage !== "Завершено" && has(o)) ?? operations.find(has);
    if (op) rows = [["Подотчётник", op.responsible || "—"], ["Документ", `№ ${op.document}${op.docType ? ` (${op.docType})` : ""}`]];
  } else if (nomenkl && status === "Резерв") {
    const k = shihtovyeKarty.find(k => k.status !== "Выполнена" && k.materials.some(m => m.nomenkl === nomenkl));
    if (k) rows = [["Шихтовая карта", `ШК № ${k.plavkaNo}`], ["Наименование", k.name]];
  }
  if (rows.length === 0) return <Badge label={status} group="pozicii" />;

  const open = (e: React.MouseEvent<HTMLSpanElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const up = r.bottom + 90 > window.innerHeight;
    setPos({ x: r.left, y: up ? r.top - 6 : r.bottom + 6, up });
  };
  return (
    <>
      <span onMouseEnter={open} onMouseLeave={() => setPos(null)} className="cursor-help inline-flex">
        <Badge label={status} group="pozicii" />
      </span>
      {pos && createPortal(
        <div
          className="fixed z-[80] pointer-events-none bg-slate-900 text-white rounded-lg shadow-lg px-3 py-2 text-xs"
          style={{ left: pos.x, top: pos.y, transform: pos.up ? "translateY(-100%)" : undefined }}
        >
          <div className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
            {rows.map(([k, v]) => (
              <React.Fragment key={k}>
                <span className="text-slate-400">{k}</span>
                <span className="font-medium">{v}</span>
              </React.Fragment>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

// ── Modal ────────────────────────────────────────────────────────────────────

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide = false,
  largeWide = false,
  extraWide = false,
  fullWide = false,
  fixedHeight = false,
  headerActions,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  // Кнопки в заголовке окна, слева от «закрыть» (напр. «Журнал» в окнах объединения / разделения)
  headerActions?: React.ReactNode;
  // Формы второго уровня (позиция ДМ, пользователь и т.п.)
  wide?: boolean;
  // Модалки подбора второго уровня с таблицами — чуть уже модалки первого уровня
  largeWide?: boolean;
  // Модалки первого уровня, открываемые из реестров (документы, операции)
  extraWide?: boolean;
  // Почти во всю ширину экрана — для широких таблиц (конструктор шихтовой карты)
  fullWide?: boolean;
  // Постоянная высота окна (не меняется при листании страниц внутри)
  fixedHeight?: boolean;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  const maxW = fullWide ? "max-w-[96vw]"
    : extraWide ? "max-w-[min(92vw,1680px)]"
    : largeWide ? "max-w-[min(86vw,1480px)]"
    : wide ? "max-w-6xl"
    : "max-w-2xl";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className={`relative bg-white rounded-xl shadow-2xl w-full ${maxW} flex flex-col ${fixedHeight ? "h-[90vh]" : "max-h-[90vh]"}`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 shrink-0">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          <div className="flex items-center gap-3">
            {headerActions}
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto flex-1 px-6 py-4">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-2 shrink-0">{footer}</div>
        )}
      </div>
    </div>
  );
}

// ── Buttons ──────────────────────────────────────────────────────────────────

export function Btn({
  children,
  onClick,
  variant = "primary",
  size = "md",
  disabled = false,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  // success — светло-зелёная кнопка «Оформить» (закрывающее действие, всегда слева в футере)
  variant?: "primary" | "secondary" | "danger" | "ghost" | "success";
  size?: "sm" | "md";
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  const base = "inline-flex items-center gap-1.5 font-medium rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1";
  const sizes = { sm: "px-3 py-1.5 text-xs", md: "px-4 py-2 text-sm" };
  const variants = {
    primary: "bg-blue-600 text-white hover:bg-blue-700 disabled:bg-blue-300",
    secondary: "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50 disabled:bg-gray-100 disabled:text-gray-400 disabled:border-gray-200 disabled:hover:bg-gray-100 disabled:cursor-not-allowed",
    danger: "border border-red-500 text-red-600 hover:bg-red-50 disabled:opacity-50",
    ghost: "text-blue-600 hover:bg-blue-50 disabled:opacity-50",
    success: "bg-green-100 text-green-800 border border-green-300 hover:bg-green-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-green-100",
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={`${base} ${sizes[size]} ${variants[variant]}`}>
      {children}
    </button>
  );
}

// ── Table action icons ───────────────────────────────────────────────────────

export function EyeIcon({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="text-blue-500 hover:text-blue-700 transition-colors p-1" title="Просмотр">
      <Eye className="w-4 h-4" />
    </button>
  );
}

export function EditIcon({ onClick, disabled = false, title = "Редактировать" }: { onClick: () => void; disabled?: boolean; title?: string }) {
  return (
    <button onClick={onClick} disabled={disabled} className="text-gray-400 hover:text-gray-600 transition-colors p-1 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:text-gray-400" title={title}>
      <Pencil className="w-4 h-4" />
    </button>
  );
}

export function DeleteIcon({ onClick, disabled = false, title = "Удалить" }: { onClick: () => void; disabled?: boolean; title?: string }) {
  return (
    <button onClick={onClick} disabled={disabled} className="text-gray-400 hover:text-red-500 transition-colors p-1 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:text-gray-400" title={title}>
      <Trash2 className="w-4 h-4" />
    </button>
  );
}

export function PrintIcon({ onClick, disabled = false, title = "Печать" }: { onClick: () => void; disabled?: boolean; title?: string }) {
  return (
    <button onClick={onClick} disabled={disabled} className="text-gray-400 hover:text-gray-600 transition-colors p-1 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:text-gray-400" title={title}>
      <Printer className="w-4 h-4" />
    </button>
  );
}

// ── Confirm Dialog ────────────────────────────────────────────────────────────

export function ConfirmDialog({
  message,
  onConfirm,
  onCancel,
  title = "Подтверждение",
  confirmLabel = "Удалить",
  cancelLabel = "Отмена",
  tone = "danger",
}: {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  // danger — красная кнопка подтверждения (удаление); primary — синяя
  tone?: "danger" | "primary";
}) {
  const confirmCls = tone === "danger" ? "bg-red-600 hover:bg-red-700" : "bg-blue-600 hover:bg-blue-700";
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onCancel} />
      <div className="relative bg-white rounded-xl shadow-2xl p-6 max-w-sm w-full">
        <h3 className="font-semibold text-gray-900 mb-2">{title}</h3>
        <p className="text-sm text-gray-600 mb-4">{message}</p>
        <div className="flex justify-end gap-2">
          <Btn variant="secondary" onClick={onCancel}>{cancelLabel}</Btn>
          <button onClick={onConfirm} className={`px-4 py-2 rounded-lg text-white text-sm font-medium transition-colors ${confirmCls}`}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Toast ────────────────────────────────────────────────────────────────────

export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2500);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="fixed bottom-6 right-6 z-[70] bg-slate-900 text-white px-4 py-3 rounded-lg shadow-lg text-sm font-medium flex items-center gap-2 animate-fade-in">
      <Check className="w-4 h-4 text-green-400" />
      {message}
    </div>
  );
}

// ── Breadcrumb ───────────────────────────────────────────────────────────────

export function Breadcrumb({ parts }: { parts: string[] }) {
  return (
    <div className="flex items-center gap-1 text-sm text-gray-500">
      {parts.map((p, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="text-gray-300">/</span>}
          <span className={i === parts.length - 1 ? "text-gray-800 font-medium" : ""}>{p}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

// ── Pagination ───────────────────────────────────────────────────────────────

// Варианты «Строк на странице»
export const PER_PAGE_OPTIONS = [5, 10, 20, 50, 100];

// Номера страниц с многоточиями: 1 … 4 5 6 … 20
function pageList(page: number, pages: number): (number | "…")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1].filter(p => p >= 1 && p <= pages));
  const sorted = [...set].sort((a, b) => a - b);
  return sorted.flatMap((p, i) => (i > 0 && p - sorted[i - 1] > 1 ? ["…" as const, p] : [p]));
}

export function Pagination({
  page,
  total,
  perPage,
  onPage,
  onPerPage,
}: {
  page: number;
  total: number;
  perPage: number;
  onPage: (p: number) => void;
  // Если задан — выводится выбор «Строк на странице»; при смене — переход на первую страницу
  onPerPage?: (n: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const cur = Math.min(Math.max(page, 1), pages);
  const from = total ? (cur - 1) * perPage + 1 : 0;
  const to = Math.min(cur * perPage, total);
  const navBtn = "w-8 h-8 flex items-center justify-center rounded border border-gray-200 text-gray-500 hover:border-blue-400 disabled:opacity-40 disabled:cursor-not-allowed";
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 border-t border-gray-200">
      <div className="flex items-center gap-4 text-sm text-gray-500">
        <span>Показано {from}–{to} из {total} записей</span>
        {onPerPage && (
          <label className="flex items-center gap-2">
            Строк на странице
            <select
              value={perPage}
              onChange={e => { onPerPage(Number(e.target.value)); onPage(1); }}
              className="px-2 py-1 border border-gray-200 rounded-lg text-sm text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {[...new Set([...PER_PAGE_OPTIONS, perPage])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button onClick={() => onPage(cur - 1)} disabled={cur === 1} className={navBtn}><ChevronLeft className="w-4 h-4" /></button>
        {pageList(cur, pages).map((p, i) => p === "…" ? (
          <span key={`e${i}`} className="w-8 text-center text-gray-400">…</span>
        ) : (
          <button key={p} onClick={() => onPage(p)} className={`w-8 h-8 flex items-center justify-center rounded border text-sm font-medium transition-colors ${p === cur ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 text-gray-600 hover:border-blue-400"}`}>{p}</button>
        ))}
        <button onClick={() => onPage(cur + 1)} disabled={cur === pages} className={navBtn}><ChevronRight className="w-4 h-4" /></button>
      </div>
    </div>
  );
}

// «Строк на странице» — запоминается для каждой таблицы (key) в браузере
export function usePerPage(key: string, def = 10) {
  const storageKey = `perPage:${key}`;
  const [perPage, setPerPageState] = useState(() => {
    try { return Number(localStorage.getItem(storageKey)) || def; } catch { return def; }
  });
  const setPerPage = (n: number) => {
    setPerPageState(n);
    try { localStorage.setItem(storageKey, String(n)); } catch { /* недоступно — только в памяти */ }
  };
  return [perPage, setPerPage] as const;
}

// Пагинация списка: текущая страница, строки страницы, число пустых строк-заполнителей и панель пагинации.
// Номер страницы ограничивается числом страниц (после фильтрации или удаления строк).
export function usePaged<T>(items: T[], key: string, def = 10) {
  const [perPage, setPerPage] = usePerPage(key, def);
  const [rawPage, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const page = Math.min(rawPage, pages);
  const pageItems = items.slice((page - 1) * perPage, page * perPage);
  const fill = items.length > perPage ? perPage - pageItems.length : 0;
  const pager = <Pagination page={page} total={items.length} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />;
  return { page, setPage, perPage, pageItems, fill, pager, offset: (page - 1) * perPage };
}

// Сколько пустых строк добавить на странице page, чтобы она была полной (только если страниц больше одной)
export const fillerCount = (total: number, page: number, perPage: number) => {
  if (total <= perPage) return 0;
  const cur = Math.min(Math.max(page, 1), Math.ceil(total / perPage));
  return perPage - Math.min(perPage, total - (cur - 1) * perPage);
};

// Пустые строки до полной страницы — высота таблицы не меняется при переходе между страницами.
// Высота строки берётся с первой строки той же таблицы.
export function FillerRows({ count, cols }: { count: number; cols: number }) {
  const ref = useRef<HTMLTableRowElement>(null);
  const [h, setH] = useState<number | null>(null);
  useLayoutEffect(() => {
    const first = ref.current?.parentElement?.firstElementChild;
    if (!first || first === ref.current) return;
    const rh = Math.round(first.getBoundingClientRect().height);
    if (rh && rh !== h) setH(rh);
  });
  if (count <= 0) return null;
  return <>{Array.from({ length: count }, (_, i) => (
    <tr key={`filler-${i}`} ref={i === 0 ? ref : undefined} aria-hidden="true" style={{ height: h ?? 41 }}><td colSpan={cols}></td></tr>
  ))}</>;
}

// ── Table sorting ────────────────────────────────────────────────────────────

export type SortDir = "asc" | "desc";
export type SortState = { key: string; dir: SortDir } | null;

// Parses "ДД.ММ.ГГГГ" or "ДД.ММ.ГГГГ, ЧЧ:ММ" into a sortable number.
export function parseRuDate(s: string): number {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})(?:,\s*(\d{2}):(\d{2}))?/.exec(s);
  if (!m) return 0;
  const [, d, mo, y, h = "0", mi = "0"] = m;
  return Number(y) * 100000000 + Number(mo) * 1000000 + Number(d) * 10000 + Number(h) * 100 + Number(mi);
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ── «Дата, время - Пользователь»: кто и когда создал запись реестра ──────────
// В ячейке — дата и время создания, ФИО создавшего — во всплывающей подсказке
export const CREATED_LABEL = "Дата, время создания";
export interface Created { createdAt?: string; createdBy?: string }
// Отметка создания новой записи: текущие дата/время и ФИО авторизованного пользователя
export function useCreatedStamp() {
  const { currentUser } = useApp();
  return (): Required<Created> => ({ createdAt: new Date().toISOString(), createdBy: currentUser?.fullName || currentUser?.name || "—" });
}
export const createdText = (r: Created) => (r.createdAt ? formatDateTime(r.createdAt) : "—");
// Ключ сортировки по дате создания
export const createdSortKey = (r: Created) => (r.createdAt ? new Date(r.createdAt).getTime() : 0);
// Поле «Доп. информация» документа — на всю ширину формы, необязательное
export const INFO_LABEL = "Доп. информация";
export function InfoField({ value, onChange, disabled = false }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <div className="col-span-full">
      <label className="block text-xs font-medium text-gray-500 mb-1">{INFO_LABEL}</label>
      <Textarea value={value} onChange={onChange} rows={2} placeholder={disabled ? "" : "Дополнительная информация по документу"} disabled={disabled} />
    </div>
  );
}

// Номер документа в таблице: при заполненной «Доп. информации» — подсказка с её текстом при наведении
// (номер подчёркнут пунктиром); без текста подсказки нет
export function InfoTip({ info, children }: { info?: string; children: React.ReactNode }) {
  const text = info?.trim();
  return text
    ? <span title={`${INFO_LABEL}: ${text}`} className="cursor-help border-b border-dotted border-current">{children}</span>
    : <>{children}</>;
}

export function CreatedCell({ row, className = "px-4 py-3" }: { row: Created; className?: string }) {
  return (
    <td className={`${className} text-gray-500 whitespace-nowrap`}>
      <span title={row.createdBy ? `Создал: ${row.createdBy}` : undefined} className={row.createdBy ? "cursor-help border-b border-dotted border-gray-300" : undefined}>
        {createdText(row)}
      </span>
    </td>
  );
}

export function useSort<T>(rows: T[], accessors: Record<string, (row: T) => string | number>) {
  const [sort, setSort] = useState<SortState>(null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const acc = accessors[sort.key];
    if (!acc) return rows;
    const copy = [...rows];
    copy.sort((a, b) => {
      const va = acc(a), vb = acc(b);
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "ru");
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [rows, sort, accessors]);
  const toggleSort = (key: string) => setSort(prev => (prev?.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  return { sorted, sort, toggleSort };
}

export function SortTh({
  children,
  sortKey,
  sort,
  onSort,
  align = "left",
  className = "px-4 py-3 font-medium text-gray-500 text-xs uppercase tracking-wide",
}: {
  children: React.ReactNode;
  sortKey: string;
  sort: SortState;
  onSort: (key: string) => void;
  align?: "left" | "right" | "center";
  className?: string;
}) {
  const active = sort?.key === sortKey;
  const Icon = active ? (sort!.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  const alignCls = align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left";
  const justifyCls = align === "right" ? "justify-end" : align === "center" ? "justify-center" : "justify-start";
  return (
    <th className={`${className} ${alignCls}`}>
      <button type="button" onClick={() => onSort(sortKey)} className={`inline-flex w-full items-center gap-1 ${justifyCls} hover:text-gray-700 transition-colors ${active ? "text-gray-700" : ""}`}>
        {children}
        <Icon className={`w-3 h-3 shrink-0 ${active ? "text-blue-600" : "text-gray-400"}`} />
      </button>
    </th>
  );
}

// ── Field ────────────────────────────────────────────────────────────────────

// Красная «*» после названия поля — поле обязательно для заполнения
export function RequiredMark() {
  return <span className="text-red-500 ml-0.5" title="Обязательное поле">*</span>;
}

export function Field({
  label,
  children,
  full = false,
  required = false,
}: {
  label: string;
  children: React.ReactNode;
  full?: boolean;
  // Обязательное поле (в режиме просмотра не передаётся)
  required?: boolean;
}) {
  return (
    <div className={full ? "col-span-2" : ""}>
      <label className="block text-xs font-medium text-gray-500 mb-1">{label}{required && <RequiredMark />}</label>
      {children}
    </div>
  );
}

export function Input({ value, onChange, placeholder = "", disabled = false }: { value: string; onChange?: (v: string) => void; placeholder?: string; disabled?: boolean }) {
  return (
    <input
      value={value}
      onChange={e => onChange?.(e.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50 disabled:text-gray-500"
    />
  );
}

export function Select({ value, onChange, options, disabled = false, optionLabel }: { value: string; onChange?: (v: string) => void; options: string[]; disabled?: boolean; optionLabel?: (v: string) => string }) {
  return (
    <select
      value={value}
      onChange={e => onChange?.(e.target.value)}
      disabled={disabled}
      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50 disabled:text-gray-500 bg-white"
    >
      {options.map(o => <option key={o} value={o}>{optionLabel ? optionLabel(o) : o}</option>)}
    </select>
  );
}

// Множественный выбор из списка по чекбоксам (фильтры реестров, напр. «Статус»).
// Пустой выбор = «все значения» (выводится allLabel).
// hideAll — без пункта «Все» (выбор значений, а не фильтр); allLabel тогда — подсказка при пустом выборе
// selectAll — явный выбор (фильтры отчётов): «Все» отмечает / снимает все варианты списка, есть «Выбрать все» / «Снять все»;
//   выбраны все варианты — выводится allLabel, ничего не выбрано — «Не выбрано»
export function MultiSelect({ values, onChange, options, allLabel = "Все", disabled = false, hideAll = false, selectAll = false, optionLabel }: { values: string[]; onChange: (v: string[]) => void; options: string[]; allLabel?: string; disabled?: boolean; hideAll?: boolean; selectAll?: boolean; optionLabel?: (v: string) => string }) {
  const lab = (v: string) => (optionLabel ? optionLabel(v) : v);
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const update = () => btnRef.current && setRect(btnRef.current.getBoundingClientRect());
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btnRef.current?.contains(t) && !listRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Порядок выбранных — как в списке
  const toggle = (o: string) => onChange(values.includes(o) ? values.filter(v => v !== o) : options.filter(x => x === o || values.includes(x)));
  const chosen = options.filter(o => values.includes(o));
  const allOn = selectAll && options.length > 0 && chosen.length === options.length;
  const noneOn = selectAll && chosen.length === 0;
  const label = selectAll
    ? (allOn ? allLabel : noneOn ? "Не выбрано" : chosen.length <= 2 ? chosen.map(lab).join(", ") : `Выбрано: ${chosen.length} из ${options.length}`)
    : values.length === 0 ? allLabel : values.length <= 2 ? values.map(lab).join(", ") : `Выбрано: ${values.length}`;
  const labelCls = selectAll
    ? (noneOn ? "text-red-500" : "text-gray-900")
    : values.length ? "text-gray-900" : hideAll ? "text-gray-400" : "text-gray-700";

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
        title={selectAll ? (allOn ? allLabel : noneOn ? "Не выбрано" : chosen.map(lab).join(", ")) : values.length ? values.map(lab).join(", ") : allLabel}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 border border-gray-200 rounded-lg text-sm text-left focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50 disabled:text-gray-500 bg-white"
      >
        <span className={`truncate ${labelCls}`}>{label}</span>
        <svg className="w-4 h-4 text-gray-500 shrink-0" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z" clipRule="evenodd" /></svg>
      </button>
      {open && rect && createPortal(
        <div
          ref={listRef}
          style={{ position: "fixed", top: rect.bottom + 4, left: rect.left, minWidth: rect.width, zIndex: 1000 }}
          className="bg-white border border-gray-200 rounded-lg shadow-lg py-1 max-h-72 overflow-auto text-sm"
        >
          {selectAll && (
            <div className="flex items-center justify-between gap-3 px-3 py-1.5 border-b border-gray-100 text-xs">
              <button type="button" onClick={() => onChange([...options])} disabled={allOn} className="text-blue-600 hover:underline disabled:text-gray-300 disabled:no-underline">Выбрать все</button>
              <button type="button" onClick={() => onChange([])} disabled={noneOn} className="text-blue-600 hover:underline disabled:text-gray-300 disabled:no-underline">Снять все</button>
            </div>
          )}
          {selectAll && (
            <label className="flex items-center gap-2 px-3 py-1.5 hover:bg-gray-50 cursor-pointer border-b border-gray-100 font-medium">
              <input
                type="checkbox"
                className="accent-blue-600"
                checked={allOn}
                ref={el => { if (el) el.indeterminate = !allOn && !noneOn; }}
                onChange={() => onChange(allOn ? [] : [...options])}
              />
              <span>{allLabel}</span>
            </label>
          )}
          {!hideAll && !selectAll && (
            <label className="flex items-center gap-2 px-3 py-1.5 hover:bg-gray-50 cursor-pointer border-b border-gray-100">
              <input type="checkbox" className="accent-blue-600" checked={values.length === 0} onChange={() => onChange([])} />
              <span>{allLabel}</span>
            </label>
          )}
          {options.map(o => (
            <label key={o} className="flex items-center gap-2 px-3 py-1.5 hover:bg-gray-50 cursor-pointer whitespace-nowrap">
              <input type="checkbox" className="accent-blue-600" checked={values.includes(o)} onChange={() => toggle(o)} />
              <span>{lab(o)}</span>
            </label>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}

// Выпадающий список «Класс материала» для форм ввода: полные наименования из справочника.
export function KlassSelect({ value, onChange, disabled = false, allLabel, exclude = [] }: { value: string; onChange?: (v: string) => void; disabled?: boolean; allLabel?: string; exclude?: string[] }) {
  const names = initialMaterialClasses.map(c => c.name).filter(n => !exclude.includes(n));
  const options = [...(allLabel ? [allLabel] : []), ...(value && value !== allLabel && !names.includes(value) ? [value] : []), ...names];
  return <Select value={value} onChange={onChange} options={options} disabled={disabled} />;
}

// Код материала: поле хранит код из справочника «Коды материалов» (напр. «1000»),
// везде выводится как «Код-Краткое наименование» (напр. «1000-Au чистое»).
export function materialCodeLabel(value: string, codes: MaterialCode[]): string {
  // Для старых значений поддерживаются краткое наименование и «Краткое наименование-Код»
  const c = codes.find(x => x.code === value || x.shortName === value || `${x.shortName}-${x.code}` === value);
  return c ? `${c.code}-${c.shortName}` : value;
}

// Функция подписи кода материала по текущему справочнику
export function useMaterialCodeLabel() {
  const { materialCodes } = useApp();
  return (value: string) => materialCodeLabel(value, materialCodes);
}

// Выпадающий список «Код материала»: значения — коды справочника «Коды материалов», подписи — «Код-Краткое наименование».
export function MaterialCodeSelect({ value, onChange, disabled = false, allLabel }: { value: string; onChange?: (v: string) => void; disabled?: boolean; allLabel?: string }) {
  const { materialCodes } = useApp();
  const codes = materialCodes.map(c => c.code);
  const options = [...(allLabel ? [allLabel] : []), ...(value && value !== allLabel && !codes.includes(value) ? [value] : []), ...codes];
  return <Select value={value} onChange={onChange} options={options} disabled={disabled} optionLabel={v => (v === allLabel ? v : materialCodeLabel(v, materialCodes))} />;
}

// Класс материала в ячейке таблицы: код, полное наименование — во всплывающей подсказке.
export function KlassCode({ value }: { value: string }) {
  const c = initialMaterialClasses.find(x => x.name === value);
  return <span title={c ? c.name : value} className="cursor-help">{c ? c.code : value}</span>;
}

export function Textarea({ value, onChange, placeholder = "", rows = 3, disabled = false }: { value: string; onChange?: (v: string) => void; placeholder?: string; rows?: number; disabled?: boolean }) {
  return (
    <textarea
      value={value}
      onChange={e => onChange?.(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      disabled={disabled}
      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50 disabled:text-gray-500 resize-none"
    />
  );
}

// ── SearchInput ───────────────────────────────────────────────────────────────

// scope — пояснение внутри поля, по каким колонкам идёт поиск (напр. «Наименование · Краткое»)
export function SearchInput({ value, onChange, placeholder = "Поиск...", scope }: { value: string; onChange: (v: string) => void; placeholder?: string; scope?: string }) {
  return (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        title={scope ? `Поиск по: ${scope}` : undefined}
        className={`w-full pl-9 ${scope ? "pr-36" : "pr-3"} py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent`}
      />
      {scope && (
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 max-w-[8.5rem] truncate rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500" title={`Поиск по: ${scope}`}>
          {scope}
        </span>
      )}
    </div>
  );
}

// Фильтр «Да / Нет» для колонок-флагов
export const YES_NO_ALL = "Все";
export const matchYesNo = (filter: string, v: boolean) => filter === YES_NO_ALL || (filter === "Да") === v;

// ── PageHeader ────────────────────────────────────────────────────────────────

export function PageHeader({
  title,
  subtitle,
  actions,
  breadcrumb,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  breadcrumb?: string[];
}) {
  return (
    <div className="mb-6">
      {breadcrumb && (
        <div className="flex items-center justify-between mb-4">
          <Breadcrumb parts={breadcrumb} />
        </div>
      )}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
          {subtitle && <p className="text-sm text-gray-500 mt-1">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </div>
  );
}

// ── ExportBtn ─────────────────────────────────────────────────────────────────

export function ExportBtn({ onToast }: { onToast: (msg: string) => void }) {
  return (
    <Btn variant="secondary" onClick={() => onToast("Файл экспортирован в Excel")}>
      <FileDown className="w-4 h-4" />
      Экспорт в Excel
    </Btn>
  );
}

// ── Toggle ────────────────────────────────────────────────────────────────────

export function Toggle({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <label className={`flex items-center gap-2 ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
      <div
        onClick={() => !disabled && onChange(!checked)}
        className={`relative w-10 h-5 rounded-full transition-colors ${checked ? "bg-blue-600" : "bg-gray-300"}`}
      >
        <div className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${checked ? "translate-x-5" : ""}`} />
      </div>
      {label && <span className="text-sm text-gray-700">{label}</span>}
    </label>
  );
}

// ── FileChip ──────────────────────────────────────────────────────────────────

export function FileChip({ name, onDownload }: { name: string; onDownload: () => void }) {
  return (
    <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 inline-flex">
      <Paperclip className="w-4 h-4 text-gray-400" />
      <span className="text-sm text-gray-700">{name}</span>
      <button onClick={onDownload} className="text-gray-400 hover:text-blue-600 transition-colors ml-1">
        <Download className="w-4 h-4" />
      </button>
    </div>
  );
}

// ── MultiFileUpload ───────────────────────────────────────────────────────────

export function MultiFileUpload({
  files,
  onChange,
  accept,
  disabled = false,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  accept?: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    onChange([...files, ...Array.from(list)]);
    if (inputRef.current) inputRef.current.value = "";
  };

  const removeFile = (idx: number) => onChange(files.filter((_, i) => i !== idx));

  return (
    <div className="space-y-2">
      {files.map((f, i) => (
        <div key={i} className="flex items-center gap-2">
          <FileChip name={f.name} onDownload={() => {}} />
          {!disabled && (
            <button onClick={() => removeFile(i)} className="text-gray-400 hover:text-red-500 transition-colors p-1" title="Удалить файл">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      ))}
      {files.length === 0 && disabled && <span className="text-sm text-gray-400">Файлы не прикреплены</span>}
      {!disabled && (
        <>
          <input ref={inputRef} type="file" multiple className="hidden" accept={accept} onChange={e => addFiles(e.target.files)} />
          <button
            onClick={() => inputRef.current?.click()}
            title="Добавить файл"
            className="w-8 h-8 flex items-center justify-center rounded-lg border border-dashed border-gray-300 text-gray-400 hover:border-blue-400 hover:text-blue-600 transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>
        </>
      )}
    </div>
  );
}

// ── Tabs ──────────────────────────────────────────────────────────────────────

export function Tabs({ tabs, active, onChange, disabled = [] }: { tabs: string[]; active: string; onChange: (t: string) => void; disabled?: string[] }) {
  return (
    <div className="flex border-b border-gray-200 mb-4">
      {tabs.map(t => (
        <button
          key={t}
          onClick={() => onChange(t)}
          disabled={disabled.includes(t)}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors disabled:text-gray-300 disabled:cursor-not-allowed disabled:hover:text-gray-300 ${active === t ? "border-blue-600 text-blue-600" : "border-transparent text-gray-500 hover:text-gray-700"}`}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

// ── useToast hook ─────────────────────────────────────────────────────────────

export function useToast() {
  const [toast, setToast] = useState<string | null>(null);
  const show = (msg: string) => setToast(msg);
  const clear = () => setToast(null);
  return { toast, show, clear };
}

// ── useConfirm hook ───────────────────────────────────────────────────────────

export function useConfirm() {
  const [state, setState] = useState<{ message: string; onConfirm: () => void } | null>(null);
  const confirm = (message: string, onConfirm: () => void) => setState({ message, onConfirm });
  const cancel = () => setState(null);
  const doConfirm = () => { state?.onConfirm(); cancel(); };
  return { confirmState: state, confirm, cancel, doConfirm };
}
