import React, { useRef, useState } from "react";
import { exportReportXlsx, useAutoExport } from "../utils/reportXlsx";
import { useApp } from "../store/AppContext";
import { PageHeader, Btn, Modal, Field, Input, Select, useToast, Toast } from "../components/ui";
import { baseMetal, MAIN_SKLAD, spravValues, isGPKlass, isStoneKlass } from "../data/mock";
import { num0 } from "../data/chem";
import { Coins, Gem, Scale, UserCheck, LucideIcon } from "lucide-react";
import { useScreen } from "../router";
import OpisHraneniyaModal from "../components/OpisHraneniyaModal";
import BalansDmModal from "../components/BalansDmModal";
import PodotchetBalansModal from "../components/PodotchetBalansModal";
import ReportActions from "../components/ReportActions";
import ReportStamp, { useFormedAt } from "../components/ReportStamp";
import { fmtTime } from "../utils/reportStamp";

// ── Инвентаризационная опись ДМ ────────────────────────────────────────────────

function InventarizationOpisModal({ onClose, autoExport }: { onClose: () => void; autoExport?: boolean }) {
  const { dmItems, materialCodes, chemElements } = useApp();
  const { toast, show, clear } = useToast();
  // «На дату» — всегда текущая дата на момент открытия отчёта, не редактируется
  const [onDate] = useState(() => new Date().toLocaleDateString("ru-RU"));
  const [sklad, setSklad] = useState(MAIN_SKLAD);
  // Сформированная опись — …/inv-opis/sformirovana
  const screen = useScreen();
  const generated = screen.has("sformirovana");
  const setGenerated = (on: boolean) => screen.toggle("sformirovana", on);
  const [formedAt, reform] = useFormedAt(generated);

  // Фактическое наличие на выбранном складе: позиции ДМ (без ГП и камней), физически находящиеся на складе
  // («На складе» и «Резерв»; выданные в подотчёт и закрытые — не числятся)
  const stock = dmItems.filter(it => it.sklad === sklad && !isGPKlass(it.klass) && !isStoneKlass(it.klass) && (it.status === "На складе" || it.status === "Резерв"));
  // Масса элемента в позиции, г: по хим. составу позиции; без состава — чистый вес основного металла
  const massOf = (it: (typeof stock)[number], id: string) =>
    it.chem && Object.keys(it.chem).length > 0 ? num0(it.chem[id]) : baseMetal(it.metal, materialCodes).toLowerCase() === id ? it.netWeight : 0;
  const rows = stock.map(it => ({
    // Код ДМ — код материала (справочник «Коды материалов»), только код
    kodDm: it.metal,
    kodLig: it.proba ? String(it.proba).replace(".", ",") : "-",
    name: it.name,
    nomenkl: it.nomenkl,
    ligWeight: it.ligWeight,
    chem: Object.fromEntries(chemElements.map(e => [e.id, massOf(it, e.id)])) as Record<string, number>,
  }));
  // Колонки состава — только элементы со значением > 0 хотя бы у одной позиции описи (порядок — как в справочнике)
  const els = chemElements.filter(e => rows.some(r => r.chem[e.id] > 0));
  const totalLig = rows.reduce((s, r) => s + r.ligWeight, 0);
  const totalOf = (id: string) => rows.reduce((s, r) => s + r.chem[id], 0);
  const fmt = (v: number) => v.toFixed(2).replace(".", ",");
  const chemCols = Math.max(els.length, 1);
  const colCount = 5 + chemCols;

  const reportRef = useRef<HTMLDivElement>(null);
  const exportXlsx = () => {
    exportReportXlsx(reportRef.current, "Инвентаризационная опись", `Инвентаризационная опись ДМ ${sklad} на ${onDate}.xlsx`);
    show("Отчёт выгружен в Excel");
  };
  useAutoExport(autoExport, generated, setGenerated, exportXlsx);

  const SignRow = () => (
    <div data-xls="sign" className="grid grid-cols-3 gap-8 text-xs text-center mb-2">
      <div><div className="border-b border-black h-6"></div><span>(подпись)</span></div>
      <div><div className="border-b border-black h-6"></div><span>(дата)</span></div>
      <div><div className="border-b border-black h-6"></div><span>(Ф.И.О.)</span></div>
    </div>
  );

  return (
    <Modal
      title="Инвентаризационная опись ДМ"
      onClose={onClose}
      extraWide
      footer={
        <>
          <ReportActions reportRef={reportRef} generated={generated} onDone={show} title="Инвентаризационная опись ДМ" fileName={`Инвентаризационная опись ДМ ${sklad} на ${onDate}`} />
          <Btn variant="secondary" onClick={exportXlsx} disabled={!generated}>Экспорт в Excel</Btn>
          <Btn variant="secondary" onClick={onClose}>Закрыть</Btn>
        </>
      }
    >
      <div className="grid grid-cols-3 gap-4 mb-5 items-end">
        <Field label="На дату" required><Input value={onDate} disabled /></Field>
        <Field label="Склад" required><Select value={sklad} options={spravValues("Склады")} onChange={setSklad} /></Field>
        <Btn onClick={() => { reform(); setGenerated(true); }}>Сформировать</Btn>
      </div>

      {!generated ? (
        <div className="text-sm text-gray-500 bg-gray-50 rounded-lg p-8 text-center border border-dashed border-gray-200">
          Задайте параметры и нажмите «Сформировать» для формирования описи
        </div>
      ) : (
        <div ref={reportRef} className="border border-gray-300 bg-white p-6 text-black text-xs">
          <ReportStamp at={formedAt} />
          <div className="text-center leading-snug mb-4">
            <p className="font-bold uppercase">Республиканское государственное предприятие</p>
            <p className="font-bold uppercase">Казахстанский монетный двор</p>
            <p className="font-bold uppercase">Национального банка Республики Казахстан</p>
          </div>

          <h2 className="text-center font-bold text-sm tracking-wide mb-4 uppercase">Инвентаризационная опись</h2>

          <div className="text-center mb-4 leading-relaxed">
            <p>Драгоценных металлов и изделий из них,</p>
            <p>находящихся в <span className="border-b border-black px-6">{sklad}</span></p>
            <p>по состоянию на <span className="border-b border-black px-6">{onDate} {fmtTime(formedAt)}</span></p>
          </div>

          <h3 className="text-center font-bold tracking-widest mb-3">Р А С П И С К А</h3>

          <p className="mb-3 text-justify">
            Я, <span className="border-b border-black px-10">&nbsp;</span> даю настоящую расписку в том, что к началу проведения
            инвентаризации все расходные и приходные документы на драгоценные металлы и изделия из них сданы в бухгалтерию и все
            драгоценные металлы и изделия из них, поступившие на мою ответственность, оприходованы, а выбывшие списаны в расход.
          </p>
          <div className="space-y-1.5 mb-4">
            <p>Материально-ответственное лицо: <span className="border-b border-black px-16">&nbsp;</span></p>
            <p>Комиссия в составе:</p>
            <p>Председателя <span className="border-b border-black px-16">&nbsp;</span></p>
            <p>Членов комиссии <span className="border-b border-black px-16">&nbsp;</span></p>
            <p>Действующая на основании приказа № <span className="border-b border-black px-16">&nbsp;</span></p>
            <p>Произвела снятие остатков у материально ответственного лица <span className="border-b border-black px-8">&nbsp;</span></p>
            <p>При проверке фактического наличия оказалось:</p>
          </div>

          <div className="overflow-x-auto mb-6">
            <table className="w-full border-collapse border border-black text-center" style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th rowSpan={3} className="border border-black px-1 py-1 align-middle">Код ДМ</th>
                  <th rowSpan={3} className="border border-black px-1 py-1 align-middle">Код Лиг.</th>
                  <th rowSpan={3} className="border border-black px-1 py-1 align-middle">Наименование изделия, лигатуры, полуфабриката и т.д.</th>
                  <th rowSpan={3} className="border border-black px-1 py-1 align-middle">Номенкл. номер</th>
                  <th colSpan={1 + chemCols} className="border border-black px-1 py-1">Числится на складе</th>
                </tr>
                <tr>
                  <th rowSpan={2} className="border border-black px-1 py-1 align-middle">Вес лигатурный (г)</th>
                  <th colSpan={chemCols} className="border border-black px-1 py-1">В составе лигатуры чистых металлов (г)</th>
                </tr>
                <tr>
                  {/* Колонки элементов формируются динамически по составу позиций описи */}
                  {els.length === 0 ? <th className="border border-black px-1 py-1">-</th> : els.map(e => (
                    <th key={e.id} className="border border-black px-1 py-1 whitespace-nowrap">{e.name} ({e.shortName})</th>
                  ))}
                </tr>
                <tr>
                  {Array.from({ length: colCount }).map((_, i) => (
                    <th key={i} className="border border-black px-1 py-0.5 font-normal">{i + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td colSpan={colCount} className="border border-black px-2 py-3 text-gray-500">На складе нет позиций ДМ</td></tr>
                )}
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td className="border border-black px-1 py-1 font-mono">{r.kodDm}</td>
                    <td data-xls="text" className="border border-black px-1 py-1">{r.kodLig}</td>
                    <td className="border border-black px-2 py-1 text-left">{r.name}</td>
                    <td className="border border-black px-1 py-1">{r.nomenkl}</td>
                    <td className="border border-black px-1 py-1 text-right">{fmt(r.ligWeight)}</td>
                    {els.length === 0 && <td className="border border-black px-1 py-1">-</td>}
                    {els.map(e => (
                      <td key={e.id} className="border border-black px-1 py-1 text-right">{r.chem[e.id] > 0 ? fmt(r.chem[e.id]) : "-"}</td>
                    ))}
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td colSpan={4} className="border border-black px-2 py-1 text-right">ИТОГО:</td>
                  <td className="border border-black px-1 py-1 text-right">{fmt(totalLig)}</td>
                  {els.length === 0 && <td className="border border-black px-1 py-1">-</td>}
                  {els.map(e => (
                    <td key={e.id} className="border border-black px-1 py-1 text-right">{fmt(totalOf(e.id))}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mb-3">
            <p className="mb-1">Председатель комиссии</p>
            <SignRow />
          </div>
          <div>
            <p className="mb-1">Члены комиссии:</p>
            <SignRow />
            <SignRow />
          </div>
        </div>
      )}
      {toast && <Toast message={toast} onDone={clear} />}
    </Modal>
  );
}

const reports: { slug: string; title: string; desc: string; icon: LucideIcon; }[] = [
  {
    slug: "inv-opis",
    title: "Инвентаризационная опись ДМ",
    desc: "Опись фактических остатков драгоценных металлов на складе с химическим составом позиций",
    icon: Coins,
  },
  {
    slug: "opis-hraneniya",
    title: "Опись хранения драгоценных материалов",
    desc: "Опись драгоценных металлов и камней на хранении по сейфам и полкам",
    icon: Gem,
  },
  {
    slug: "balans-sdm",
    title: "Баланс наличия и движения ДМ по СДМ",
    desc: "Факт, учётный баланс и отклонения по сырью и сплавам; остатки, приход и расход драгоценных металлов за период",
    icon: Scale,
  },
  {
    slug: "balans-podotchet",
    title: "Баланс ДМ у подотчётных лиц",
    desc: "Позиции в подотчёте по открытым операциям выдачи: по подотчётным лицам, с видом и датой операции и массой металлов в чистоте",
    icon: UserCheck,
  },
];

export function Otchetnost() {
  const { toast, show, clear } = useToast();
  // Экраны: /otchetnost/inv-opis, /otchetnost/opis-hraneniya, /otchetnost/balans-sdm
  const screen = useScreen();
  const showOpisHraneniya = screen.has("opis-hraneniya");
  const setShowOpisHraneniya = (open: boolean) => (open ? screen.openTop("opis-hraneniya") : screen.close("opis-hraneniya"));
  const showBalans = screen.has("balans-sdm");
  const setShowBalans = (open: boolean) => (open ? screen.openTop("balans-sdm") : screen.close("balans-sdm"));
  const showPodotchet = screen.has("balans-podotchet");
  const setShowPodotchet = (open: boolean) => (open ? screen.openTop("balans-podotchet") : screen.close("balans-podotchet"));
  const showInvOpis = screen.has("inv-opis");
  const setShowInvOpis = (open: boolean) => (open ? screen.openTop("inv-opis") : screen.close("inv-opis"));
  // Отчёт, открытый кнопкой «Экспорт» на карточке: формируется с параметрами по умолчанию и выгружается в Excel
  const [autoExport, setAutoExport] = useState("");
  const open = (slug: string, exp = false) => {
    setAutoExport(exp ? slug : "");
    if (slug === "inv-opis") setShowInvOpis(true); else if (slug === "opis-hraneniya") setShowOpisHraneniya(true); else if (slug === "balans-podotchet") setShowPodotchet(true); else setShowBalans(true);
  };

  return (
    <div>
      <PageHeader
        title="Отчётность"
        subtitle="Регламентные отчётные формы и описи"
        breadcrumb={["Отчётность"]}
      />

      <div className="grid grid-cols-2 gap-6">
        {reports.map((r, i) => (
          <div key={i} className="bg-white rounded-xl border border-gray-200 p-6 flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600 shrink-0">
                <r.icon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 mb-1">{r.title}</h3>
                <p className="text-sm text-gray-500">{r.desc}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Btn onClick={() => open(r.slug)}>Просмотр</Btn>
              <Btn variant="secondary" onClick={() => open(r.slug, true)}>Экспорт в Excel</Btn>
            </div>
          </div>
        ))}
      </div>

      {showInvOpis && <InventarizationOpisModal autoExport={autoExport === "inv-opis"} onClose={() => setShowInvOpis(false)} />}
      {showOpisHraneniya && <OpisHraneniyaModal autoExport={autoExport === "opis-hraneniya"} onClose={() => setShowOpisHraneniya(false)} />}
      {showBalans && <BalansDmModal autoExport={autoExport === "balans-sdm"} onClose={() => setShowBalans(false)} />}
      {showPodotchet && <PodotchetBalansModal autoExport={autoExport === "balans-podotchet"} onClose={() => setShowPodotchet(false)} />}
      {toast && <Toast message={toast} onDone={clear} />}
    </div>
  );
}
