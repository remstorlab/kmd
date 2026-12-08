import React, { useState } from "react";
import { Btn, Modal, Select, SearchInput, usePaged, KlassCode, probaText, useMaterialCodeLabel, NET_AU_AG, EyeIcon, OborotValue, OBOROT_LABEL, ChemTip } from "./ui";
import { History, Network, List, ChevronRight, ChevronDown, Split, Merge, CornerDownRight } from "lucide-react";
import { DMItem, MaterialCode, PosOp, PosSnap, SGP, isStoneKlass, oborotOf } from "../data/mock";
import { pctFrom, gramsFrom, mainElementOf, num0, r2 } from "../data/chem";
import { useApp } from "../store/AppContext";
import DMPositionViewModal from "./DMPositionViewModal";
import { parseLoc, formatLoc, seyfsOf, polkasOf, useNextNomenkl, NO_LOC } from "./DMPositionFormModal";

// ── Разделение позиции склада и журнал действий (объединение / разделение) ────────

const MAX_PARTS = 20;
const num = (v: string) => parseFloat(String(v).replace(",", "."));
// Веса сравниваются в сотых долях грамма — без ошибок округления дробных чисел
const cents = (v: number) => Math.round(v * 100);
const fmt2 = (c: number) => (c / 100).toFixed(2);

export interface SplitRow { name: string; qty: string; lig: string; seyf: string; polka: string }
export interface SplitPart { name: string; qty: number; ligWeight: number; netWeight: number; chem: Record<string, string>; location: string }

// Равномерное деление: остаток (штук / сотых грамма) раздаётся по одному первым частям
// Наименование, сейф и полка уже заполненных строк сохраняются, новые берут значения исходной позиции
function evenRows(item: DMItem, n: number, prev: SplitRow[] = []): SplitRow[] {
  const loc = parseLoc(item.location);
  const L = cents(item.ligWeight);
  const Q = item.qty;
  return Array.from({ length: n }, (_, i) => ({
    name: prev[i]?.name ?? item.name,
    seyf: prev[i]?.seyf ?? loc.seyf,
    polka: prev[i]?.polka ?? loc.polka,
    qty: Q === 1 ? "1" : Q > 0 ? String(Math.floor(Q / n) + (i < Q % n ? 1 : 0)) : "",
    lig: fmt2(Math.floor(L / n) + (i < L % n ? 1 : 0)),
  }));
}

// Химический состав части пересчитывается от её веса лигатуры по процентам элементов исходной позиции;
// чистый вес — масса основного элемента (как в форме позиции), без состава — по пробе, иначе пропорционально лигатуре
export function buildParts(item: DMItem, rows: SplitRow[], codes: MaterialCode[]): SplitPart[] {
  const pct = pctFrom(item.chem, item.ligWeight);
  const main = mainElementOf(item.metal, codes);
  const hasChem = Object.keys(pct).length > 0;
  return rows.map(r => {
    const lig = cents(num(r.lig)) / 100;
    const chem = hasChem ? gramsFrom(pct, lig) : {};
    const net = isStoneKlass(item.klass) ? 0
      : chem[main] ? num0(chem[main])
      : item.proba > 0 ? r2((lig * item.proba) / 1000)
      : item.ligWeight > 0 ? r2((item.netWeight * lig) / item.ligWeight) : 0;
    return { name: r.name.trim(), qty: item.qty > 0 ? (item.qty === 1 ? 1 : parseInt(r.qty, 10)) : 0, ligWeight: lig, netWeight: net, chem: hasChem ? chem : {}, location: formatLoc(r.seyf, r.polka) };
  });
}

// Новая позиция склада из части: все атрибуты исходной (код материала, класс, проба, оборот, заказчик…), кроме изменённых
export function partItem(src: DMItem, p: SplitPart, id: string, nomenkl: string): DMItem {
  const { id: _id, nomenkl: _n, name: _nm, qty: _q, ligWeight: _l, netWeight: _w, chem: _c, location: _loc, parentId: _p, createdAt: _ca, createdBy: _cb, ...rest } = src;
  const ob = oborotOf(src);
  return { ...rest, id, nomenkl, name: p.name, qty: p.qty, ligWeight: p.ligWeight, netWeight: p.netWeight, location: p.location, chem: src.chem ? p.chem : undefined, ...(ob ? { oborot: ob } : {}) };
}

