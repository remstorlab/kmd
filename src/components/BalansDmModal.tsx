import React, { useRef, useState } from "react";
import { exportReportXlsx, useAutoExport } from "../utils/reportXlsx";
import { useApp } from "../store/AppContext";
import { Btn, Modal, Field, Select, MultiSelect, useToast, Toast, parseRuDate } from "./ui";
import { ChemComposition, OperPosition, SkladDoc, VydachaDocPosition, baseMetal, isStoneKlass, spravValues, opVydacha, opVozvrat, MAIN_SKLAD } from "../data/mock";
import type { PrihodPosition } from "./DMPositionFormModal";
import { useScreen } from "../router";
import ReportActions from "./ReportActions";
import ReportStamp, { useFormedAt } from "./ReportStamp";
import { fmtTime } from "../utils/reportStamp";

// ── Баланс наличия и движения ДМ по СДМ ──────────────────────────────────────
// Таблица 1: Факт / Баланс / Отклонение по сырью и сплавам для каждого металла.
//   Баланс — учётный остаток склада ДМ; Факт — по умолчанию равен балансу, уточняется по результатам взвешивания.
// Таблица 2: Остаток на начало, ПРИХОД, РАСХОД, Остаток на конец периода (масса в чистоте).
//   Движение — документы склада (приём, требование, выдача, возврат СГП №2) по направлению отправитель → получатель
//   и операции «Движения материала» (для СДМ №2): выдача в подотчёт — расход, возврат — приход.

const ALL_METALS = "Все металлы";
const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const dateCls = "w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white";

