import React, { useState } from "react";
import { useApp } from "../store/AppContext";
import { PageHeader, Btn, Modal, Field, Input, Select, useToast, Toast, SortTh, useSort, usePaged, FillerRows,
} from "../components/ui";
import { baseMetal, MAIN_SKLAD, spravValues, isGPKlass, isStoneKlass } from "../data/mock";
import { num0 } from "../data/chem";
import { ClipboardCheck, Coins, Gem, FileText, Scale, LucideIcon } from "lucide-react";
import { useScreen } from "../router";
import OpisHraneniyaModal from "../components/OpisHraneniyaModal";
import BalansDmModal from "../components/BalansDmModal";
import AktNzpModal from "../components/AktNzpModal";

// ── Инвентаризационная опись ДМ ────────────────────────────────────────────────

function InventarizationOpisModal({ onClose }: { onClose: () => void }) {
  const { dmItems, materialCodes, chemElements } = useApp();
  const { toast, show, clear } = useToast();
  const [onDate, setOnDate] = useState(() => new Date().toLocaleDateString("ru-RU"));
  const [sklad, setSklad] = useState(MAIN_SKLAD);
  // Сформированная опись — …/inv-opis/sformirovana
  const screen = useScreen();
  const generated = screen.has("sformirovana");
  const setGenerated = (on: boolean) => screen.toggle("sformirovana", on);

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

  const SignRow = () => (
    <div className="grid grid-cols-3 gap-8 text-xs text-center mb-2">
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
          <Btn variant="secondary" onClick={() => show("Отчёт экспортирован")}>Экспорт</Btn>
          <Btn variant="secondary" onClick={onClose}>Закрыть</Btn>
        </>
      }
    >
      <div className="grid grid-cols-3 gap-4 mb-5 items-end">
        <Field label="На дату" required><Input value={onDate} onChange={setOnDate} placeholder="ДД.ММ.ГГГГ" /></Field>
        <Field label="Склад" required><Select value={sklad} options={spravValues("Склады")} onChange={setSklad} /></Field>
        <Btn onClick={() => setGenerated(true)}>Сформировать</Btn>
      </div>

      {!generated ? (
        <div className="text-sm text-gray-500 bg-gray-50 rounded-lg p-8 text-center border border-dashed border-gray-200">
          Задайте параметры и нажмите «Сформировать» для формирования описи
        </div>
      ) : (
        <div className="border border-gray-300 bg-white p-6 text-black text-xs">
          <div className="text-center leading-snug mb-4">
            <p className="font-bold uppercase">Республиканское государственное предприятие</p>
            <p className="font-bold uppercase">Казахстанский монетный двор</p>
            <p className="font-bold uppercase">Национального банка Республики Казахстан</p>
          </div>

          <h2 className="text-center font-bold text-sm tracking-wide mb-4 uppercase">Инвентаризационная опись</h2>

          <div className="text-center mb-4 leading-relaxed">
            <p>Драгоценных металлов и изделий из них,</p>
            <p>находящихся в <span className="border-b border-black px-6">{sklad}</span></p>
            <p>по состоянию на <span className="border-b border-black px-6">{onDate}</span></p>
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
                    <td className="border border-black px-1 py-1">{r.kodLig}</td>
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

const reports: { slug: string; title: string; desc: string; icon: LucideIcon; data: { nom: string; name: string; kol: string; ves: string; status: string }[] }[] = [
  {
    slug: "akt-nzp",
    title: "Акт по итогам инвентаризации НЗП",
    desc: "Результаты инвентаризации драгоценных металлов в незавершённом производстве: факт, баланс, излишки и недостача по кладовым",
    icon: ClipboardCheck,
    data: [],
  },
  {
    slug: "inv-opis",
    title: "Инвентаризационная опись ДМ",
    desc: "Опись фактических остатков драгоценных металлов на складе с химическим составом позиций",
    icon: Coins,
    data: [
      { nom: "5015371", name: "Слиток золота ЗлА-1", kol: "500.25 г", ves: "Сейф №1, Полка 1", status: "Соответствует" },
      { nom: "5015372", name: "Слиток серебра СрА-2", kol: "1000.50 г", ves: "Сейф №1, Полка 2", status: "Соответствует" },
      { nom: "5015376", name: "Слиток платины ПлА-1", kol: "300.00 г", ves: "Сейф №1, Полка 1", status: "Соответствует" },
    ],
  },
  {
    slug: "opis-hraneniya",
    title: "Опись хранения драгоценных материалов",
    desc: "Опись драгоценных металлов и камней на хранении по сейфам и полкам",
    icon: Gem,
    data: [],
  },
  {
    slug: "balans-sdm",
    title: "Баланс наличия и движения ДМ по СДМ",
    desc: "Факт, учётный баланс и отклонения по сырью и сплавам; остатки, приход и расход драгоценных металлов за период",
    icon: Scale,
    data: [],
  },
  {
    slug: "nakladnye",
    title: "Накладные",
    desc: "Сводный журнал приходных и расходных документов за период",
    icon: FileText,
    data: [
      { nom: "ПО-0342", name: "Приходный ордер", kol: "19.08.2026", ves: "В работе", status: "Открыт" },
      { nom: "НО-0205", name: "Накладная на передачу ГП", kol: "19.08.2026", ves: "В работе", status: "Открыт" },
      { nom: "ПО-0341", name: "Приходный ордер", kol: "17.08.2026", ves: "Оформлено", status: "Завершён" },
    ],
  },
];

export function Otchetnost() {
  const { toast, show, clear } = useToast();
  // Экраны: /otchetnost/report/:slug, /otchetnost/inv-opis, /otchetnost/opis-hraneniya
  const screen = useScreen();
  const showOpisHraneniya = screen.has("opis-hraneniya");
  const setShowOpisHraneniya = (open: boolean) => (open ? screen.openTop("opis-hraneniya") : screen.close("opis-hraneniya"));
  const showAktNzp = screen.has("akt-nzp");
  const setShowAktNzp = (open: boolean) => (open ? screen.openTop("akt-nzp") : screen.close("akt-nzp"));
  const showBalans = screen.has("balans-sdm");
  const setShowBalans = (open: boolean) => (open ? screen.openTop("balans-sdm") : screen.close("balans-sdm"));
  const viewReport = reports.find(r => r.slug === screen.after("report")) ?? null;
  const showInvOpis = screen.has("inv-opis");
  const setViewReport = (r: typeof reports[0] | null) => (r ? screen.openTop("report", r.slug) : screen.close("report"));
  const setShowInvOpis = (open: boolean) => (open ? screen.openTop("inv-opis") : screen.close("inv-opis"));

  const { sorted: sortedReportRows, sort: reportSort, toggleSort: toggleReportSort } = useSort(viewReport?.data ?? [], {
    nom: r => r.nom,
    name: r => r.name,
    kol: r => r.kol,
    ves: r => r.ves,
    status: r => r.status,
  });

  const pg8 = usePaged(sortedReportRows, "report-rows");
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
              <Btn onClick={() => r.slug === "inv-opis" ? setShowInvOpis(true) : r.slug === "akt-nzp" ? setShowAktNzp(true) : r.slug === "opis-hraneniya" ? setShowOpisHraneniya(true) : r.slug === "balans-sdm" ? setShowBalans(true) : setViewReport(r)}>Просмотр</Btn>
              <Btn variant="secondary" onClick={() => show(`Отчёт «${r.title}» экспортирован`)}>Экспорт</Btn>
            </div>
          </div>
        ))}
      </div>

      {viewReport && (
        <Modal
          title={viewReport.title}
          onClose={() => setViewReport(null)}
          wide
          footer={
            <>
              <Btn variant="secondary" onClick={() => show(`Отчёт экспортирован`)}>Экспорт</Btn>
              <Btn variant="secondary" onClick={() => setViewReport(null)}>Закрыть</Btn>
            </>
          }
        >
          <p className="text-sm text-gray-500 mb-4">{viewReport.desc}</p>
          <table className="w-full text-sm">
            <thead><tr className="bg-gray-50 text-gray-500 text-xs border-b border-gray-200">
              <SortTh sortKey="nom" sort={reportSort} onSort={toggleReportSort} className="px-3 py-2">Номер/Код</SortTh>
              <SortTh sortKey="name" sort={reportSort} onSort={toggleReportSort} className="px-3 py-2">Наименование</SortTh>
              <SortTh sortKey="kol" sort={reportSort} onSort={toggleReportSort} className="px-3 py-2">Кол-во / Дата</SortTh>
              <SortTh sortKey="ves" sort={reportSort} onSort={toggleReportSort} className="px-3 py-2">Место / Статус</SortTh>
              <SortTh sortKey="status" sort={reportSort} onSort={toggleReportSort} className="px-3 py-2">Результат</SortTh>
            </tr></thead>
            <tbody className="divide-y divide-gray-100">
              {pg8.pageItems.map((row, i) => (
                <tr key={i} className="hover:bg-gray-50">
                  <td className="px-3 py-2 text-blue-600 font-medium">{row.nom}</td>
                  <td className="px-3 py-2 font-medium">{row.name}</td>
                  <td className="px-3 py-2 text-gray-600">{row.kol}</td>
                  <td className="px-3 py-2 text-gray-600">{row.ves}</td>
                  <td className="px-3 py-2">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${
                      row.status === "Соответствует" || row.status === "Завершён" || row.status === "В норме"
                        ? "bg-green-100 text-green-700 border-green-200"
                        : row.status === "Открыт"
                          ? "bg-blue-100 text-blue-700 border-blue-200"
                          : "bg-yellow-100 text-yellow-700 border-yellow-200"
                    }`}>{row.status}</span>
                  </td>
                </tr>
              ))}
              <FillerRows count={pg8.fill} cols={5} />
            </tbody>
          </table>
          {pg8.pager}
        </Modal>
      )}
      {showInvOpis && <InventarizationOpisModal onClose={() => setShowInvOpis(false)} />}
      {showOpisHraneniya && <OpisHraneniyaModal onClose={() => setShowOpisHraneniya(false)} />}
      {showBalans && <BalansDmModal onClose={() => setShowBalans(false)} />}
      {showAktNzp && <AktNzpModal onClose={() => setShowAktNzp(false)} />}
      {toast && <Toast message={toast} onDone={clear} />}
    </div>
  );
}