const inputCls = (bad: boolean) =>
  `w-full px-3 py-1.5 text-sm border rounded-lg focus:outline-none focus:ring-2 ${bad ? "border-red-400 bg-red-50 focus:ring-red-300" : "border-gray-300 focus:ring-blue-500"}`;

export function SplitModal({ item, onClose, onConfirm, onJournal }: {
  item: DMItem;
  onClose: () => void;
  onConfirm: (parts: SplitPart[]) => void;
  onJournal: () => void;
}) {
  const codeLabel = useMaterialCodeLabel();
  const { materialCodes } = useApp();
  const { storageLocations: locs } = useApp();
  const genNomenkl = useNextNomenkl();
  const [viewIdx, setViewIdx] = useState<number | null>(null);
  // Сейф и полка новых позиций — из справочника «Места хранения»; на СГП мест хранения нет
  const seyfs = item.sklad === SGP ? [] : seyfsOf(locs, item.sklad);
  const withCur = (opts: string[], cur: string) => (opts.includes(cur) ? opts : [cur, ...opts]);
  const hasQty = item.qty > 0;
  // Позиция в единственном экземпляре (например, пакет стружки): каждая новая — тоже 1, делится только вес
  const single = item.qty === 1;
  const [count, setCount] = useState("2");
  const [rows, setRows] = useState<SplitRow[]>(() => evenRows(item, 2));

  const resize = (raw: string) => {
    setCount(raw);
    const n = parseInt(raw, 10);
    if (Number.isFinite(n) && n >= 2 && n <= MAX_PARTS) setRows(prev => evenRows(item, n, prev));
  };
  const nParts = parseInt(count, 10);
  const countBad = !(nParts >= 2 && nParts <= MAX_PARTS);
  const setRow = (i: number, p: Partial<SplitRow>) => setRows(prev => prev.map((r, j) => (j === i ? { ...r, ...p } : r)));

  // ── Проверки: у каждой части заполнены поля, суммы совпадают с исходной позицией ──
  const rowErr = rows.map(r => {
    const q = Number(r.qty);
    const l = cents(num(r.lig));
    return {
      name: !r.name.trim(),
      qty: hasQty && !single && !(Number.isInteger(q) && q >= 1),
      lig: !(l > 0),
    };
  });
  const changeSeyf = (i: number, seyf: string) => setRow(i, { seyf, polka: polkasOf(locs, item.sklad, seyf)[0] ?? NO_LOC });
  const sumQty = rows.reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const preview = rowErr.some(e => e.lig) ? null : buildParts(item, rows, materialCodes);
  const sumLig = rows.reduce((s, r) => s + (cents(num(r.lig)) || 0), 0);
  const srcLig = cents(item.ligWeight);
  const qtyDiff = hasQty && !single ? item.qty - sumQty : 0;
  const ligDiff = srcLig - sumLig;
  const errors: string[] = [];
  if (countBad) errors.push(`Количество новых позиций — целое число от 2 до ${MAX_PARTS}`);
  if (rowErr.some(e => e.name)) errors.push("У каждой новой позиции должно быть наименование");
  if (rowErr.some(e => e.qty)) errors.push("Количество каждой новой позиции — целое число не меньше 1");
  if (rowErr.some(e => e.lig)) errors.push("Вес лигатуры каждой новой позиции должен быть больше 0");
  if (hasQty && qtyDiff !== 0) errors.push(`Сумма количества новых позиций (${sumQty}) ${qtyDiff > 0 ? "меньше" : "больше"} количества исходной позиции (${item.qty}) на ${Math.abs(qtyDiff)}`);
  if (ligDiff !== 0) errors.push(`Сумма веса лигатуры новых позиций (${fmt2(sumLig)}) ${ligDiff > 0 ? "меньше" : "больше"} веса исходной позиции (${fmt2(srcLig)}) на ${fmt2(Math.abs(ligDiff))}`);

  const attrs: [string, React.ReactNode][] = [
    ["Номенкл. №", item.nomenkl],
    ["Наименование", item.name],
    ["Класс", <KlassCode value={item.klass} />],
    ["Код материала", codeLabel(item.metal)],
    ["Проба", probaText(item.proba)],
    // Код материала, проба и оборот — общие для всех новых позиций, в таблице частей не повторяются
    [OBOROT_LABEL, <OborotValue value={oborotOf(item)} code={item.metal} />],
    ["Кол-во", item.qty || "—"],
    ["Вес лигат.", item.ligWeight.toFixed(2)],
    [NET_AU_AG, item.netWeight.toFixed(2)],
    ["Место хранения", `${item.sklad}, ${item.location}`],
  ];
  const th = "px-3 py-2 text-left font-medium";
  const sumCls = (bad: boolean) => (bad ? "text-red-600" : "text-green-700");

  return (
    <Modal
      wide
      title="Разделение позиции"
      onClose={onClose}
      headerActions={<JournalBtn onClick={onJournal} />}
      footer={<>
        <Btn variant="secondary" onClick={onClose}>Отмена</Btn>
        <Btn disabled={errors.length > 0} onClick={() => onConfirm(buildParts(item, rows, materialCodes))}>Подтвердить разделение</Btn>
      </>}
    >
      <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 mb-4 grid grid-cols-5 gap-x-4 gap-y-2 text-sm">
        {attrs.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <div className="text-xs text-gray-500">{label}</div>
            <div className="font-medium text-gray-900 truncate">{value}</div>
          </div>
        ))}
      </div>

      <div className="flex items-end gap-3 mb-3 flex-wrap">
        <div className="w-56">
          <label className="block text-xs font-medium text-gray-500 mb-1">На сколько позиций разделить</label>
          <input type="number" min={2} max={MAX_PARTS} value={count} onChange={e => resize(e.target.value)} className={inputCls(countBad)} />
        </div>
        <Btn variant="secondary" onClick={() => setRows(prev => evenRows(item, countBad ? rows.length : nParts, prev.map(r => ({ ...r, qty: "", lig: "" }))))}>Разделить поровну</Btn>
      </div>

      <div className="border border-gray-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="bg-gray-50 text-gray-500 text-xs border-b border-gray-200 whitespace-nowrap">
              <th className={`${th} w-10`}>№</th>
              <th className={`${th} min-w-[22rem] w-[40%]`}>Наименование <span className="text-red-500">*</span></th>
              <th className={`${th} w-24`}>Кол-во{hasQty && !single && <span className="text-red-500"> *</span>}</th>
              <th className={`${th} w-36`}>Вес лигат. <span className="text-red-500">*</span></th>
              <th className={`${th} text-right`}>{NET_AU_AG}</th>
              <th className={th}>Склад</th>
              <th className={th}>Сейф</th>
              <th className={th}>Полка</th>
              <th className="w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="px-3 py-2 text-gray-500">{i + 1}</td>
                <td className="px-3 py-2"><input value={r.name} onChange={e => setRow(i, { name: e.target.value })} className={inputCls(rowErr[i].name)} /></td>
                <td className="px-3 py-2">
                  {single ? <span className="text-gray-900" title="Позиция в единственном экземпляре — каждая новая тоже 1">1</span>
                    : hasQty
                    ? <input inputMode="numeric" value={r.qty} onChange={e => setRow(i, { qty: e.target.value.replace(/\D/g, "") })} className={inputCls(rowErr[i].qty)} />
                    : <span className="text-gray-400">—</span>}
                </td>
                <td className="px-3 py-2">
                  {/* Наведение на вес — хим. состав части (как на складах); вес подчёркнут пунктиром как подсказка */}
                  <ChemTip block chem={preview?.[i].chem}>
                    <input inputMode="decimal" value={r.lig} onChange={e => setRow(i, { lig: e.target.value.replace(/[^\d.,]/g, "") })}
                      className={`${inputCls(rowErr[i].lig)} ${preview && Object.keys(preview[i].chem).length ? "underline decoration-dotted decoration-gray-400 underline-offset-4 cursor-help" : ""}`} />
                  </ChemTip>
                </td>
                <td className="px-3 py-2 text-right text-gray-700">{preview ? preview[i].netWeight.toFixed(2) : "—"}</td>
                <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{item.sklad}</td>
                <td className="px-3 py-2 w-28">
                  {seyfs.length ? <Select value={r.seyf} options={withCur(seyfs, r.seyf)} onChange={v => changeSeyf(i, v)} /> : <span className="text-gray-600">{r.seyf}</span>}
                </td>
                <td className="px-3 py-2 w-28">
                  {seyfs.length ? <Select value={r.polka} options={withCur(polkasOf(locs, item.sklad, r.seyf), r.polka)} onChange={v => setRow(i, { polka: v })} /> : <span className="text-gray-600">{r.polka}</span>}
                </td>
                <td className="px-3 py-2"><EyeIcon onClick={() => setViewIdx(i)} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-gray-50 font-semibold border-t border-gray-200">
              <td colSpan={2} className="px-3 py-2 text-xs uppercase text-gray-600">Итого / исходная позиция</td>
              <td className={`px-3 py-2 ${hasQty && !single ? sumCls(qtyDiff !== 0) : ""}`}>{single ? `${rows.length} × 1` : hasQty ? `${sumQty} / ${item.qty}` : "—"}</td>
              <td className={`px-3 py-2 ${sumCls(ligDiff !== 0)}`}>{fmt2(sumLig)} / {fmt2(srcLig)}</td>
              <td className="px-3 py-2 text-right">{preview ? fmt2(preview.reduce((a, x) => a + cents(x.netWeight), 0)) : "—"}</td>
              <td colSpan={4}></td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-xs text-gray-500 mt-2">
        {single ? "Позиция в единственном экземпляре: каждая новая — тоже 1 шт., делится только вес. " : ""}
        Изменяются наименование, вес лигатуры{hasQty && !single ? ", количество" : ""}, сейф и полка. Код материала, класс, проба, оборот и склад берутся из исходной позиции без изменений.
        Химический состав и чистый вес пересчитываются от веса лигатуры части по процентам элементов исходной позиции (состав — во всплывающей подсказке при наведении на вес лигатуры).
      </p>

      {errors.length > 0 && (
        <div className="mt-3 border border-red-200 bg-red-50 text-red-700 rounded-lg px-4 py-3 text-sm" role="alert">
          <div className="font-medium mb-1">Разделение невозможно:</div>
          <ul className="list-disc pl-5 space-y-0.5">{errors.map(e => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      {viewIdx !== null && preview && (() => {
        const used: string[] = [];
        const noms = preview.map(() => { const n = genNomenkl(used); used.push(n); return n; });
        return <DMPositionViewModal item={partItem(item, preview[viewIdx], `preview-${viewIdx}`, noms[viewIdx])} onClose={() => setViewIdx(null)} />;
      })()}
    </Modal>
  );
}

// ── Журнал: слева исходные позиции, справа результат, между ними — линии связи ───

const ROW_H = 64;
const ROW_GAP = 8;
const LINK_W = 120;

function SnapCard({ s, tone }: { s: PosSnap; tone: "from" | "to" }) {
  return (
    <div
      style={{ height: ROW_H }}
      className={`border rounded-lg px-3 py-1.5 text-xs flex flex-col justify-center min-w-0 ${tone === "from" ? "border-gray-300 bg-white" : "border-blue-200 bg-blue-50"}`}
    >
      <div className="flex items-baseline gap-2 min-w-0">
        <span className="font-mono font-semibold text-gray-900">{s.nomenkl}</span>
        <span className="text-gray-700 truncate" title={s.name}>{s.name}</span>
      </div>
      <div className="text-gray-500 mt-0.5 truncate">
        {s.qty ? `${s.qty} шт · ` : ""}лигат. {s.ligWeight.toFixed(2)} · чист. {s.netWeight.toFixed(2)} · {s.location}
      </div>
    </div>
  );
}

function OpDiagram({ op }: { op: PosOp }) {
  const L = op.sources;
  const R = op.results;
  const rows = Math.max(L.length, R.length);
  const colH = (n: number) => n * ROW_H + (n - 1) * ROW_GAP;
  const H = colH(rows);
  // Короткая колонка выравнивается по центру высоты
  const top = (n: number) => (H - colH(n)) / 2;
  const cy = (n: number, i: number) => top(n) + i * (ROW_H + ROW_GAP) + ROW_H / 2;
  const color = op.kind === "merge" ? "#2563eb" : "#059669";

  const links: { y1: number; y2: number }[] = [];
  if (op.kind === "merge") R.forEach((_, j) => L.forEach((_, i) => links.push({ y1: cy(L.length, i), y2: cy(R.length, j) })));
  else L.forEach((_, i) => R.forEach((_, j) => links.push({ y1: cy(L.length, i), y2: cy(R.length, j) })));

  const col = (items: PosSnap[], tone: "from" | "to") => (
    <div className="flex-1 min-w-0" style={{ paddingTop: top(items.length) }}>
      <div className="flex flex-col" style={{ gap: ROW_GAP }}>{items.map(s => <SnapCard key={s.id} s={s} tone={tone} />)}</div>
    </div>
  );

  return (
    <div className="flex items-stretch" style={{ minHeight: H }}>
      {col(L, "from")}
      <svg width={LINK_W} height={H} viewBox={`0 0 ${LINK_W} ${H}`} className="shrink-0" aria-hidden>
        {links.map((l, k) => (
          <path key={k} d={`M0,${l.y1} C${LINK_W / 2},${l.y1} ${LINK_W / 2},${l.y2} ${LINK_W},${l.y2}`} fill="none" stroke={color} strokeWidth={1.5} strokeOpacity={0.7} />
        ))}
        {L.map((_, i) => <circle key={`l${i}`} cx={2} cy={cy(L.length, i)} r={3.5} fill={color} />)}
        {R.map((_, j) => <circle key={`r${j}`} cx={LINK_W - 2} cy={cy(R.length, j)} r={3.5} fill={color} />)}
      </svg>
      {col(R, "to")}
    </div>
  );
}

const fmtAt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

// Кнопка «Журнал» — в заголовке окон объединения и разделения (одно и то же место в обоих окнах)
export function JournalBtn({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
      title="Журнал объединений и разделений позиций"
    >
      <History className="w-4 h-4" />Журнал
    </button>
  );
}

type OpKind = PosOp["kind"];
type JournalView = "links" | "rows";

const KIND_META: Record<OpKind, { tab: string; icon: typeof Split; badge: string; tone: string }> = {
  split: { tab: "Разделения", icon: Split, badge: "bg-green-50 text-green-700", tone: "text-green-600" },
  merge: { tab: "Объединения", icon: Merge, badge: "bg-blue-50 text-blue-700", tone: "text-blue-600" },
};

// Вид «Позиции»: строка — основная позиция операции (разделённая исходная / полученная объединением),
// по щелчку раскрываются подстроки — части разделения / позиции, вошедшие в объединение
function OpRows({ ops, expanded, toggle }: { ops: PosOp[]; expanded: Set<string>; toggle: (id: string) => void }) {
  const th = "px-3 py-2 text-left font-medium";
  const thR = "px-3 py-2 text-right font-medium";
  const cells = (s: PosSnap, sub: boolean) => (<>
    <td className={`px-3 py-2 font-mono whitespace-nowrap ${sub ? "text-gray-600" : "text-gray-900 font-semibold"}`}>{s.nomenkl}</td>
    <td className={`px-3 py-2 ${sub ? "text-gray-700" : "font-medium text-gray-900"}`}>{s.name}</td>
    <td className="px-3 py-2 text-right">{s.qty || "—"}</td>
    <td className="px-3 py-2 text-right">{s.ligWeight.toFixed(2)}</td>
    <td className="px-3 py-2 text-right">{s.netWeight.toFixed(2)}</td>
    <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{s.location}</td>
  </>);
  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="bg-gray-50 text-gray-500 text-xs border-b border-gray-200 whitespace-nowrap">
            <th className="w-10"></th>
            <th className={th}>Номенкл. №</th>
            <th className={th}>Наименование</th>
            <th className={thR}>Кол-во</th>
            <th className={thR}>Вес лигат.</th>
            <th className={thR}>{NET_AU_AG}</th>
            <th className={th}>Место хранения</th>
            <th className={th}>Операция</th>
            <th className={th}>Дата</th>
            <th className={th}>Пользователь</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {ops.map(op => {
            const meta = KIND_META[op.kind];
            const Icon = meta.icon;
            const split = op.kind === "split";
            // Основная позиция: при разделении — исходная, при объединении — полученная
            const main = split ? op.sources[0] : op.results[0];
            const subs = split ? op.results : op.sources;
            const open = expanded.has(op.id);
            if (!main) return null;
            return (
              <React.Fragment key={op.id}>
                <tr className={`cursor-pointer ${open ? "bg-gray-50" : "hover:bg-gray-50"}`} onClick={() => toggle(op.id)}>
                  <td className="px-3 py-2 text-gray-400">{open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}</td>
                  {cells(main, false)}
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${meta.badge}`}>
                      <Icon className="w-3.5 h-3.5" />
                      {split ? `Разделена на ${subs.length}` : `Объединена из ${subs.length}`}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{fmtAt(op.at)}</td>
                  <td className="px-3 py-2 text-gray-600 whitespace-nowrap">{op.by}</td>
                </tr>
                {open && subs.map((s, i) => (
                  <tr key={`${op.id}-${s.id}-${i}`} className="bg-gray-50/60">
                    <td className="pl-6 pr-1 py-2">
                      <CornerDownRight className={`w-4 h-4 ${meta.tone}`} />
                    </td>
                    {cells(s, true)}
                    <td className="px-3 py-2 text-xs whitespace-nowrap">
                      {/* Направление: часть получена из основной позиции / позиция вошла в основную */}
                      <span className={`inline-flex items-center gap-1 ${meta.tone}`}>
                        {split ? `← часть ${i + 1} из ${subs.length}, из № ${main.nomenkl}` : `→ вошла в № ${main.nomenkl}`}
                      </span>
                    </td>
                    <td colSpan={2}></td>
                  </tr>
                ))}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function OpsJournalModal({ ops, sklad, initialKind, onClose }: {
  ops: PosOp[];
  sklad: string;
  // «all» — открыт не из окна операции: по умолчанию вкладка «Объединения»
  initialKind: OpKind | "all";
  onClose: () => void;
}) {
  const [kind, setKind] = useState<OpKind>(initialKind === "all" ? "merge" : initialKind);
  const [view, setView] = useState<JournalView>("links");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [user, setUser] = useState("Все");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const users = Array.from(new Set(ops.map(o => o.by))).sort();
  const q = search.trim().toLowerCase();
  const filtered = ops
    .filter(o => user === "Все" || o.by === user)
    .filter(o => (!from || o.at.slice(0, 10) >= from) && (!to || o.at.slice(0, 10) <= to))
    .filter(o => !q || [...o.sources, ...o.results].some(x => x.nomenkl.includes(q) || x.name.toLowerCase().includes(q)) || o.by.toLowerCase().includes(q));
  const list = filtered.filter(o => o.kind === kind).sort((a, b) => b.at.localeCompare(a.at));
  const { pageItems, setPage, pager } = usePaged(list, view === "links" ? "ops-journal" : "ops-journal-rows", view === "links" ? 5 : 10);
  const reset = () => { setSearch(""); setUser("Все"); setFrom(""); setTo(""); setPage(1); };
  const f = (fn: () => void) => { fn(); setPage(1); };
  const toggle = (id: string) => setExpanded(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOpen = pageItems.length > 0 && pageItems.every(o => expanded.has(o.id));
  const dateCls = "px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500";
  const views: [JournalView, string, typeof List][] = [["links", "Связи", Network], ["rows", "Позиции", List]];

  return (
    <Modal wide fixedHeight title={`Журнал действий с позициями — ${sklad}`} onClose={onClose} footer={<Btn variant="secondary" onClick={onClose}>Закрыть</Btn>}>
      {/* Основные вкладки: операции разделения и объединения — доступны из любого окна */}
      <div className="flex border-b border-gray-200 mb-4 -mt-1">
        {(["split", "merge"] as OpKind[]).map(k => {
          const meta = KIND_META[k];
          const Icon = meta.icon;
          const active = kind === k;
          return (
            <button
              key={k}
              onClick={() => f(() => setKind(k))}
              className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium border-b-2 -mb-px transition-colors ${active ? "border-blue-600 text-blue-700" : "border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50"}`}
            >
              <Icon className="w-4 h-4" />{meta.tab}
              <span className={`text-xs px-1.5 py-0.5 rounded-full ${active ? "bg-blue-50 text-blue-700" : "bg-gray-100 text-gray-500"}`}>{filtered.filter(o => o.kind === k).length}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-end gap-3 flex-wrap mb-3">
        <div className="flex-1 min-w-56">
          <label className="block text-xs font-medium text-gray-500 mb-1">Поиск</label>
          <SearchInput value={search} onChange={v => f(() => setSearch(v))} placeholder="Номенкл. №, наименование, пользователь" />
        </div>
        <div className="w-44">
          <label className="block text-xs font-medium text-gray-500 mb-1">Пользователь</label>
          <Select value={user} options={["Все", ...users]} onChange={v => f(() => setUser(v))} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Дата с</label>
          <input type="date" value={from} onChange={e => f(() => setFrom(e.target.value))} className={dateCls} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">по</label>
          <input type="date" value={to} onChange={e => f(() => setTo(e.target.value))} className={dateCls} />
        </div>
        <button onClick={reset} className="px-4 py-2 text-sm text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50">Сбросить</button>
      </div>

      <div className="flex items-center gap-3 mb-4">
        {/* Переключатель вида журнала */}
        <div className="inline-flex rounded-lg border border-gray-200 p-0.5 bg-gray-50">
          {views.map(([v, label, Icon]) => (
            <button
              key={v}
              onClick={() => f(() => setView(v))}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-sm rounded-md ${view === v ? "bg-white shadow-sm text-gray-900 font-medium" : "text-gray-500 hover:text-gray-700"}`}
            ><Icon className="w-4 h-4" />{label}</button>
          ))}
        </div>
        <span className="text-xs text-gray-400">
          {view === "links"
            ? "Слева — позиции до действия, справа — после"
            : kind === "split" ? "Строка — разделённая позиция; раскройте, чтобы увидеть полученные части" : "Строка — позиция, полученная объединением; раскройте, чтобы увидеть вошедшие в неё позиции"}
        </span>
        {view === "rows" && pageItems.length > 0 && (
          <button
            onClick={() => setExpanded(prev => { const n = new Set(prev); pageItems.forEach(o => (allOpen ? n.delete(o.id) : n.add(o.id))); return n; })}
            className="ml-auto text-sm text-blue-600 hover:text-blue-800"
          >{allOpen ? "Свернуть все" : "Развернуть все"}</button>
        )}
      </div>

      {list.length === 0 ? (
        <div className="text-center text-sm text-gray-400 py-12">Ничего не найдено</div>
      ) : view === "rows" ? (
        <OpRows ops={pageItems} expanded={expanded} toggle={toggle} />
      ) : (
        <div className="space-y-4">
          {pageItems.map(op => (
            <div key={op.id} className="border border-gray-200 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3 text-sm">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${KIND_META[op.kind].badge}`}>
                  {React.createElement(KIND_META[op.kind].icon, { className: "w-3.5 h-3.5" })}
                  {op.kind === "merge" ? `Объединение: ${op.sources.length} → 1` : `Разделение: 1 → ${op.results.length}`}
                </span>
                <span className="text-gray-700">{fmtAt(op.at)}</span>
                <span className="text-gray-500">{op.by}</span>
              </div>
              <OpDiagram op={op} />
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 border border-gray-200 rounded-lg">{pager}</div>
    </Modal>
  );
}
