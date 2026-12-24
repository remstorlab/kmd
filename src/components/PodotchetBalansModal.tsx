import React, { useRef, useState } from "react";
import { useApp } from "../store/AppContext";
import { Btn, Modal, Field, MultiSelect, useToast, Toast } from "./ui";
import { ChemComposition, baseMetal, opVydacha, spravValues } from "../data/mock";
import { num0 } from "../data/chem";
import { useScreen } from "../router";
import { exportReportXlsx, useAutoExport } from "../utils/reportXlsx";
import ReportActions from "./ReportActions";
import ReportStamp, { useFormedAt } from "./ReportStamp";
import { fmtTime } from "../utils/reportStamp";

// ── Баланс ДМ у подотчётных лиц ──────────────────────────────────────────────
// Позиции, выданные в подотчёт и ещё не возвращённые: операция движения материала «В работе» с типом «Выдача» или
// «Выдача-Возврат», позиция вкладки «Выдача» сейчас на складе в статусе «В подотчёте».
// Группировка — по полю «Подотчётное лицо» операции; у позиции — вид и дата создания операции.
// Колонки химического состава — только элементы со значением > 0 хотя бы у одной позиции отчёта.

const ALL_PERSONS = "Все подотчётные лица";
const ALL_VIDS = "Все виды операций";
const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const fmt = (v: number) => (v > 0 ? v.toFixed(2).replace(".", ",") : "-");
const fmtTotal = (v: number) => v.toFixed(2).replace(".", ",");
const longToday = () => {
  const d = new Date();
  return `«${String(d.getDate()).padStart(2, "0")}» ${MONTHS[d.getMonth()]} ${d.getFullYear()} г.`;
};

interface Row {
  person: string;
  // Дата создания операции движения (ДД.ММ.ГГГГ)
  date: string;
  vid: string;
  code: string;
  proba: string;
  name: string;
  klass: string;
  nomenkl: string;
  qty: number;
  lig: number;
  chem: Record<string, number>;
}