const pad = (n: number) => String(n).padStart(2, "0");
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isoToRu = (iso: string) => (iso ? iso.split("-").reverse().join(".") : "");
const isoToNum = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return y * 100000000 + m * 1000000 + d * 10000;
};
const longDate = (iso: string) => {
  if (!iso) return "«____» ____________ 20___ г.";
  const [y, m, d] = iso.split("-");
  return `«${d}» ${MONTHS[Number(m) - 1]} ${y} г.`;
};
const num = (v: string | undefined) => {
  const n = parseFloat(String(v ?? "").replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(n) ? n : 0;
};
// Масса, г: два знака, десятичная запятая (как в остальных отчётах)
const fmt = (v: number) => (Math.abs(v) < 0.005 ? "0,00" : v.toFixed(2).replace(".", ","));
const fmtDelta = (v: number) => (Math.abs(v) < 0.005 ? "0,00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2).replace(".", ",")}`);

type Kind = "raw" | "alloy";
const KIND_LABEL: Record<Kind, string> = { raw: "Сырьё", alloy: "Сплавы" };

interface Mass { code: string; netWeight: number; chem?: ChemComposition }

export default function BalansDmModal({ onClose, autoExport }: { onClose: () => void; autoExport?: boolean }) {
  const { dmItems, gpItems, operations, skladDocs, vydachaDocs, materialCodes, chemElements } = useApp();
  const { toast, show, clear } = useToast();
  // Сформированный отчёт — …/balans-sdm/sformirovan
  const screen = useScreen();
  const generated = screen.has("sformirovan");
  const setGenerated = (on: boolean) => screen.toggle("sformirovan", on);
  const [formedAt, reform] = useFormedAt(generated);

  const sklady = spravValues("Склады");
  const allMetals = chemElements.filter(e => e.showDm);

  // ── Параметры формирования ──
  // Период по умолчанию — с начала месяца самого раннего документа / операции по сегодня
  const firstOp = [...operations, ...skladDocs, ...vydachaDocs].reduce((m, o) => Math.min(m, parseRuDate(o.date) || Infinity), Infinity);
  const defaultFrom = (() => {
    if (!Number.isFinite(firstOp)) { const d = new Date(); d.setDate(1); return isoOf(d); }
    const y = Math.floor(firstOp / 100000000), m = Math.floor(firstOp / 1000000) % 100;
    return `${y}-${pad(m)}-01`;
  })();
  const [sklad, setSklad] = useState(MAIN_SKLAD);
  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(() => isoOf(new Date()));
  // Драгоценные металлы — справочник «Химический состав» (признак «Отображать в ДМ»), множественный выбор, по умолчанию все
  const [metal, setMetal] = useState<string[]>(() => allMetals.map(m => m.id));
  // Фактические массы по результатам взвешивания: «<металл>|<raw|alloy>» → г
  const [fact, setFact] = useState<Record<string, string>>({});

  const selMetals = allMetals.filter(m => metal.includes(m.id));
  const canGenerate = !!sklad && !!dateFrom && !!dateTo && dateFrom <= dateTo && selMetals.length > 0;

  // Сырьё — чистые металлы, остальное — сплавы
  const kindOf = (code: string): Kind => (/чист/i.test(materialCodes.find(c => c.code === code)?.shortName ?? "") ? "raw" : "alloy");
  const massOf = (p: Mass, id: string) => {
    if (p.chem && Object.keys(p.chem).length > 0) return num(p.chem[id]);
    return baseMetal(p.code, materialCodes).toLowerCase() === id ? p.netWeight : 0;
  };

  // ── Движения по складу ──
  // Документы учитываются в статусах «Оформлено» и «В работе», операции движения материала — «В работе» и «Завершено».
  // Направление определяется по складам документа: получатель = выбранный склад — ПРИХОД, отправитель — РАСХОД.
  // Поэтому один документ перемещения попадает в баланс обоих складов зеркально:
  //   • Требование (СДМ №1 → СДМ №2): расход СДМ №1, приход СДМ №2;
  //   • Накладная на отгрузку ДМ / передачу ГП (СДМ №2 → СГП №2): расход СДМ №2, приход СГП №2;
  //   • Возврат СГП №2 (СГП №2 → СДМ №1 / №2): расход СГП №2, приход склада-получателя;
  //   • Приходный ордер, накладная, акт (поставщик → СДМ №1): приход СДМ №1.
  // Операции движения материала ведутся со склада «СДМ №2»: выдача в подотчёт — расход, возврат — приход.
  const DOC_ST = ["Оформлено", "В работе"];
  const OP_ST = ["В работе", "Завершено"];
  const from = dateFrom ? isoToNum(dateFrom) : 0;
  const to = dateTo ? isoToNum(dateTo) + 9999 : Infinity;

  // Масса строки движения: по химическому составу, без него — чистый вес основного металла кода
  interface MovePos { code: string; net: number; chem?: ChemComposition; klass: string }
  interface Move { date: number; doc: string; dir: "in" | "out"; list: MovePos[]; pending: boolean }
  const scaleChem = (chem: ChemComposition | undefined, k: number): ChemComposition | undefined =>
    !chem || k === 1 ? chem : Object.fromEntries(Object.entries(chem).map(([e, v]) => [e, String(num(v) * k)]));
  // Позиция выдачи / перемещения: при частичной выдаче — только выдаваемая часть
  const vydPos = (p: VydachaDocPosition): MovePos => {
    const lig = p.lig ?? 0;
    const k = p.issue < p.qty ? (p.issueLig && lig ? num(p.issueLig) / lig : p.qty ? p.issue / p.qty : 1) : 1;
    return { code: p.code, net: (p.net ?? 0) * k, chem: scaleChem(p.chem, k), klass: p.klass };
  };
  const prihPos = (p: PrihodPosition): MovePos => ({ code: p.code, net: num(p.net), chem: p.chem, klass: p.klass });
  const opPos = (p: OperPosition): MovePos => ({ code: p.metal ?? "", net: p.net ?? p.ves, chem: p.chem, klass: p.klass });
  // Документ приёма ставит позиции на склад при каждом сохранении; перемещение (требование, выдача, возврат СГП №2)
  // проводится по складу только при «Оформить» — документ «В работе» ещё не отражён в остатке
  const pending = (d: SkladDoc) => !d.prihodPositions && d.status !== "Оформлено";
  const docName = (d: SkladDoc) =>
    `${d.type} № ${d.number} от ${d.date} (${d.sender} → ${d.receiver})${d.status === "В работе" ? " — в работе" : ""}`;

  const movesOf = (sk: string): Move[] => {
    const res: Move[] = [];
    for (const d of [...skladDocs, ...vydachaDocs]) {
      if (!DOC_ST.includes(d.status)) continue;
      const list = d.prihodPositions ? d.prihodPositions.map(prihPos) : (d.positions ?? []).map(vydPos);
      const base = { date: parseRuDate(d.date), doc: docName(d), list, pending: pending(d) };
      if (d.receiver === sk) res.push({ ...base, dir: "in" });
      if (d.sender === sk) res.push({ ...base, dir: "out" });
    }
    if (sk === MAIN_SKLAD) {
      for (const o of operations) {
        if (!OP_ST.includes(o.stage)) continue;
        const date = parseRuDate(o.date);
        const name = (what: string) => `${o.docType || "Документ"} № ${o.document} от ${o.date} — ${what} (${o.vid})${o.stage === "В работе" ? " — в работе" : ""}`;
        // Выдача и возврат проводятся по складу при каждом сохранении операции — оба уже отражены в остатке
        if (opVydacha(o).length) res.push({ date, doc: name("выдача в подотчёт"), dir: "out", list: opVydacha(o).map(opPos), pending: false });
        if (opVozvrat(o).length) res.push({ date, doc: name("возврат"), dir: "in", list: opVozvrat(o).map(opPos), pending: false });
      }
    }
    // Только позиции с металлами: камни не учитываются
    return res
      .map(m => ({ ...m, list: m.list.filter(p => !isStoneKlass(p.klass)) }))
      .filter(m => m.list.length > 0)
      .sort((a, b) => a.date - b.date);
  };
  const moves = movesOf(sklad);
  const posMass = (list: MovePos[], id: string, kind?: Kind) =>
    list.filter(p => !kind || kindOf(p.code) === kind).reduce((s, p) => s + massOf({ code: p.code, netWeight: p.net, chem: p.chem }, id), 0);
  const prihod = moves.filter(m => m.dir === "in" && m.date >= from && m.date <= to);
  const rashod = moves.filter(m => m.dir === "out" && m.date >= from && m.date <= to);
  const later = moves.filter(m => m.date > to);
  const sign = (m: Move) => (m.dir === "in" ? 1 : -1);
  const sumMoves = (list: Move[], id: string, kind?: Kind) => list.reduce((s, m) => s + posMass(m.list, id, kind), 0);

  // Учётный остаток склада сейчас: позиции ДМ и ГП (по массе металлов) на складе и в резерве; камни, позиции в подотчёте
  // и выданные — не числятся. Документы перемещения «В работе» по складу ещё не проведены, но в балансе учитываются —
  // их движение добавляется к остатку (pending)
  const stock = [...dmItems.map(i => ({ ...i, code: i.metal })), ...gpItems.map(i => ({ ...i, netWeight: i.netWeight ?? 0 }))]
    .filter(i => i.sklad === sklad && !isStoneKlass(i.klass) && i.status !== "В подотчёте" && i.status !== "Закрыта");
  const stockMass = (id: string, kind?: Kind) =>
    stock.filter(i => !kind || kindOf(i.code) === kind).reduce((s, i) => s + massOf({ code: i.code, netWeight: i.netWeight, chem: i.chem }, id), 0)
    + moves.filter(m => m.pending).reduce((s, m) => s + sign(m) * posMass(m.list, id, kind), 0);

  // Остаток на конец периода = текущий учётный − приход после периода + расход после периода
  const endKind = (id: string, kind?: Kind) =>
    stockMass(id, kind) - later.reduce((s, m) => s + sign(m) * posMass(m.list, id, kind), 0);
  const endBalance = (id: string) => endKind(id);
  const inSum = (id: string) => sumMoves(prihod, id);
  const outSum = (id: string) => sumMoves(rashod, id);
  // Остаток на начало = остаток на конец − приход за период + расход за период
  const startBalance = (id: string) => endBalance(id) - inSum(id) + outSum(id);

  // Баланс по видам (сырьё / сплавы) на дату окончания
  const balanceKind = (id: string, kind: Kind) => endKind(id, kind);

  // Колонки металлов — только те, по которым есть остаток или движение за период (нулевые колонки не выводятся);
  // если по выбранным металлам ничего нет — выводятся выбранные
  const nz = (v: number) => Math.abs(v) >= 0.005;
  const active = selMetals.filter(m => nz(startBalance(m.id)) || nz(inSum(m.id)) || nz(outSum(m.id)) || nz(endBalance(m.id)));
  const metals = active.length ? active : selMetals;

  const reportRef = useRef<HTMLDivElement>(null);
  const exportXlsx = () => {
    exportReportXlsx(reportRef.current, "Баланс ДМ", `Баланс наличия и движения ДМ ${sklad} ${isoToRu(dateFrom)}-${isoToRu(dateTo)}.xlsx`);
    show("Отчёт выгружен в Excel");
  };
  useAutoExport(autoExport, generated, setGenerated, exportXlsx);
  const factKey = (id: string, kind: Kind) => `${id}|${kind}`;
  const factOf = (id: string, kind: Kind) => (fact[factKey(id, kind)] !== undefined ? num(fact[factKey(id, kind)]) : balanceKind(id, kind));

  const cell = "border border-black px-2 py-1";

  // Секция движения: первая ячейка «ПРИХОД:» / «РАСХОД:» объединена на все строки документов и строку итога
  const movement = (title: string, totalLabel: string, docs: Move[], total: (id: string) => number) => {
    const span = Math.max(docs.length, 1) + 1;
    const head = <td rowSpan={span} className={`${cell} text-left font-semibold align-top`}>{title}</td>;
    return (
      <>
        {docs.length === 0 ? (
          <tr>
            {head}
            <td className={`${cell} text-left text-gray-500`}>Нет документов за период</td>
            {metals.map(m => <td key={m.id} className={`${cell} text-right`}>-</td>)}
          </tr>
        ) : docs.map((x, i) => (
          <tr key={i}>
            {i === 0 && head}
            <td className={`${cell} text-left`}>{x.doc}</td>
            {metals.map(m => <td key={m.id} className={`${cell} text-right`}>{fmt(posMass(x.list, m.id))}</td>)}
          </tr>
        ))}
        <tr className="bg-gray-50">
          <td className={`${cell} text-right italic`}>{totalLabel}</td>
          {metals.map(m => <td key={m.id} className={`${cell} text-right font-semibold`}>{fmt(total(m.id))}</td>)}
        </tr>
      </>
    );
  };
  const toRu = isoToRu(dateTo);
  const fromRu = isoToRu(dateFrom);

  const SignRow = ({ role }: { role: string }) => (
    <div data-xls="sign" className="grid grid-cols-[220px_1fr_1fr_1fr] gap-6 items-end mb-3">
      <span>{role}</span>
      <div className="text-center"><div className="border-b border-black h-5"></div><span className="text-[10px]">(подпись)</span></div>
      <div className="text-center"><div className="border-b border-black h-5"></div><span className="text-[10px]">(дата)</span></div>
      <div className="text-center"><div className="border-b border-black h-5"></div><span className="text-[10px]">(Ф.И.О.)</span></div>
    </div>
  );

  return (
    <Modal
      title="Баланс наличия и движения ДМ по СДМ"
      onClose={onClose}
      extraWide
      footer={<>
        <ReportActions reportRef={reportRef} generated={generated} onDone={show} title="Баланс наличия и движения ДМ по СДМ" fileName={`Баланс наличия и движения ДМ ${sklad} ${isoToRu(dateFrom)}-${isoToRu(dateTo)}`} />
        <Btn variant="secondary" onClick={exportXlsx} disabled={!generated}>Экспорт в Excel</Btn>
        <Btn variant="secondary" onClick={onClose}>Закрыть</Btn>
      </>}
    >
      {/* Параметры формирования */}
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 mb-5 grid grid-cols-6 gap-3 items-end">
        <Field label="Кладовая" required><Select value={sklad} options={sklady} onChange={setSklad} /></Field>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Период с<span className="text-red-500 ml-0.5">*</span></label>
          <input type="date" value={dateFrom} max={dateTo || undefined} onChange={e => setDateFrom(e.target.value)} className={dateCls} />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Период по<span className="text-red-500 ml-0.5">*</span></label>
          <input type="date" value={dateTo} min={dateFrom || undefined} onChange={e => setDateTo(e.target.value)} className={dateCls} />
        </div>
        <Field label="Драгоценный металл"><MultiSelect selectAll values={metal} options={allMetals.map(m => m.id)} onChange={setMetal} allLabel={ALL_METALS} optionLabel={v => { const m = allMetals.find(x => x.id === v); return m ? `${m.name} (${m.shortName})` : v; }} /></Field>
        <button onClick={() => { setSklad(MAIN_SKLAD); setDateFrom(defaultFrom); setDateTo(isoOf(new Date())); setMetal(allMetals.map(m => m.id)); setFact({}); }}
          className="h-9 px-3 text-sm text-gray-600 border border-gray-200 rounded-lg bg-white hover:bg-gray-50">Сбросить</button>
        <Btn onClick={() => { reform(); setGenerated(true); }} disabled={!canGenerate}>Сформировать</Btn>
      </div>

      {!generated ? (
        <div className="text-sm text-gray-500 bg-gray-50 rounded-lg p-8 text-center border border-dashed border-gray-200">
          Задайте параметры и нажмите «Сформировать» для формирования баланса
        </div>
      ) : (
        <div ref={reportRef} className="border border-gray-300 bg-white p-6 text-black text-xs">
          <ReportStamp at={formedAt} />
          <div className="mb-5 leading-relaxed">
            <h2 className="text-center font-bold text-sm tracking-[0.4em] mb-1">БАЛАНС</h2>
            <p className="text-center text-sm">Наличия и движения драгоценных металлов</p>
            <p className="text-center text-sm">
              по кладовой № <span className="border-b border-black px-4">{sklad}</span>
              {" "}за <span className="border-b border-black px-4">{fromRu} – {toRu} {fmtTime(formedAt)}</span>
            </p>
          </div>

          {/* Таблица 1: Факт / Баланс / Отклонение */}
          <div className="overflow-x-auto mb-2">
            <table className="w-full border-collapse border border-black text-center">
              <thead>
                <tr>
                  <th rowSpan={3} className={`${cell} align-middle font-semibold w-40`}>Наименование</th>
                  <th colSpan={metals.length * 3} className={`${cell} font-semibold`}>Металлы, г</th>
                </tr>
                <tr>{metals.map(m => <th key={m.id} colSpan={3} className={`${cell} font-semibold`}>{m.name} ({m.shortName})</th>)}</tr>
                <tr>
                  {metals.map(m => (
                    <React.Fragment key={m.id}>
                      <th className={`${cell} font-normal`}>Факт на {toRu}</th>
                      <th className={`${cell} font-normal`}>Баланс на {toRu}</th>
                      <th className={`${cell} font-normal`}>Отклонение +, −</th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(["raw", "alloy"] as Kind[]).map(kind => (
                  <tr key={kind}>
                    <td className={`${cell} text-left`}>{KIND_LABEL[kind]}</td>
                    {metals.map(m => {
                      const key = factKey(m.id, kind);
                      const bal = balanceKind(m.id, kind);
                      const delta = factOf(m.id, kind) - bal;
                      return (
                        <React.Fragment key={m.id}>
                          <td className={`${cell} p-0`}>
                            <input
                              value={fact[key] ?? fmt(bal)}
                              onChange={e => setFact(f => ({ ...f, [key]: e.target.value }))}
                              className="w-full px-2 py-1 text-right bg-yellow-50/60 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                              title="Фактическая масса по результатам взвешивания"
                            />
                          </td>
                          <td className={`${cell} text-right`}>{fmt(bal)}</td>
                          <td className={`${cell} text-right ${Math.abs(delta) >= 0.005 ? "text-red-600 font-semibold" : ""}`}>{fmtDelta(delta)}</td>
                        </React.Fragment>
                      );
                    })}
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className={`${cell} text-left`}>Итого:</td>
                  {metals.map(m => {
                    const f = factOf(m.id, "raw") + factOf(m.id, "alloy");
                    const b = balanceKind(m.id, "raw") + balanceKind(m.id, "alloy");
                    return (
                      <React.Fragment key={m.id}>
                        <td className={`${cell} text-right`}>{fmt(f)}</td>
                        <td className={`${cell} text-right`}>{fmt(b)}</td>
                        <td className={`${cell} text-right ${Math.abs(f - b) >= 0.005 ? "text-red-600" : ""}`}>{fmtDelta(f - b)}</td>
                      </React.Fragment>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
          <p data-xls="skip" className="text-[10px] text-gray-500 mb-6">«Факт» заполнен учётным остатком — при расхождении введите массу по результатам взвешивания, отклонение пересчитается.</p>

          {/* Таблица 2: Движение */}
          <div className="overflow-x-auto mb-8">
            <table className="w-full border-collapse border border-black text-center">
              <thead>
                <tr>
                  <th rowSpan={metals.length > 1 ? 2 : 1} className={`${cell} align-middle font-semibold w-48`}>Наименование</th>
                  <th rowSpan={metals.length > 1 ? 2 : 1} className={`${cell} align-middle font-semibold`}>Наименование документа</th>
                  <th colSpan={metals.length} className={`${cell} font-semibold`}>Масса в чистоте (г){metals.length === 1 ? ` — ${metals[0].name} (${metals[0].shortName})` : ""}</th>
                </tr>
                {metals.length > 1 && <tr>{metals.map(m => <th key={m.id} className={`${cell} font-normal`}>{m.name} ({m.shortName})</th>)}</tr>}
              </thead>
              <tbody>
                <tr className="font-semibold">
                  <td className={`${cell} text-left`}>Остаток на {fromRu}</td>
                  <td className={cell}></td>
                  {metals.map(m => <td key={m.id} className={`${cell} text-right`}>{fmt(startBalance(m.id))}</td>)}
                </tr>

                {movement("ПРИХОД:", "Итого приход", prihod, inSum)}
                {movement("РАСХОД:", "Итого расход", rashod, outSum)}

                <tr className="font-semibold">
                  <td className={`${cell} text-left`}>Остаток на {toRu}</td>
                  <td className={cell}></td>
                  {metals.map(m => <td key={m.id} className={`${cell} text-right`}>{fmt(endBalance(m.id))}</td>)}
                </tr>
              </tbody>
            </table>
          </div>

          <div className="max-w-4xl">
            <SignRow role="Начальник УИДМ" />
            <SignRow role="Начальник ПТО" />
            <SignRow role="Главный технолог-начальник КТО" />
            <SignRow role="Экономист ФЭО" />
            <SignRow role="Бухгалтер ОБУ" />
          </div>
          <p className="text-[10px] text-gray-500 mt-2">Сформировано {longDate(isoOf(new Date()))}</p>
        </div>
      )}
      {toast && <Toast message={toast} onDone={clear} />}
    </Modal>
  );
}