export default function PodotchetBalansModal({ onClose, autoExport }: { onClose: () => void; autoExport?: boolean }) {
  const { operations, dmItems, materialCodes, chemElements } = useApp();
  const { toast, show, clear } = useToast();
  // Сформированный отчёт — …/balans-podotchet/sformirovan
  const screen = useScreen();
  const generated = screen.has("sformirovan");
  const setGenerated = (on: boolean) => screen.toggle("sformirovan", on);
  const [formedAt, reform] = useFormedAt(generated);

  // Значения фильтров — из справочников «Подотчётные лица» и «Виды операций»; множественный выбор, по умолчанию все
  const persons = spravValues("Подотчётные лица");
  const vids = spravValues("Виды операций");
  const [person, setPerson] = useState<string[]>(persons);
  const [vid, setVid] = useState<string[]>(vids);
  // Выбраны все варианты — фильтр не ограничивает (в т.ч. ответственные / виды, которых нет в справочнике)
  const isAll = (sel: string[], opts: string[]) => opts.every(o => sel.includes(o));
  const pass = (sel: string[], opts: string[], v: string) => isAll(sel, opts) || sel.includes(v);

  // Масса элемента, г: по хим. составу; без состава — чистый вес основного металла кода материала
  const massOf = (code: string, net: number, chem: ChemComposition | undefined, id: string) =>
    chem && Object.keys(chem).length > 0 ? num0(chem[id]) : baseMetal(code, materialCodes).toLowerCase() === id ? net : 0;

  // Открытые операции выдачи: «В работе», тип «Выдача» / «Выдача-Возврат»
  const openOps = operations.filter(o => o.stage === "В работе" && (o.type === "Выдача" || o.type === "Выдача-Возврат"));
  const all: Row[] = openOps.flatMap(o => opVydacha(o).flatMap(p => {
    // Запись склада выданной позиции: по id записи (srcId), иначе по номенкл. № выданной части / позиции
    const nom = p.partNomenkl ?? p.nomenkl;
    const it = (p.srcId && dmItems.find(i => i.id === p.srcId)) || dmItems.find(i => i.nomenkl === nom);
    if (!it || it.status !== "В подотчёте") return [];
    const code = it.metal || p.metal || "";
    return [{
      person: o.responsible || "Не указано",
      // Дата создания операции; у операций без отметки создания — дата операции
      date: o.createdAt ? new Date(o.createdAt).toLocaleDateString("ru-RU") : o.date,
      vid: o.vid,
      code,
      proba: it.proba ? String(it.proba).replace(".", ",") : "-",
      name: it.name,
      klass: it.klass,
      nomenkl: it.nomenkl,
      qty: it.qty,
      lig: it.ligWeight,
      chem: Object.fromEntries(chemElements.map(e => [e.id, massOf(code, it.netWeight, it.chem, e.id)])),
    }];
  }));

  const rows = all.filter(r => pass(person, persons, r.person) && pass(vid, vids, r.vid));
  const els = chemElements.filter(e => rows.some(r => r.chem[e.id] > 0));
  const groups = Array.from(new Set(rows.map(r => r.person))).sort((a, b) => a.localeCompare(b, "ru"))
    .map(p => ({ person: p, rows: rows.filter(r => r.person === p) }));

  const cols = ["№ п/п", "Вид операции", "Дата", "Код ДМ", "Код Лиг.", "Наименование", "Класс", "Номенкл. номер", "Кол-во, шт", "Вес лигатурный (г)"];
  const colCount = cols.length + els.length;
  const cell = "border border-black px-1 py-1";

  const totalRow = (label: string, list: Row[], bold = false) => (
    <tr className={bold ? "font-bold" : "font-semibold bg-gray-50"}>
      <td colSpan={8} className={`${cell} text-right px-2`}>{label}</td>
      <td data-xls="int" className={`${cell} text-right`}>{list.reduce((s, r) => s + r.qty, 0)}</td>
      <td className={`${cell} text-right`}>{fmtTotal(list.reduce((s, r) => s + r.lig, 0))}</td>
      {els.map(e => <td key={e.id} className={`${cell} text-right`}>{fmtTotal(list.reduce((s, r) => s + r.chem[e.id], 0))}</td>)}
    </tr>
  );

  const reportRef = useRef<HTMLDivElement>(null);
  const exportXlsx = () => {
    exportReportXlsx(reportRef.current, "Баланс у подотчётных лиц", `Баланс ДМ у подотчётных лиц на ${new Date().toLocaleDateString("ru-RU")}.xlsx`);
    show("Отчёт выгружен в Excel");
  };
  useAutoExport(autoExport, generated, setGenerated, exportXlsx);

  let n = 0;

  return (
    <Modal
      title="Баланс ДМ у подотчётных лиц"
      onClose={onClose}
      extraWide
      footer={<>
        <ReportActions reportRef={reportRef} generated={generated} onDone={show} title="Баланс ДМ у подотчётных лиц" fileName={`Баланс ДМ у подотчётных лиц на ${new Date().toLocaleDateString("ru-RU")}`} />
        <Btn variant="secondary" onClick={exportXlsx} disabled={!generated}>Экспорт в Excel</Btn>
        <Btn variant="secondary" onClick={onClose}>Закрыть</Btn>
      </>}
    >
      {/* Параметры формирования */}
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 mb-5 grid grid-cols-4 gap-3 items-end">
        <Field label="Подотчётное лицо"><MultiSelect selectAll values={person} options={persons} onChange={setPerson} allLabel={ALL_PERSONS} /></Field>
        <Field label="Вид операции"><MultiSelect selectAll values={vid} options={vids} onChange={setVid} allLabel={ALL_VIDS} /></Field>
        <button onClick={() => { setPerson(persons); setVid(vids); }}
          className="h-9 px-3 text-sm text-gray-600 border border-gray-200 rounded-lg bg-white hover:bg-gray-50">Сбросить</button>
        <Btn onClick={() => { reform(); setGenerated(true); }} disabled={person.length === 0 || vid.length === 0}>Сформировать</Btn>
      </div>

      {!generated ? (
        <div className="text-sm text-gray-500 bg-gray-50 rounded-lg p-8 text-center border border-dashed border-gray-200">
          Задайте параметры и нажмите «Сформировать» для формирования отчёта
        </div>
      ) : (
        <div ref={reportRef} className="border border-gray-300 bg-white p-6 text-black text-xs">
          <ReportStamp at={formedAt} />
          {/* Шапка */}
          <div className="text-center leading-snug mb-4">
            <p className="font-bold uppercase">Республиканское государственное предприятие</p>
            <p className="font-bold uppercase">Казахстанский монетный двор</p>
            <p className="font-bold uppercase">Национального банка Республики Казахстан</p>
          </div>
          <h2 className="text-center font-bold text-sm tracking-wide mb-1 uppercase">Баланс драгоценных металлов у подотчётных лиц</h2>
          <div className="text-center mb-4 leading-relaxed">
            <p>по состоянию на <span className="border-b border-black px-4">{longToday()} {fmtTime(formedAt)}</span></p>
            <p>
              Подотчётное лицо: <span className="border-b border-black px-4">{isAll(person, persons) ? "все" : person.join(", ")}</span>
              {" "}Вид операции: <span className="border-b border-black px-4">{isAll(vid, vids) ? "все" : vid.join(", ")}</span>
            </p>
            <p className="text-gray-500">
              Позиции в статусе «В подотчёте» по операциям движения материала «В работе» (тип «Выдача», «Выдача-Возврат»)
            </p>
          </div>

          {rows.length === 0 ? (
            <div className="text-center text-gray-500 py-6">Нет позиций в подотчёте по заданным параметрам</div>
          ) : (
            <div className="overflow-x-auto mb-6">
              <table className="w-full border-collapse border border-black text-center">
                <thead>
                  <tr>
                    {cols.map(c => <th key={c} rowSpan={els.length ? 2 : 1} className={`${cell} align-middle font-semibold`}>{c}</th>)}
                    {els.length > 0 && <th colSpan={els.length} className={`${cell} font-semibold`}>Масса металлов в чистоте (г)</th>}
                  </tr>
                  {els.length > 0 && (
                    <tr>{els.map(e => <th key={e.id} className={`${cell} font-semibold whitespace-nowrap`}>{e.name} ({e.shortName})</th>)}</tr>
                  )}
                  <tr>{Array.from({ length: colCount }, (_, i) => <th key={i} className={`${cell} font-normal py-0.5`}>{i + 1}</th>)}</tr>
                </thead>
                <tbody>
                  {groups.map(g => (
                    <React.Fragment key={g.person}>
                      <tr><td colSpan={colCount} className={`${cell} text-left font-semibold bg-gray-100 px-2`}>Подотчётное лицо: {g.person}</td></tr>
                      {g.rows.map(r => {
                        n += 1;
                        return (
                          <tr key={`${g.person}-${r.nomenkl}-${n}`}>
                            <td className={cell}>{n}</td>
                            <td className={`${cell} text-left px-2`}>{r.vid}</td>
                            <td data-xls="text" className={`${cell} whitespace-nowrap`}>{r.date}</td>
                            <td className={`${cell} font-mono`}>{r.code || "-"}</td>
                            <td data-xls="text" className={cell}>{r.proba}</td>
                            <td className={`${cell} text-left px-2`}>{r.name}</td>
                            <td className={`${cell} text-left px-2 whitespace-nowrap`}>{r.klass || "-"}</td>
                            <td className={cell}>{r.nomenkl}</td>
                            <td data-xls="int" className={`${cell} text-right`}>{r.qty}</td>
                            <td className={`${cell} text-right`}>{fmtTotal(r.lig)}</td>
                            {els.map(e => <td key={e.id} className={`${cell} text-right`}>{fmt(r.chem[e.id])}</td>)}
                          </tr>
                        );
                      })}
                      {totalRow(`Итого по: ${g.person}`, g.rows)}
                    </React.Fragment>
                  ))}
                  {totalRow("ВСЕГО:", rows, true)}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-2 gap-10 mt-4">
            <div>
              <p className="mb-1">Начальник УИДМ</p>
              <div data-xls="sign" className="grid grid-cols-2 gap-4 text-center">
                <div><div className="border-b border-black h-6"></div><span>(подпись)</span></div>
                <div><div className="border-b border-black h-6"></div><span>(Ф.И.О.)</span></div>
              </div>
            </div>
            <div>
              <p className="mb-1">Бухгалтер ОБУ</p>
              <div data-xls="sign" className="grid grid-cols-2 gap-4 text-center">
                <div><div className="border-b border-black h-6"></div><span>(подпись)</span></div>
                <div><div className="border-b border-black h-6"></div><span>(Ф.И.О.)</span></div>
              </div>
            </div>
          </div>
        </div>
      )}
      {toast && <Toast message={toast} onDone={clear} />}
    </Modal>
  );
}
