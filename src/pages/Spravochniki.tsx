import React, { useState, useEffect } from "react";
import { useLocation } from "react-router";
import {
  PageHeader, Btn, Modal, EyeIcon, EditIcon, DeleteIcon, Badge, Toggle,
  useToast, Toast, useConfirm, ConfirmDialog,
  Field, Input, Select, MultiSelect, SortTh, useSort, SearchInput, Pagination, usePerPage, FillerRows, fillerCount, statusColorClass, usePaged,
  CREATED_LABEL, CreatedCell, Created, createdSortKey, useCreatedStamp, RequiredMark, YES_NO_ALL, matchYesNo, useMaterialCodeLabel,
} from "../components/ui";
import { spravochniki, spravValues, SpravItem, OBOROT_DICT, DOP_DICT, DOP_TYPE_CUP, DOP_TYPE_MED_MO, NAZN_PROOF_CODE, DEMO_DICT_CREATED, techOpLossNorms, bullionAffinage, TechOpLossNorm, MaterialCode, initialMaterialClasses, MaterialClass, StorageLocation, ChemElement, MassTolerance, initialStatusDicts, StatusDict, StatusItem, StatusColor, STATUS_COLORS, AlloyGrade, AlloyBase, ALLOY_BASES, ALLOY_RANGE_ELEMENTS, ALLOY_IMPURITIES } from "../data/mock";
import { useApp } from "../store/AppContext";
import ChemCompositionBlock from "../components/ChemCompositionBlock";
import { pctSum } from "../data/chem";
import { matchPage, useScreen } from "../router";
import { ArrowLeft, ArrowDownUp, Gem, Target, Atom, X, Plus, Package, Scale, CircleDot, FileText, Building2, UserRound, Settings2, Tag, Shapes, MapPin, Warehouse, Layers, FlaskConical, Wrench, Ruler, RefreshCw, LucideIcon } from "lucide-react";

type SpravKey = keyof typeof spravochniki;
// Кто и когда создал запись простого справочника: «<справочник>|<код>» → отметка (демо-записи — при настройке системы)
const dictCreated: Record<string, Created> = {};
const dictCreatedOf = (name: string, code: string): Created => dictCreated[`${name}|${code}`] ?? DEMO_DICT_CREATED;

// Адреса справочников: /spravochniki/<slug>
const DICT_SLUG: Record<SpravKey, string> = {
  "Единицы измерения": "edinicy-izmereniya",
  "Типы документов приёмки": "tipy-dokumentov-priemki",
  "Типы документов отгрузки": "tipy-dokumentov-otgruzki",
  "Типы документов движения материала": "tipy-dokumentov-dvizheniya",
  "Заказчики / Организации": "zakazchiki-organizacii",
  "Подотчётные лица": "podotchetnye-lica",
  "Типы операций": "tipy-operaciy",
  "Виды операций": "vidy-operaciy",
  "Склады": "sklady",
  "Технологические операции": "tehnologicheskie-operacii",
  "Тип списания": "tip-spisaniya",
  "Пробы": "proby",
  "Назначение слитков": "naznachenie-slitkov",
  "Типы доп. материалов шихты": "tipy-dop-materialov-shihty",
  "Предельный оборот": "predelnyy-oborot",
};
export const SPRAV_SLUGS = {
  ...DICT_SLUG,
  "Коды материалов": "kody-materialov",
  "Классы материалов": "klassy-materialov",
  "Места хранения": "mesta-hraneniya",
  "Химический состав": "himicheskiy-sostav",
  "Допустимые отклонения от массы": "dopustimye-otkloneniya",
  "Марки сплавов": "marki-splavov",
} as const;
// Справочники статусов: /spravochniki/status-<группа>
const statusSlug = (d: StatusDict) => `status-${d.group}`;
export const STATUS_SPRAV_SLUGS: Record<string, string> = Object.fromEntries(initialStatusDicts.map(d => [d.name, statusSlug(d)]));

// Статусы записей справочников — из справочника статусов «Статусы записей справочников» (Активно / Неактивно)
function useRecordStatuses(): string[] {
  const { statusDicts } = useApp();
  const items = statusDicts.find(d => d.group === "zapisi-spravochnikov")?.items.map(i => i.name) ?? [];
  return items.length ? items : ["Активно", "Неактивно"];
}

// Экраны записей справочника: …/new, …/view/:key, …/edit/:key
function useRecordScreens<T>(items: T[], keyOf: (t: T) => string) {
  const screen = useScreen();
  const editKey = screen.after("edit");
  return {
    showAdd: screen.has("new"),
    viewItem: items.find(i => keyOf(i) === screen.after("view")) ?? null,
    editItem: items.find(i => keyOf(i) === editKey) ?? null,
    editKey,
    goAdd: () => screen.openTop("new"),
    goView: (i: T) => screen.openTop("view", keyOf(i)),
    goEdit: (i: T) => screen.openTop("edit", keyOf(i)),
    closeAll: () => screen.openTop(),
  };
}

const dictIcon: Record<SpravKey, LucideIcon> = {
  "Единицы измерения": Scale,
  "Типы документов приёмки": FileText,
  "Типы документов отгрузки": FileText,
  "Типы документов движения материала": FileText,
  "Заказчики / Организации": Building2,
  "Подотчётные лица": UserRound,
  "Типы операций": Settings2,
  "Виды операций": Layers,
  "Склады": Warehouse,
  "Технологические операции": Wrench,
  "Тип списания": ArrowDownUp,
  "Пробы": Gem,
  "Назначение слитков": Target,
  "Типы доп. материалов шихты": Layers,
  "Предельный оборот": RefreshCw,
};

// Подпись поля «Значение» для справочников, где оно называется иначе
const VALUE_LABEL: Partial<Record<SpravKey, string>> = {
  "Технологические операции": "Наименование",
  "Тип списания": "Наименование",
  "Пробы": "Проба",
  [OBOROT_DICT]: "Предельный оборот",
};
// Подпись поля «Код» для справочников, где оно называется иначе
const PODOTCHET_DICT: SpravKey = "Подотчётные лица";
const CODE_LABEL: Partial<Record<SpravKey, string>> = {
  [PODOTCHET_DICT]: "Табельный №",
  [OBOROT_DICT]: "Код материала",
};
// Справочники только с номером строки и наименованием: номер присваивается автоматически, статуса нет
const NUMBERED: SpravKey[] = ["Тип списания", "Пробы"];

// ── Панель фильтров главного экрана справочника ──────────────────────────────

const ALL = "Все";
const qOf = (s: string) => s.trim().toLowerCase();
const has = (v: string | undefined, q: string) => !q || (v ?? "").toLowerCase().includes(q);

// ── Использование записи справочника в данных системы (запрет удаления) ─────────
// Точное совпадение значения с полем документа / позиции / операции; keys — искать только в полях с этими именами
// (без keys — только строковые поля, чтобы число не совпало с весом или количеством)
function deepHas(data: unknown, needle: string, keys?: string[], key?: string): boolean {
  if (data == null || !needle) return false;
  if (Array.isArray(data)) return data.some(x => deepHas(x, needle, keys, key));
  if (typeof data === "object") return Object.entries(data as Record<string, unknown>).some(([k, v]) => deepHas(v, needle, keys, k));
  if (keys) return !!key && keys.includes(key) && String(data).trim() === needle;
  return typeof data === "string" && data.trim() === needle;
}
// Данные разделов, в которых хранятся значения справочников
function useDataUse() {
  const { dmItems, gpItems, skladDocs, vydachaDocs, operations, shihtovyeKarty, shihtaPrikazy, podotchetniki, storageLocations } = useApp();
  const docs = [dmItems, gpItems, skladDocs, vydachaDocs, operations, shihtovyeKarty, shihtaPrikazy, storageLocations];
  return {
    used: (needle: string, keys?: string[]) => deepHas(docs, needle, keys),
    // Подотчётное лицо с позициями на балансе
    podotchetUsed: (tabelNo: string) => podotchetniki.some(p => p.tabelNo === tabelNo && p.materials.length > 0),
  };
}
// Записи, на коды которых опирается логика системы (лигатура Cu-P, медь МО, запрет стружки для пруфа) — не удаляются
const SYSTEM_CODES: Partial<Record<SpravKey, string[]>> = {
  [DOP_DICT]: [DOP_TYPE_CUP, DOP_TYPE_MED_MO],
  "Назначение слитков": [NAZN_PROOF_CODE],
};
const USED_TITLE = "Запись используется в документах или позициях — удаление недоступно";

function FilterBar({ children, onReset, active }: { children: React.ReactNode; onReset: () => void; active: boolean }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4 flex flex-wrap items-end gap-3">
      {children}
      {active && <button onClick={onReset} className="h-[38px] px-2 text-sm text-blue-600 hover:text-blue-700">Сбросить</button>}
    </div>
  );
}
function FilterSearch({ label, value, onChange, placeholder, scope, w = "w-72" }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; scope?: string; w?: string }) {
  return (
    <div className={w}>
      <label className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
      <SearchInput value={value} onChange={onChange} placeholder={placeholder ?? "Поиск..."} scope={scope} />
    </div>
  );
}
function FilterSelect({ label, value, options, onChange, optionLabel, w = "w-48" }: { label: string; value: string; options: string[]; onChange: (v: string) => void; optionLabel?: (v: string) => string; w?: string }) {
  return (
    <div className={w}>
      <Field label={label}><Select value={value} options={[ALL, ...options]} onChange={onChange} optionLabel={v => (v === ALL ? ALL : optionLabel ? optionLabel(v) : v)} /></Field>
    </div>
  );
}

const emptyNorm: TechOpLossNorm = { unit: "", au: "", ag: "" };
const normCell = (v: string) => v || <span className="text-gray-400">—</span>;

function DictPage({ name, onBack }: { name: SpravKey; onBack: () => void }) {
  const dict = spravochniki[name];
  const valueLabel = VALUE_LABEL[name] ?? "Значение";
  // У технологических операций — нормативы допустимых потерь по золоту и серебру
  const withNorms = name === "Технологические операции";
  // У назначения слитков — минимальная доля аффинированного металла в шихте
  const withAffinage = name === "Назначение слитков";
  const [affinage, setAffinage] = useState(bullionAffinage);
  const [affForm, setAffForm] = useState("");
  const numbered = NUMBERED.includes(name);
  const codeLabel = numbered ? "№" : CODE_LABEL[name] ?? "Код";
  // У подотчётных лиц — должность (выводится в карточке подотчётного лица)
  const withPosition = name === PODOTCHET_DICT;
  // Предельный оборот: код записи — код материала (выбор из справочника «Коды материалов»), значение — целое > 0
  const withMaterialCode = name === OBOROT_DICT;
  // Типы доп. материалов шихты: хим. состав по умолчанию, % — подставляется в окно доп. материала шихтовой карты
  const withChem = name === DOP_DICT;
  const { chemElements } = useApp();
  const chemText = (p: Record<string, string> | undefined) =>
    Object.entries(p ?? {}).filter(([, v]) => parseFloat(v.replace(",", ".")) > 0)
      .map(([k, v]) => `${chemElements.find(e => e.id === k)?.shortName ?? k.toUpperCase()} ${v.replace(".", ",")} %`).join(" · ");
  const { materialCodes, setShihtaPrikazy, setShihtovyeKarty } = useApp();
  const matLabel = useMaterialCodeLabel();
  const codeText = (code: string) => (withMaterialCode ? matLabel(code) : code);
  const recordStatuses = useRecordStatuses();
  const [items, setItems] = useState<SpravItem[]>(dict.items);
  const [norms, setNorms] = useState(techOpLossNorms);
  const createdStamp = useCreatedStamp();
  const [form, setForm] = useState<SpravItem>({ code: "", value: "", status: "Активно" });
  const [normForm, setNormForm] = useState(emptyNorm);
  const { showAdd, viewItem, editItem, editKey, goAdd, goView, goEdit, closeAll } = useRecordScreens(items, i => i.code);
  // Форма заполняется при открытии экрана добавления / редактирования (в т.ч. по прямой ссылке)
  useEffect(() => {
    if (editItem) { setForm(editItem); setNormForm(norms[editItem.code] ?? emptyNorm); setAffForm(affinage[editItem.code] ?? ""); }
    else if (showAdd) {
      const nextNo = String(items.reduce((m, i) => Math.max(m, parseInt(i.code, 10) || 0), 0) + 1);
      setForm({ code: numbered ? nextNo : "", value: "", status: "Активно", ...(withPosition ? { position: "" } : {}) });
      setNormForm(emptyNorm);
      setAffForm("");
    }
  }, [editKey, showAdd]);
  const { toast, show, clear } = useToast();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(ALL);
  const q = qOf(search);
  const filtered = items.filter(i => (has(i.code, q) || (withMaterialCode && has(matLabel(i.code), q)) || has(i.value, q) || (withPosition && has(i.position, q))) && (statusFilter === ALL || i.status === statusFilter));
  const { sorted, sort, toggleSort } = useSort(filtered, {
    code: i => (numbered ? parseInt(i.code, 10) || 0 : codeText(i.code)),
    value: i => (withMaterialCode ? parseInt(i.value, 10) || 0 : i.value),
    position: i => i.position ?? "",
    status: i => i.status,
    created: i => createdSortKey(dictCreatedOf(name, i.code)),
  });

  const openAdd = goAdd;
  const openEdit = goEdit;

  // Удаление: системные записи и записи, значение которых указано в документах / позициях, не удаляются.
  // Предельный оборот — правило, на него не ссылаются документы; пробы хранятся в позициях числом (поле proba)
  const { used, podotchetUsed } = useDataUse();
  const { confirmState, confirm, cancel, doConfirm } = useConfirm();
  const isSystem = (i: SpravItem) => (SYSTEM_CODES[name] ?? []).includes(i.code);
  const isUsed = (i: SpravItem) =>
    withMaterialCode ? false
      : name === "Пробы" ? used(i.value, ["proba"])
      : used(i.value) || (withPosition && podotchetUsed(i.code));
  const delTitle = (i: SpravItem) => (isSystem(i) ? "Системная запись — на её код опирается логика системы, удаление недоступно" : isUsed(i) ? USED_TITLE : "Удалить");
  const remove = (item: SpravItem) => confirm(`Удалить запись «${codeText(item.code)} — ${item.value}»?`, () => {
    const next = items.filter(i => i.code !== item.code);
    setItems(next);
    dict.items = next;
    dict.count = next.length;
    if (withNorms) { delete techOpLossNorms[item.code]; setNorms({ ...techOpLossNorms }); }
    if (withAffinage) { delete bullionAffinage[item.code]; setAffinage({ ...bullionAffinage }); }
    show("Запись удалена");
  });

  const save = () => {
    const code = form.code.trim(), value = form.value.trim();
    if (!code || !value) { show(`Заполните поля «${codeLabel}» и «${valueLabel}»`); return; }
    if (!editItem && items.some(i => i.code === code)) { show(`Запись с полем «${codeLabel}» = ${codeText(code)} уже есть`); return; }
    if (withMaterialCode && !(parseInt(value, 10) > 0)) { show("Предельный оборот — целое число больше 0"); return; }
    if (withChem && pctSum(form.chemPct ?? {}) > 100.005) { show("Сумма содержания элементов больше 100 %"); return; }
    const rec: SpravItem = { ...form, code, value, ...(withPosition ? { position: (form.position ?? "").trim() } : {}) };
    if (withChem) rec.chemPct = Object.fromEntries(Object.entries(form.chemPct ?? {}).filter(([, v]) => v.trim()));
    const next = editItem ? items.map(i => i.code === editItem.code ? rec : i) : [...items, rec];
    if (!editItem) dictCreated[`${name}|${form.code}`] = createdStamp();
    setItems(next);
    // Назначение слитков хранится в приказах на плавку и шихтовых картах значением — при переименовании записи обновляется
    if (withAffinage && editItem && editItem.value !== value) {
      const ren = <T extends { naznachenie?: string }>(x: T): T => (x.naznachenie === editItem.value ? { ...x, naznachenie: value } : x);
      setShihtaPrikazy(prev => prev.map(ren));
      setShihtovyeKarty(prev => prev.map(ren));
    }
    // Справочник — общий источник вариантов для полей форм, поэтому изменения пишем в него.
    dict.items = next;
    dict.count = next.length;
    if (withNorms) {
      // Нормативы читает раздел «Списание», поэтому также пишем их в общий источник
      techOpLossNorms[form.code] = normForm;
      setNorms({ ...techOpLossNorms });
    }
    if (withAffinage) {
      // Правило читает конструктор шихтовой карты — пишем в общий источник
      bullionAffinage[form.code] = affForm.trim();
      setAffinage({ ...bullionAffinage });
    }
    closeAll();
    show("Запись сохранена");
  };

  const pg1 = usePaged(sorted, "sprav-dict");
  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-blue-600 hover:text-blue-700 text-sm font-medium mb-4">
        <ArrowLeft className="w-4 h-4" />
        Назад к справочникам
      </button>

      <div className="text-xs text-gray-500 mb-4">Справочники / {name}</div>

      <PageHeader
        title={name}
        subtitle={`${items.length} значений`}
        actions={<Btn onClick={openAdd}><Plus className="w-4 h-4" />Добавить запись</Btn>}
      />

      <FilterBar active={!!search || statusFilter !== ALL} onReset={() => { setSearch(""); setStatusFilter(ALL); }}>
        <FilterSearch
          label={`${codeLabel} / ${valueLabel}${withPosition ? " / Должность" : ""}`}
          value={search}
          onChange={setSearch}
          scope={withPosition ? "Таб. № · ФИО · Должн." : `${codeLabel} · ${valueLabel}`}
        />
        {!numbered && <FilterSelect label="Статус" value={statusFilter} options={recordStatuses} onChange={setStatusFilter} />}
      </FilterBar>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50 border-b border-gray-200">
            <SortTh sortKey="code" sort={sort} onSort={toggleSort}>{codeLabel}</SortTh>
            <SortTh sortKey="value" sort={sort} onSort={toggleSort}>{valueLabel}</SortTh>
            {withPosition && <SortTh sortKey="position" sort={sort} onSort={toggleSort}>Должность</SortTh>}
            {withNorms && <>
              <th className="px-4 py-3 text-left font-medium text-gray-500 text-xs uppercase tracking-wide">Ед. изм. норматива</th>
              <th className="px-4 py-3 text-right font-medium text-gray-500 text-xs uppercase tracking-wide whitespace-nowrap">Потери Au, %</th>
              <th className="px-4 py-3 text-right font-medium text-gray-500 text-xs uppercase tracking-wide whitespace-nowrap">Потери Ag, %</th>
            </>}
            {withAffinage && <th className="px-4 py-3 text-right font-medium text-gray-500 text-xs uppercase tracking-wide whitespace-nowrap">Мин. доля аффинажа, %</th>}
            {withChem && <th className="px-4 py-3 text-left font-medium text-gray-500 text-xs uppercase tracking-wide">Хим. состав по умолчанию, %</th>}
            {!numbered && <SortTh sortKey="status" sort={sort} onSort={toggleSort}>Статус</SortTh>}
            <SortTh sortKey="created" sort={sort} onSort={toggleSort}>{CREATED_LABEL}</SortTh>
            <th className="w-28"></th>
          </tr></thead>
          <tbody className="divide-y divide-gray-100">
            {pg1.pageItems.map((item, i) => (
              <tr key={i} className="hover:bg-gray-50 transition-colors">
                <td className={`px-4 py-3 text-blue-600 font-medium ${withMaterialCode ? "" : "font-mono"}`}>{codeText(item.code)}</td>
                <td className={`px-4 py-3 text-gray-900 ${withMaterialCode ? "tabular-nums" : ""}`}>{item.value}</td>
                {withPosition && <td className="px-4 py-3 text-gray-700">{item.position || <span className="text-gray-400">—</span>}</td>}
                {withNorms && <>
                  <td className="px-4 py-3 text-gray-500">{normCell(norms[item.code]?.unit ?? "")}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{normCell(norms[item.code]?.au ?? "")}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{normCell(norms[item.code]?.ag ?? "")}</td>
                </>}
                {withAffinage && <td className="px-4 py-3 text-right tabular-nums">{normCell(affinage[item.code] ?? "")}</td>}
                {withChem && <td className="px-4 py-3 text-gray-700 tabular-nums">{chemText(item.chemPct) || <span className="text-gray-400">—</span>}</td>}
                {!numbered && <td className="px-4 py-3"><Badge label={item.status} group="zapisi-spravochnikov" /></td>}
                <CreatedCell row={dictCreatedOf(name, item.code)} />
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <EyeIcon onClick={() => goView(item)} />
                    <EditIcon onClick={() => openEdit(item)} />
                    <DeleteIcon onClick={() => remove(item)} disabled={isSystem(item) || isUsed(item)} title={delTitle(item)} />
                  </div>
                </td>
              </tr>
            ))}
            {pg1.pageItems.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-gray-400">Записи не найдены</td></tr>
            )}
            <FillerRows count={pg1.fill} cols={8} />
          </tbody>
        </table>
        {pg1.pager}
      </div>

      {(showAdd || editItem) && (
        <Modal
          title={editItem ? "Редактировать запись" : "Добавить запись"}
          onClose={() => { closeAll(); }}
          footer={
            <>
              <Btn variant="secondary" onClick={() => { closeAll(); }}>Отмена</Btn>
              <Btn onClick={save}>Сохранить</Btn>
            </>
          }
        >
          <div className="space-y-4">
            {withMaterialCode ? (
              // Код материала — из справочника «Коды материалов»; уже заведённые коды не предлагаются
              <Field label={codeLabel} required><Select
                value={form.code}
                options={["", ...materialCodes.map(c => c.code).filter(c => c === form.code || !items.some(i => i.code === c))]}
                optionLabel={v => (v ? matLabel(v) : "Выберите код материала")}
                onChange={v => setForm(f => ({ ...f, code: v }))}
                disabled={!!editItem}
              /></Field>
            ) : (
              <Field label={codeLabel} required={!numbered}><Input value={form.code} onChange={v => setForm(f => ({ ...f, code: v }))} disabled={!!editItem || numbered} placeholder={withPosition ? "ТН-000" : ""} /></Field>
            )}
            <Field label={valueLabel} required><Input
              value={form.value}
              onChange={v => setForm(f => ({ ...f, value: withMaterialCode ? v.replace(/\D/g, "").replace(/^0+/, "") : v }))}
              placeholder={withPosition ? "Фамилия Имя Отчество" : withMaterialCode ? "Например, 5" : ""}
            /></Field>
            {withMaterialCode && <p className="text-xs text-gray-500">При обороте позиции, равном или большем предельного, позиция выделяется красным и рекомендуется к передаче на аффинаж. Для позиций без своей записи (продукция из СрМ 925) действует предел кода 0925.</p>}
            {withPosition && <Field label="Должность"><Input value={form.position ?? ""} onChange={v => setForm(f => ({ ...f, position: v }))} placeholder="Выводится в карточке подотчётного лица" /></Field>}
            {withNorms && <>
              <Field label="Единицы измерения норматива"><Input value={normForm.unit} onChange={v => setNormForm(f => ({ ...f, unit: v }))} placeholder="% к массе навески" /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Допустимые потери — Золото, %"><Input value={normForm.au} onChange={v => setNormForm(f => ({ ...f, au: v }))} placeholder="Не установлен" /></Field>
                <Field label="Допустимые потери — Серебро, %"><Input value={normForm.ag} onChange={v => setNormForm(f => ({ ...f, ag: v }))} placeholder="Не установлен" /></Field>
              </div>
            </>}
            {withAffinage && <Field label="Мин. доля аффинажа, %"><Input value={affForm} onChange={v => setAffForm(v.replace(/[^\d.,]/g, ""))} placeholder="Не установлено" /></Field>}
            {withChem && <>
              <ChemCompositionBlock scope="shk" percentOnly value={form.chemPct} onChange={(_, p) => setForm(f => ({ ...f, chemPct: p }))} />
              <p className="text-xs text-gray-500">Подставляется в окно доп. материала шихтовой карты при выборе типа; граммы рассчитываются от введённого лигат. веса. Наименование материала в карте — значение записи.</p>
            </>}
            {!numbered && <Field label="Статус" required><Select value={form.status} options={recordStatuses} onChange={v => setForm(f => ({ ...f, status: v }))} /></Field>}
          </div>
        </Modal>
      )}
      {viewItem && (
        <Modal
          title={`Просмотр записи: ${viewItem.value}`}
          onClose={closeAll}
          footer={<>
            <Btn variant="secondary" onClick={() => goEdit(viewItem)}>Редактировать</Btn>
            <Btn variant="secondary" onClick={closeAll}>Закрыть</Btn>
          </>}
        >
          <div className="space-y-4">
            <Field label={codeLabel}><Input value={codeText(viewItem.code)} disabled /></Field>
            <Field label={valueLabel}><Input value={viewItem.value} disabled /></Field>
            {withPosition && <Field label="Должность"><Input value={viewItem.position || "—"} disabled /></Field>}
            {withNorms && <>
              <Field label="Единицы измерения норматива"><Input value={norms[viewItem.code]?.unit || "—"} disabled /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Допустимые потери — Золото, %"><Input value={norms[viewItem.code]?.au || "Не установлен"} disabled /></Field>
                <Field label="Допустимые потери — Серебро, %"><Input value={norms[viewItem.code]?.ag || "Не установлен"} disabled /></Field>
              </div>
            </>}
            {withAffinage && <Field label="Мин. доля аффинажа, %"><Input value={affinage[viewItem.code] || "Не установлено"} disabled /></Field>}
            {withChem && <ChemCompositionBlock scope="shk" percentOnly value={viewItem.chemPct} disabled />}
            {!numbered && <Field label="Статус"><Input value={viewItem.status} disabled /></Field>}
          </div>
        </Modal>
      )}
      {confirmState && <ConfirmDialog message={confirmState.message} onConfirm={doConfirm} onCancel={cancel} />}
      {toast && <Toast message={toast} onDone={clear} />}
    </div>
  );
}

// ── Справочник статусов: Наименование + Цвет ─────────────────────────────────

const colorLabel = (c: StatusColor) => STATUS_COLORS.find(x => x.value === c)?.label ?? c;

function StatusDictPage({ dict, onBack }: { dict: StatusDict; onBack: () => void }) {
  const { setStatusDicts } = useApp();
  const items = dict.items;
  const emptyForm = { name: "", color: "gray" as StatusColor };
  const [form, setForm] = useState(emptyForm);
  const { showAdd, viewItem, editItem, editKey, goAdd, goView, goEdit, closeAll } = useRecordScreens(items, i => i.id);
  // Статус, которым отмечены документы / позиции / записи, не удаляется
  const { used } = useDataUse();
  const statusUsed = (i: StatusItem) => used(i.name, ["status"]);
  useEffect(() => {
    if (editItem) setForm({ name: editItem.name, color: editItem.color });
    else if (showAdd) setForm(emptyForm);
  }, [editKey, showAdd]);
  const { toast, show, clear } = useToast();
  const { confirmState, confirm, cancel, doConfirm } = useConfirm();
  const [search, setSearch] = useState("");
  const [colorFilter, setColorFilter] = useState(ALL);
  const usedColors = STATUS_COLORS.map(c => c.value).filter(c => items.some(i => i.color === c));
  const filtered = items.filter(i => has(i.name, qOf(search)) && (colorFilter === ALL || i.color === colorFilter));
  const { sorted, sort, toggleSort } = useSort(filtered, {
    name: i => i.name,
    color: i => colorLabel(i.color),
  });

  const setItems = (next: StatusItem[]) => setStatusDicts(prev => prev.map(d => (d.group === dict.group ? { ...d, items: next } : d)));
  const name = form.name.trim();
  const duplicate = items.some(i => i.name.toLowerCase() === name.toLowerCase() && i.id !== editItem?.id);
  const canSave = !!name && !duplicate;

  const save = () => {
    if (!canSave) return;
    setItems(editItem
      ? items.map(i => (i.id === editItem.id ? { ...i, name, color: form.color } : i))
      : [...items, { id: `${dict.group}-${Date.now()}`, name, color: form.color }]);
    closeAll();
    show("Запись сохранена");
  };
  const remove = (item: StatusItem) => confirm(`Удалить статус «${item.name}»?`, () => { setItems(items.filter(i => i.id !== item.id)); show("Статус удалён"); });

  const pg2 = usePaged(sorted, "sprav-status");
  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-blue-600 hover:text-blue-700 text-sm font-medium mb-4">
        <ArrowLeft className="w-4 h-4" />
        Назад к справочникам
      </button>

      <div className="text-xs text-gray-500 mb-4">Справочники / {dict.name}</div>

      <PageHeader
        title={dict.name}
        subtitle={`${items.length} значений · используется: ${dict.sections}`}
        actions={<Btn onClick={goAdd}><Plus className="w-4 h-4" />Добавить запись</Btn>}
      />

      <FilterBar active={!!search || colorFilter !== ALL} onReset={() => { setSearch(""); setColorFilter(ALL); }}>
        <FilterSearch label="Наименование" value={search} onChange={setSearch} placeholder="Поиск по наименованию..." />
        <FilterSelect label="Цвет" value={colorFilter} options={usedColors} onChange={setColorFilter} optionLabel={v => colorLabel(v as StatusColor)} />
      </FilterBar>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50 border-b border-gray-200">
            <SortTh sortKey="name" sort={sort} onSort={toggleSort}>Наименование</SortTh>
            <SortTh sortKey="color" sort={sort} onSort={toggleSort}>Цвет</SortTh>
            <th className="w-28"></th>
          </tr></thead>
          <tbody className="divide-y divide-gray-100">
            {pg2.pageItems.map(item => (
              <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3"><Badge label={item.name} group={dict.group} /></td>
                <td className="px-4 py-3 text-gray-700">
                  <span className="inline-flex items-center gap-2">
                    <span className={`w-3.5 h-3.5 rounded-full border ${statusColorClass[item.color]}`} />
                    {colorLabel(item.color)}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <EyeIcon onClick={() => goView(item)} />
                    <EditIcon onClick={() => goEdit(item)} />
                    <DeleteIcon onClick={() => remove(item)} disabled={statusUsed(item)} title={statusUsed(item) ? "Статус установлен у документов или позиций — удаление недоступно" : "Удалить"} />
                  </div>
                </td>
              </tr>
            ))}
            {sorted.length === 0 && (
              <tr><td colSpan={3} className="px-4 py-6 text-center text-sm text-gray-400">{items.length ? "Записи не найдены" : "Нет записей"}</td></tr>
            )}
            <FillerRows count={pg2.fill} cols={3} />
          </tbody>
        </table>
        {pg2.pager}
      </div>

      {(showAdd || editItem) && (
        <Modal
          title={editItem ? "Редактировать запись" : "Добавить запись"}
          onClose={closeAll}
          footer={<>
            <Btn variant="secondary" onClick={closeAll}>Отмена</Btn>
            <Btn onClick={save} disabled={!canSave}>Сохранить</Btn>
          </>}
        >
          <div className="space-y-4">
            <Field label="Наименование" required><Input value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} placeholder="Наименование статуса" /></Field>
            {duplicate && <div className="-mt-2 text-xs text-red-600">Статус с таким наименованием уже есть</div>}
            <Field label="Цвет" required>
              <Select value={form.color} options={STATUS_COLORS.map(c => c.value)} optionLabel={v => colorLabel(v as StatusColor)} onChange={v => setForm(f => ({ ...f, color: v as StatusColor }))} />
            </Field>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Предпросмотр</label>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${statusColorClass[form.color]}`}>{name || "Статус"}</span>
            </div>
          </div>
        </Modal>
      )}
      {viewItem && (
        <Modal
          title={`Статус: ${viewItem.name}`}
          onClose={closeAll}
          footer={<>
            <Btn variant="secondary" onClick={() => goEdit(viewItem)}>Редактировать</Btn>
            <Btn variant="secondary" onClick={closeAll}>Закрыть</Btn>
          </>}
        >
          <div className="space-y-4">
            <Field label="Наименование"><Input value={viewItem.name} disabled /></Field>
            <Field label="Цвет"><Input value={colorLabel(viewItem.color)} disabled /></Field>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Предпросмотр</label>
              <Badge label={viewItem.name} group={dict.group} />
            </div>
          </div>
        </Modal>
      )}
      {confirmState && <ConfirmDialog message={confirmState.message} onConfirm={doConfirm} onCancel={cancel} />}
      {toast && <Toast message={toast} onDone={clear} />}
    </div>
  );
}

// ── Коды материалов ────────────────────────────────────────────────────────────

// Состав кода: «Au 75 % · Ag 12,5 % · Cu 12,5 %»
const compositionText = (comp: Record<string, number> | undefined, short: (id: string) => string) =>
  Object.entries(comp ?? {}).filter(([, v]) => v > 0).map(([k, v]) => `${short(k)} ${String(v).replace(".", ",")} %`).join(" · ");

function MaterialCodesPage({ onBack }: { onBack: () => void }) {
  const { materialCodes: items, setMaterialCodes: setItems, chemElements } = useApp();
  const shortOf = (id: string) => chemElements.find(e => e.id === id)?.shortName ?? id.toUpperCase();
  // % содержания в форме — строками; Cu — остаток сплава: если не заполнен, считается как 100 % − остальные
  const [pctForm, setPctForm] = useState<Record<string, string>>({});
  const compElements = chemElements.filter(e => e.showDm || e.id === "cu" || pctForm[e.id]);
  const pctNum = (v: string | undefined) => { const n = parseFloat((v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
  const othersSum = Math.round(Object.entries(pctForm).filter(([k]) => k !== "cu").reduce((a, [, v]) => a + pctNum(v), 0) * 100) / 100;
  const restCu = Math.max(0, Math.round((100 - othersSum) * 100) / 100);
  const cuAuto = !pctForm.cu?.trim() && othersSum > 0;
  const totalPct = Math.round((othersSum + (cuAuto ? restCu : pctNum(pctForm.cu))) * 100) / 100;
  const compositionOfForm = (): Record<string, number> | undefined => {
    const comp: Record<string, number> = {};
    for (const [k, v] of Object.entries(pctForm)) if (pctNum(v) > 0) comp[k] = pctNum(v);
    if (cuAuto && restCu > 0) comp.cu = restCu;
    return Object.keys(comp).length ? comp : undefined;
  };
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<MaterialCode>({ code: "", name: "", shortName: "" });
  const { showAdd, viewItem, editItem, editKey, goAdd, goView, goEdit, closeAll } = useRecordScreens(items, i => i.code);
  useEffect(() => {
    if (editItem) setForm(editItem);
    else if (showAdd) setForm({ code: "", name: "", shortName: "" });
    const comp = editItem?.composition ?? {};
    setPctForm(Object.fromEntries(Object.entries(comp).map(([k, v]) => [k, String(v).replace(".", ",")])));
  }, [editKey, showAdd]);
  const { toast, show, clear } = useToast();
  const [perPage, setPerPage] = usePerPage("sprav-codes", 10);

  const [codeFilter, setCodeFilter] = useState("");
  const [elFilter, setElFilter] = useState(ALL);
  const usedEls = chemElements.map(e => e.id).filter(id => items.some(i => (i.composition?.[id] ?? 0) > 0));
  const filtered = items.filter(i => {
    const q = qOf(search);
    return has(i.code, qOf(codeFilter))
      && (has(i.name, q) || has(i.shortName, q))
      && (elFilter === ALL || (i.composition?.[elFilter] ?? 0) > 0);
  });
  const resetPage = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  const { sorted, sort, toggleSort } = useSort(filtered, {
    code: i => i.code,
    name: i => i.name,
    shortName: i => i.shortName,
  });
  const pageItems = sorted.slice((page - 1) * perPage, page * perPage);

  const openAdd = goAdd;
  const openEdit = goEdit;

  // Основной металл в сплаве — один из элементов состава со значением > 0 (обязателен); единственный элемент
  // выбирается сам, элемент, убранный из состава, сбрасывается
  const comp = compositionOfForm() ?? {};
  const mainOptions = compElements.map(e => e.id).filter(id => (comp[id] ?? 0) > 0);
  const mainValue = mainOptions.includes(form.mainElement ?? "") ? form.mainElement! : mainOptions.length === 1 ? mainOptions[0] : "";

  // Удаление: код не указан в позициях, документах, шихтовых картах, марках сплавов и правилах предельного оборота
  const { alloyGrades } = useApp();
  const { used } = useDataUse();
  const { confirmState, confirm, cancel, doConfirm } = useConfirm();
  const codeUsed = (c: MaterialCode) =>
    used(c.code, ["metal", "code", "materialCode"]) || used(c.shortName, ["metal"])
    || alloyGrades.some(g => g.materialCodes?.includes(c.code)) || spravochniki[OBOROT_DICT].items.some(i => i.code === c.code);
  const remove = (c: MaterialCode) => confirm(`Удалить код материала «${c.code} — ${c.name}»?`, () => {
    setItems(prev => prev.filter(i => i.code !== c.code));
    show("Запись удалена");
  });

  const save = () => {
    if (!form.code.trim() || !form.name.trim() || !form.shortName.trim()) { show("Заполните поля «Код», «Наименование» и «Краткое наименование»"); return; }
    // Хим. состав необязателен (пустой или нулевой — расчёт по пробе для кода не выполняется);
    // основной металл обязателен, только если в составе есть элементы > 0
    if (totalPct > 100.005) { show("Сумма содержания элементов больше 100 %"); return; }
    if (mainOptions.length > 0 && !mainValue) { show("Укажите основной металл в сплаве"); return; }
    const rec: MaterialCode = { ...form, composition: comp, mainElement: mainValue || undefined };
    if (editItem) {
      setItems(prev => prev.map(i => i.code === editItem.code ? rec : i));
    } else {
      setItems(prev => [...prev, rec]);
    }
    closeAll();
    show("Запись сохранена");
  };

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-blue-600 hover:text-blue-700 text-sm font-medium mb-4">
        <ArrowLeft className="w-4 h-4" />
        Назад к справочникам
      </button>

      <div className="text-xs text-gray-500 mb-4">Справочники / Коды материалов</div>

      <PageHeader
        title="Коды материалов"
        subtitle={`${items.length} значений`}
        actions={<Btn onClick={openAdd}><Plus className="w-4 h-4" />Добавить запись</Btn>}
      />

      <FilterBar active={!!search || !!codeFilter || elFilter !== ALL} onReset={() => { setSearch(""); setCodeFilter(""); setElFilter(ALL); setPage(1); }}>
        <FilterSearch label="Код" value={codeFilter} onChange={resetPage(setCodeFilter)} placeholder="0000" w="w-40" />
        <FilterSearch label="Наименование" value={search} onChange={resetPage(setSearch)} scope="Наим. · Краткое" />
        <FilterSelect label="Содержит элемент" value={elFilter} options={usedEls} onChange={resetPage(setElFilter)} optionLabel={shortOf} w="w-44" />
      </FilterBar>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50 border-b border-gray-200">
            <SortTh sortKey="code" sort={sort} onSort={toggleSort}>Код</SortTh>
            <SortTh sortKey="name" sort={sort} onSort={toggleSort}>Наименование</SortTh>
            <SortTh sortKey="shortName" sort={sort} onSort={toggleSort}>Краткое наименование</SortTh>
            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">Содержание в сплаве</th>
            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">Основной металл</th>
            <th className="w-28"></th>
          </tr></thead>
          <tbody className="divide-y divide-gray-100">
            {pageItems.map((item, i) => (
              <tr key={i} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 font-mono text-blue-600 font-medium">{item.code}</td>
                <td className="px-4 py-3 text-gray-900">{item.name}</td>
                <td className="px-4 py-3 text-gray-500">{item.shortName}</td>
                <td className="px-4 py-3 text-gray-700 tabular-nums">{compositionText(item.composition, shortOf) || <span className="text-gray-400">—</span>}</td>
                <td className="px-4 py-3 text-gray-700">{item.mainElement ? shortOf(item.mainElement) : <span className="text-gray-400">—</span>}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <EyeIcon onClick={() => goView(item)} />
                    <EditIcon onClick={() => openEdit(item)} />
                    <DeleteIcon
                      onClick={() => remove(item)}
                      disabled={codeUsed(item)}
                      title={codeUsed(item) ? "Код указан в позициях, документах, шихтовых картах, марках сплавов или предельном обороте — удаление недоступно" : "Удалить"}
                    />
                  </div>
                </td>
              </tr>
            ))}
            {pageItems.length === 0 && (
              <tr><td colSpan={6}className="px-4 py-8 text-center text-sm text-gray-400">Записи не найдены</td></tr>
            )}
            <FillerRows count={fillerCount(sorted.length, page, perPage)} cols={6} />
          </tbody>
        </table>
        <Pagination page={page} total={sorted.length} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />
      </div>

      {(showAdd || editItem) && (
        <Modal
          wide
          title={editItem ? "Редактировать запись" : "Добавить запись"}
          onClose={() => { closeAll(); }}
          footer={
            <>
              <Btn variant="secondary" onClick={() => { closeAll(); }}>Отмена</Btn>
              <Btn onClick={save}>Сохранить</Btn>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Код" required><Input value={form.code} onChange={v => setForm(f => ({ ...f, code: v }))} disabled={!!editItem} placeholder="0000" /></Field>
            <Field label="Наименование" required><Input value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} /></Field>
            <Field label="Краткое наименование" required><Input value={form.shortName} onChange={v => setForm(f => ({ ...f, shortName: v }))} /></Field>
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
              <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Содержание элементов в сплаве, %</h4>
              <p className="text-xs text-gray-500 mb-3">Напр. ЗлСрМ 750-125 → Au 75, Ag 12,5, остальное Cu. Если Cu не заполнена — подставляется остаток до 100 %. По этим значениям рассчитывается хим. состав позиций ДМ.</p>
              <div className="grid grid-cols-6 gap-3">
                {compElements.map(e => (
                  <Field key={e.id} label={`${e.shortName}, %`}>
                    <Input
                      value={pctForm[e.id] ?? ""}
                      onChange={v => setPctForm(p => ({ ...p, [e.id]: v.replace(/[^\d.,]/g, "") }))}
                      placeholder={e.id === "cu" && cuAuto ? `ост. ${String(restCu).replace(".", ",")}` : "-"}
                    />
                  </Field>
                ))}
              </div>
              <div className={`text-xs mt-2 ${totalPct > 100.005 ? "text-red-600" : "text-gray-500"}`}>
                Итого: {String(totalPct).replace(".", ",")} %{cuAuto && restCu > 0 ? ` (в т. ч. Cu — остаток ${String(restCu).replace(".", ",")} %)` : ""}
              </div>
            </div>
            {/* Основной металл: к нему относится проба позиции ДМ (содержание = Проба / 10 %, остаток — Cu) */}
            <Field label="Основной металл в сплаве" required={mainOptions.length > 0}>
              <Select
                value={mainValue}
                options={["", ...mainOptions]}
                optionLabel={v => (v ? `${chemElements.find(e => e.id === v)?.name ?? v} (${shortOf(v)})` : mainOptions.length ? "Выберите элемент" : "Хим. состав не задан")}
                onChange={v => setForm(f => ({ ...f, mainElement: v || undefined }))}
                disabled={mainOptions.length === 0}
              />
            </Field>
          </div>
        </Modal>
      )}
      {viewItem && (
        <Modal
          wide
          title={`Код материала: ${viewItem.code} — ${viewItem.name}`}
          onClose={closeAll}
          footer={<>
            <Btn variant="secondary" onClick={() => goEdit(viewItem)}>Редактировать</Btn>
            <Btn variant="secondary" onClick={closeAll}>Закрыть</Btn>
          </>}
        >
          <div className="space-y-4">
            <Field label="Код"><Input value={viewItem.code} disabled /></Field>
            <Field label="Наименование"><Input value={viewItem.name} disabled /></Field>
            <Field label="Краткое наименование"><Input value={viewItem.shortName} disabled /></Field>
            <Field label="Содержание элементов в сплаве, %"><Input value={compositionText(viewItem.composition, shortOf) || "Хим. состав не задан"} disabled /></Field>
            <Field label="Основной металл в сплаве"><Input value={viewItem.mainElement ? `${chemElements.find(e => e.id === viewItem.mainElement)?.name ?? viewItem.mainElement} (${shortOf(viewItem.mainElement)})` : "—"} disabled /></Field>
          </div>
        </Modal>
      )}
      {confirmState && <ConfirmDialog message={confirmState.message} onConfirm={doConfirm} onCancel={cancel} />}
      {toast && <Toast message={toast} onDone={clear} />}
    </div>
  );
}

// ── Классы материалов ────────────────────────────────────────────────────────

function MaterialClassesPage({ onBack }: { onBack: () => void }) {
  const [items, setItemsState] = useState(() => [...initialMaterialClasses]);
  // Класс, указанный в позициях склада ДМ / ГП или в строках шихтовых карт, не удаляется (связь по наименованию)
  const { dmItems, gpItems, shihtovyeKarty, setDmItems, setGpItems, setShihtovyeKarty } = useApp();
  const klassUsed = (name: string) => dmItems.some(i => i.klass === name) || gpItems.some(i => i.klass === name)
    || shihtovyeKarty.some(k => k.materials.some(m => m.klass === name));
  // Классы — общий источник для полей «Класс» (KlassSelect) и кодов класса в формах, поэтому изменения пишем в него.
  const setItems = (upd: (prev: MaterialClass[]) => MaterialClass[]) => setItemsState(prev => {
    const next = upd(prev);
    initialMaterialClasses.splice(0, initialMaterialClasses.length, ...next);
    return next;
  });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<MaterialClass>({ code: "", name: "" });
  const { showAdd, viewItem, editItem, editKey, goAdd, goView, goEdit, closeAll } = useRecordScreens(items, i => i.code);
  const setViewItem = (i: MaterialClass | null) => (i ? goView(i) : closeAll());
  useEffect(() => {
    if (editItem) setForm(editItem);
    else if (showAdd) setForm({ code: "", name: "" });
  }, [editKey, showAdd]);
  const { toast, show, clear } = useToast();
  const { confirmState, confirm, cancel, doConfirm } = useConfirm();
  const [perPage, setPerPage] = usePerPage("sprav-classes", 10);

  const filtered = items.filter(i => {
    const q = qOf(search);
    return has(i.code, q) || has(i.name, q);
  });

  const { sorted, sort, toggleSort } = useSort(filtered, {
    code: i => i.code,
    name: i => i.name,
  });
  const pageItems = sorted.slice((page - 1) * perPage, page * perPage);

  const openAdd = goAdd;
  const openEdit = goEdit;

  const save = () => {
    if (editItem) {
      setItems(prev => prev.map(i => i.code === editItem.code ? form : i));
      // Класс хранится в позициях склада и строках шихтовых карт наименованием — при переименовании обновляется
      if (form.name !== editItem.name) {
        const ren = <T extends { klass: string }>(x: T): T => (x.klass === editItem.name ? { ...x, klass: form.name } : x);
        setDmItems(prev => prev.map(ren));
        setGpItems(prev => prev.map(ren));
        setShihtovyeKarty(prev => prev.map(k => ({ ...k, materials: k.materials.map(ren) })));
      }
    } else {
      setItems(prev => [...prev, form]);
    }
    closeAll();
    show("Запись сохранена");
  };

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-blue-600 hover:text-blue-700 text-sm font-medium mb-4">
        <ArrowLeft className="w-4 h-4" />
        Назад к справочникам
      </button>

      <div className="text-xs text-gray-500 mb-4">Справочники / Классы материалов</div>

      <PageHeader
        title="Классы материалов"
        subtitle={`${items.length} значений`}
        actions={<Btn onClick={openAdd}><Plus className="w-4 h-4" />Добавить запись</Btn>}
      />

      <FilterBar active={!!search} onReset={() => { setSearch(""); setPage(1); }}>
        <FilterSearch label="Код / Наименование" value={search} onChange={v => { setSearch(v); setPage(1); }} scope="Код · Наименование" />
      </FilterBar>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50 border-b border-gray-200">
            <SortTh sortKey="code" sort={sort} onSort={toggleSort}>Код</SortTh>
            <SortTh sortKey="name" sort={sort} onSort={toggleSort}>Наименование</SortTh>
            <th className="w-24"></th>
          </tr></thead>
          <tbody className="divide-y divide-gray-100">
            {pageItems.map((item, i) => (
              <tr key={i} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 font-mono text-blue-600 font-medium">{item.code}</td>
                <td className="px-4 py-3 text-gray-900">{item.name}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <EyeIcon onClick={() => setViewItem(item)} />
                    <EditIcon onClick={() => openEdit(item)} />
                    <DeleteIcon
                      onClick={() => confirm(`Удалить класс материала «${item.name}»?`, () => { setItems(prev => prev.filter(x => x.code !== item.code)); show("Класс материала удалён"); })}
                      disabled={klassUsed(item.name)}
                      title={klassUsed(item.name) ? "Класс указан в позициях склада или шихтовых картах — удаление недоступно" : "Удалить"}
                    />
                  </div>
                </td>
              </tr>
            ))}
            {pageItems.length === 0 && (
              <tr><td colSpan={3} className="px-4 py-8 text-center text-sm text-gray-400">Записи не найдены</td></tr>
            )}
            <FillerRows count={fillerCount(sorted.length, page, perPage)} cols={3} />
          </tbody>
        </table>
        <Pagination page={page} total={sorted.length} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />
      </div>

      {(showAdd || editItem) && (
        <Modal
          title={editItem ? "Редактировать запись" : "Добавить запись"}
          onClose={() => { closeAll(); }}
          footer={
            <>
              <Btn variant="secondary" onClick={() => { closeAll(); }}>Отмена</Btn>
              <Btn onClick={save}>Сохранить</Btn>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Код" required><Input value={form.code} onChange={v => setForm(f => ({ ...f, code: v }))} disabled={!!editItem} /></Field>
            <Field label="Наименование" required><Input value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} /></Field>
          </div>
        </Modal>
      )}

      {viewItem && (
        <Modal title={`Класс материала: ${viewItem.name}`} onClose={() => setViewItem(null)} footer={<Btn variant="secondary" onClick={() => setViewItem(null)}>Закрыть</Btn>}>
          <div className="space-y-4">
            <Field label="Код"><Input value={viewItem.code} disabled /></Field>
            <Field label="Наименование"><Input value={viewItem.name} disabled /></Field>
          </div>
        </Modal>
      )}
      {confirmState && <ConfirmDialog message={confirmState.message} onConfirm={doConfirm} onCancel={cancel} />}
      {toast && <Toast message={toast} onDone={clear} />}
    </div>
  );
}

// ── Места хранения (Сейф/Полка, принадлежат складу из справочника «Склады») ──

const LOC_STATUS = { on: "Доступно", off: "Заблокировано" };

function placeOf(loc: StorageLocation): string {
  return loc.polkaNum ? `Сейф №${loc.seyfNum}, Полка ${loc.polkaNum}` : `Сейф №${loc.seyfNum}`;
}

function StorageLocationsPage({ onBack }: { onBack: () => void }) {
  const { storageLocations: items, setStorageLocations: setItems } = useApp();
  const createdStamp = useCreatedStamp();
  // Склады — из справочника «Склады» (активные записи); читаем при каждом рендере, чтобы видеть его изменения
  const SKLAD_OPTIONS = spravValues("Склады");
  const [search, setSearch] = useState("");
  const [skladFilter, setSkladFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [page, setPage] = useState(1);
  const [editAvailable, setEditAvailable] = useState(true);
  const [form, setForm] = useState({ sklad: SKLAD_OPTIONS[0] ?? "", seyfNum: "", polkaNum: "", available: true });
  const { showAdd, viewItem, editItem, editKey, goAdd, goView, goEdit, closeAll } = useRecordScreens(items, l => l.id);
  const setViewItem = (l: StorageLocation | null) => (l ? goView(l) : closeAll());
  const setEditItem = (l: StorageLocation | null) => (l ? goEdit(l) : closeAll());
  const setShowAdd = (open: boolean) => (open ? goAdd() : closeAll());
  useEffect(() => {
    if (editItem) setEditAvailable(editItem.available);
    else if (showAdd) setForm({ sklad: SKLAD_OPTIONS[0] ?? "", seyfNum: "", polkaNum: "", available: true });
  }, [editKey, showAdd]);
  const { toast, show, clear } = useToast();
  const { confirmState, confirm, cancel, doConfirm } = useConfirm();
  const [perPage, setPerPage] = usePerPage("sprav-locations", 10);
  // Удаление: на месте хранения нет позиций ДМ / ГП (сейф и полка — из поля «Место хранения» позиции)
  const { dmItems, gpItems } = useApp();
  const locUsed = (loc: StorageLocation) => [...dmItems, ...gpItems].some(i => {
    const m = /Сейф\s*№?\s*([^,\s]+)(?:,\s*Полка\s*([^,\s]+))?/.exec(i.location ?? "");
    return i.sklad === loc.sklad && m?.[1] === loc.seyfNum && (m?.[2] ?? "") === (loc.polkaNum ?? "");
  });

  const usedSklady = Array.from(new Set([...SKLAD_OPTIONS, ...items.map(l => l.sklad)])).filter(s => items.some(l => l.sklad === s));
  const filtered = items.filter(loc => {
    const q = qOf(search);
    return (skladFilter === ALL || loc.sklad === skladFilter)
      && (statusFilter === ALL || (statusFilter === LOC_STATUS.on) === loc.available)
      && (has(placeOf(loc), q) || has(loc.seyfNum, q) || has(loc.polkaNum, q));
  });
  const resetPage = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };

  const { sorted, sort, toggleSort } = useSort(filtered, {
    sklad: loc => loc.sklad,
    place: loc => placeOf(loc),
    available: loc => (loc.available ? 1 : 0),
    created: loc => createdSortKey(loc),
  });
  const pageItems = sorted.slice((page - 1) * perPage, page * perPage);

  const openAdd = goAdd;
  const openEdit = goEdit;

  const saveEdit = () => {
    if (!editItem) return;
    setItems(prev => prev.map(l => l.id === editItem.id ? { ...l, available: editAvailable } : l));
    setEditItem(null);
    show("Место хранения обновлено");
  };

  const addLocation = () => {
    const seyfNum = form.seyfNum.trim();
    if (!seyfNum) { show("Укажите номер сейфа"); return; }
    const polkaNum = form.polkaNum.trim();
    if (!polkaNum) { show("Укажите номер полки — полка является конечным местом хранения"); return; }

    if (items.some(l => l.sklad === form.sklad && l.seyfNum === seyfNum && l.polkaNum === polkaNum)) {
      show("Такое место хранения уже существует");
      return;
    }

    const loc: StorageLocation = { id: `sl-${Date.now()}`, sklad: form.sklad, seyfNum, polkaNum, available: form.available, ...createdStamp() };
    setItems(prev => [...prev, loc]);
    setShowAdd(false);
    show("Место хранения добавлено");
  };

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-blue-600 hover:text-blue-700 text-sm font-medium mb-4">
        <ArrowLeft className="w-4 h-4" />
        Назад к справочникам
      </button>

      <div className="text-xs text-gray-500 mb-4">Справочники / Места хранения</div>

      <PageHeader
        title="Места хранения"
        subtitle={`${items.length} значений`}
        actions={<Btn onClick={openAdd}><Plus className="w-4 h-4" />Добавить</Btn>}
      />

      <FilterBar active={!!search || skladFilter !== ALL || statusFilter !== ALL} onReset={() => { setSearch(""); setSkladFilter(ALL); setStatusFilter(ALL); setPage(1); }}>
        <FilterSelect label="Склад" value={skladFilter} options={usedSklady} onChange={resetPage(setSkladFilter)} />
        <FilterSearch label="Место хранения" value={search} onChange={resetPage(setSearch)} placeholder="Номер сейфа или полки..." scope="Сейф · Полка" />
        <FilterSelect label="Статус" value={statusFilter} options={[LOC_STATUS.on, LOC_STATUS.off]} onChange={resetPage(setStatusFilter)} />
      </FilterBar>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50 border-b border-gray-200">
            <SortTh sortKey="sklad" sort={sort} onSort={toggleSort}>Склад</SortTh>
            <SortTh sortKey="place" sort={sort} onSort={toggleSort}>Место хранения</SortTh>
            <SortTh sortKey="available" sort={sort} onSort={toggleSort}>Статус</SortTh>
            <SortTh sortKey="created" sort={sort} onSort={toggleSort}>{CREATED_LABEL}</SortTh>
            <th className="w-20"></th>
          </tr></thead>
          <tbody className="divide-y divide-gray-100">
            {pageItems.map(loc => (
              <tr key={loc.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 text-gray-900">{loc.sklad}</td>
                <td className="px-4 py-3 text-gray-700">{placeOf(loc)}</td>
                <td className="px-4 py-3"><Badge label={loc.available ? LOC_STATUS.on : LOC_STATUS.off} group="mesta-hraneniya" /></td>
                <CreatedCell row={loc} />
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <EyeIcon onClick={() => setViewItem(loc)} />
                    <EditIcon onClick={() => openEdit(loc)} />
                    <DeleteIcon onClick={() => confirm(`Удалить место хранения «${loc.sklad} / ${placeOf(loc)}»?`, () => { setItems(prev => prev.filter(l => l.id !== loc.id)); show("Место хранения удалено"); })}
                      disabled={locUsed(loc)}
                      title={locUsed(loc) ? "На месте хранения лежат позиции — удаление недоступно" : "Удалить"}
                    />
                  </div>
                </td>
              </tr>
            ))}
            {pageItems.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-400">Записи не найдены</td></tr>
            )}
            <FillerRows count={fillerCount(sorted.length, page, perPage)} cols={5} />
          </tbody>
        </table>
        <Pagination page={page} total={sorted.length} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />
      </div>

      {showAdd && (
        <Modal
          title="Добавить место хранения"
          onClose={() => setShowAdd(false)}
          footer={
            <>
              <Btn variant="secondary" onClick={() => setShowAdd(false)}>Отмена</Btn>
              <Btn onClick={addLocation}>Добавить</Btn>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Склад" required><Select value={form.sklad} options={SKLAD_OPTIONS} onChange={v => setForm(f => ({ ...f, sklad: v }))} /></Field>
            {SKLAD_OPTIONS.length === 0 && <div className="-mt-2 text-xs text-red-600">В справочнике «Склады» нет активных записей</div>}
            <Field label="Номер сейфа" required><Input value={form.seyfNum} onChange={v => setForm(f => ({ ...f, seyfNum: v }))} placeholder="2" /></Field>
            <Field label="Номер полки" required><Input value={form.polkaNum} onChange={v => setForm(f => ({ ...f, polkaNum: v }))} placeholder="5" /></Field>
            <Toggle checked={form.available} onChange={v => setForm(f => ({ ...f, available: v }))} label="Доступно для использования" />
          </div>
        </Modal>
      )}

      {viewItem && (
        <Modal title={`Место хранения: ${placeOf(viewItem)}`} onClose={() => setViewItem(null)} footer={<Btn variant="secondary" onClick={() => setViewItem(null)}>Закрыть</Btn>}>
          <div className="space-y-4">
            <Field label="Склад"><Input value={viewItem.sklad} disabled /></Field>
            <Field label="Место хранения"><Input value={placeOf(viewItem)} disabled /></Field>
            <Toggle checked={viewItem.available} onChange={() => {}} label="Доступно для использования" disabled />
          </div>
        </Modal>
      )}

      {editItem && (
        <Modal
          title={`Место хранения: ${placeOf(editItem)}`}
          onClose={() => setEditItem(null)}
          footer={
            <>
              <Btn variant="secondary" onClick={() => setEditItem(null)}>Отмена</Btn>
              <Btn onClick={saveEdit}>Сохранить</Btn>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Склад"><Input value={editItem.sklad} disabled /></Field>
            <Field label="Место хранения"><Input value={placeOf(editItem)} disabled /></Field>
            <Toggle checked={editAvailable} onChange={setEditAvailable} label="Доступно для использования" />
          </div>
        </Modal>
      )}
      {confirmState && <ConfirmDialog message={confirmState.message} onConfirm={doConfirm} onCancel={cancel} />}
      {toast && <Toast message={toast} onDone={clear} />}
    </div>
  );
}

// ── Химический состав (элементы блока «Химический состав» в формах) ──────────

const emptyChem = (): ChemElement => ({ id: "", name: "", shortName: "", showDm: true, showShk: true });

function ChemElementsPage({ onBack }: { onBack: () => void }) {
  const { chemElements: items, setChemElements: setItems, materialCodes, alloyGrades, dmItems, gpItems } = useApp();
  // Элемент, входящий в состав кодов материалов, марок сплавов, типов доп. материалов шихты или позиций склада, не удаляется
  const elUsed = (id: string) =>
    materialCodes.some(c => (c.composition?.[id] ?? 0) > 0)
    || alloyGrades.some(g => g.rest === id || g.ranges.some(r => r.element === id) || id in g.impurities)
    || spravochniki[DOP_DICT].items.some(i => !!i.chemPct?.[id])
    || [...dmItems, ...gpItems].some(i => !!i.chem?.[id]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<ChemElement>(emptyChem());
  const { showAdd, viewItem, editItem, editKey, goAdd, goView, goEdit, closeAll } = useRecordScreens(items, i => i.id);
  const setViewItem = (i: ChemElement | null) => (i ? goView(i) : closeAll());
  useEffect(() => {
    if (editItem) setForm(editItem);
    else if (showAdd) setForm(emptyChem());
  }, [editKey, showAdd]);
  const { toast, show, clear } = useToast();
  const { confirmState, confirm, cancel, doConfirm } = useConfirm();
  const [perPage, setPerPage] = usePerPage("sprav-chem", 10);

  // № — порядковый номер в справочнике (в этом порядке поля выводятся в формах)
  const numOf = (e: ChemElement) => items.indexOf(e) + 1;

  const [dmFilter, setDmFilter] = useState(YES_NO_ALL);
  const [shkFilter, setShkFilter] = useState(YES_NO_ALL);
  const filtered = items.filter(i => {
    const q = qOf(search);
    return (has(i.name, q) || has(i.shortName, q)) && matchYesNo(dmFilter, i.showDm) && matchYesNo(shkFilter, i.showShk);
  });
  const resetPage = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };

  const { sorted, sort, toggleSort } = useSort(filtered, {
    n: i => numOf(i),
    name: i => i.name,
    shortName: i => i.shortName,
    showDm: i => (i.showDm ? 1 : 0),
    showShk: i => (i.showShk ? 1 : 0),
  });
  const pageItems = sorted.slice((page - 1) * perPage, page * perPage);

  type Flag = "showDm" | "showShk";
  const setFlag = (id: string, flag: Flag, v: boolean) => setItems(prev => prev.map(i => i.id === id ? { ...i, [flag]: v } : i));

  const canSave = !!form.name.trim() && !!form.shortName.trim();
  const save = () => {
    const name = form.name.trim();
    const shortName = form.shortName.trim();
    if (items.some(i => i.id !== editItem?.id && i.shortName.toLowerCase() === shortName.toLowerCase())) {
      show("Элемент с таким кратким наименованием уже существует");
      return;
    }
    if (editItem) {
      setItems(prev => prev.map(i => i.id === editItem.id ? { ...form, name, shortName } : i));
    } else {
      setItems(prev => [...prev, { ...form, id: `chem-${Date.now()}`, name, shortName }]);
    }
    closeAll();
    show("Запись сохранена");
  };

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-blue-600 hover:text-blue-700 text-sm font-medium mb-4">
        <ArrowLeft className="w-4 h-4" />
        Назад к справочникам
      </button>

      <div className="text-xs text-gray-500 mb-4">Справочники / Химический состав</div>

      <PageHeader
        title="Химический состав"
        subtitle={`${items.length} значений · в ДМ: ${items.filter(i => i.showDm).length} · в ШК: ${items.filter(i => i.showShk).length}`}
        actions={<Btn onClick={goAdd}><Plus className="w-4 h-4" />Добавить запись</Btn>}
      />

      <FilterBar active={!!search || dmFilter !== YES_NO_ALL || shkFilter !== YES_NO_ALL} onReset={() => { setSearch(""); setDmFilter(YES_NO_ALL); setShkFilter(YES_NO_ALL); setPage(1); }}>
        <FilterSearch label="Наименование" value={search} onChange={resetPage(setSearch)} placeholder="Золото, Au..." scope="Наим. · Краткое" />
        <FilterSelect label="Отображать в ДМ" value={dmFilter} options={["Да", "Нет"]} onChange={resetPage(setDmFilter)} w="w-40" />
        <FilterSelect label="Отображать в ШК" value={shkFilter} options={["Да", "Нет"]} onChange={resetPage(setShkFilter)} w="w-40" />
      </FilterBar>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50 border-b border-gray-200">
            <SortTh sortKey="n" sort={sort} onSort={toggleSort}>№</SortTh>
            <SortTh sortKey="name" sort={sort} onSort={toggleSort}>Наименование</SortTh>
            <SortTh sortKey="shortName" sort={sort} onSort={toggleSort}>Краткое наименование</SortTh>
            <SortTh sortKey="showDm" sort={sort} onSort={toggleSort}>Отображать в ДМ</SortTh>
            <SortTh sortKey="showShk" sort={sort} onSort={toggleSort}>Отображать в ШК</SortTh>
            <th className="w-24"></th>
          </tr></thead>
          <tbody className="divide-y divide-gray-100">
            {pageItems.map(item => (
              <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 text-gray-500">{numOf(item)}</td>
                <td className="px-4 py-3 text-gray-900">{item.name}</td>
                <td className="px-4 py-3 font-mono text-blue-600 font-medium">{item.shortName}</td>
                <td className="px-4 py-3">
                  <input type="checkbox" checked={item.showDm} onChange={e => setFlag(item.id, "showDm", e.target.checked)} className="w-4 h-4 accent-blue-600 cursor-pointer" title="Отображать в формах позиций ДМ" />
                </td>
                <td className="px-4 py-3">
                  <input type="checkbox" checked={item.showShk} onChange={e => setFlag(item.id, "showShk", e.target.checked)} className="w-4 h-4 accent-blue-600 cursor-pointer" title="Отображать в шихтовых картах" />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <EyeIcon onClick={() => setViewItem(item)} />
                    <EditIcon onClick={() => goEdit(item)} />
                    <DeleteIcon
                      onClick={() => confirm(`Удалить элемент «${item.name}»?`, () => { setItems(prev => prev.filter(x => x.id !== item.id)); show("Элемент удалён"); })}
                      disabled={elUsed(item.id)}
                      title={elUsed(item.id) ? "Элемент используется в кодах материалов, марках сплавов, типах доп. материалов или позициях склада — удаление недоступно" : "Удалить"}
                    />
                  </div>
                </td>
              </tr>
            ))}
            {pageItems.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">Записи не найдены</td></tr>
            )}
            <FillerRows count={fillerCount(sorted.length, page, perPage)} cols={6} />
          </tbody>
        </table>
        <Pagination page={page} total={sorted.length} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />
      </div>

      {(showAdd || editItem) && (
        <Modal
          title={editItem ? "Редактировать запись" : "Добавить запись"}
          onClose={closeAll}
          footer={
            <>
              <Btn variant="secondary" onClick={closeAll}>Отмена</Btn>
              <Btn onClick={save} disabled={!canSave}>Сохранить</Btn>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Наименование" required><Input value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} placeholder="Золото" /></Field>
            <Field label="Краткое наименование (обозначение)" required><Input value={form.shortName} onChange={v => setForm(f => ({ ...f, shortName: v }))} placeholder="Au" /></Field>
            <ChemFlagCheckbox label="Отображать в ДМ (поле выводится в блоке «Химический состав» форм позиций ДМ)" checked={form.showDm} onChange={v => setForm(f => ({ ...f, showDm: v }))} />
            <ChemFlagCheckbox label="Отображать в ШК (колонка в таблице шихтовой карты и поле доп. материала)" checked={form.showShk} onChange={v => setForm(f => ({ ...f, showShk: v }))} />
          </div>
        </Modal>
      )}

      {viewItem && (
        <Modal title={`Химический элемент: ${viewItem.name}`} onClose={() => setViewItem(null)} footer={<Btn variant="secondary" onClick={() => setViewItem(null)}>Закрыть</Btn>}>
          <div className="space-y-4">
            <Field label="№"><Input value={String(numOf(viewItem))} disabled /></Field>
            <Field label="Наименование"><Input value={viewItem.name} disabled /></Field>
            <Field label="Краткое наименование (обозначение)"><Input value={viewItem.shortName} disabled /></Field>
            <ChemFlagCheckbox label="Отображать в ДМ" checked={viewItem.showDm} disabled />
            <ChemFlagCheckbox label="Отображать в ШК" checked={viewItem.showShk} disabled />
          </div>
        </Modal>
      )}
      {confirmState && <ConfirmDialog message={confirmState.message} onConfirm={doConfirm} onCancel={cancel} />}
      {toast && <Toast message={toast} onDone={clear} />}
    </div>
  );
}

// ── Допустимые отклонения от массы (металл, диапазон взвешивания, допуск ±) ──

type TolForm = { metal: string; minKg: string; maxKg: string; plusG: string; minusG: string };
const numIn = (s: string) => parseFloat(String(s).replace(",", "."));
const fmtNum = (v: number) => String(v).replace(".", ",");
const rangeOf = (t: MassTolerance) => `${fmtNum(t.minKg)}–${fmtNum(t.maxKg)} кг`;

function MassTolerancesPage({ onBack }: { onBack: () => void }) {
  const { massTolerances: items, setMassTolerances: setItems, chemElements } = useApp();
  const metalName = (id: string) => chemElements.find(e => e.id === id)?.name ?? id;
  const metalOptions = chemElements.map(e => e.id);
  const emptyForm = (): TolForm => ({ metal: chemElements[0]?.id ?? "", minKg: "", maxKg: "", plusG: "", minusG: "" });
  const [form, setForm] = useState<TolForm>(emptyForm);
  const [massFilter, setMassFilter] = useState("");
  const [metalFilter, setMetalFilter] = useState(ALL);
  const [page, setPage] = useState(1);
  const { showAdd, viewItem, editItem, editKey, goAdd, goView, goEdit, closeAll } = useRecordScreens(items, i => i.id);
  useEffect(() => {
    if (editItem) setForm({ metal: editItem.metal, minKg: fmtNum(editItem.minKg), maxKg: fmtNum(editItem.maxKg), plusG: fmtNum(editItem.plusG), minusG: fmtNum(editItem.minusG) });
    else if (showAdd) setForm(emptyForm());
  }, [editKey, showAdd]);
  const { toast, show, clear } = useToast();
  const { confirmState, confirm, cancel, doConfirm } = useConfirm();
  const [perPage, setPerPage] = usePerPage("sprav-tolerances", 10);

  const usedMetals = Array.from(new Set(items.map(i => i.metal)));
  // «Масса, кг» — находит диапазон, в который попадает масса (нижний предел входит, верхний — нет, кроме последнего диапазона металла)
  const mass = numIn(massFilter);
  const lastMax = (metal: string) => Math.max(...items.filter(t => t.metal === metal).map(t => t.maxKg));
  const inRange = (t: MassTolerance) => mass >= t.minKg && (mass < t.maxKg || (mass === t.maxKg && t.maxKg === lastMax(t.metal)));
  const filtered = items.filter(i =>
    (metalFilter === ALL || i.metal === metalFilter)
    && (!massFilter.trim() || (Number.isFinite(mass) && inRange(i))));
  const resetPage = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };
  const { sorted, sort, toggleSort } = useSort(filtered, {
    metal: i => metalName(i.metal),
    range: i => i.minKg,
    plus: i => i.plusG,
    minus: i => i.minusG,
  });
  // По умолчанию — по металлу и нижней границе диапазона
  const ordered = sort ? sorted : [...filtered].sort((a, b) => metalName(a.metal).localeCompare(metalName(b.metal), "ru") || a.minKg - b.minKg);
  const pageItems = ordered.slice((page - 1) * perPage, page * perPage);

  // Проверка формы: числа, нижняя граница меньше верхней, диапазоны одного металла не пересекаются
  const minKg = numIn(form.minKg), maxKg = numIn(form.maxKg), plusG = numIn(form.plusG), minusG = numIn(form.minusG);
  const numbersOk = [minKg, maxKg, plusG, minusG].every(v => Number.isFinite(v) && v >= 0);
  const rangeOk = numbersOk && minKg < maxKg;
  const overlap = rangeOk ? items.find(t => t.id !== editItem?.id && t.metal === form.metal && minKg < t.maxKg && t.minKg < maxKg) : undefined;
  const error = !numbersOk ? "" : !rangeOk ? "Нижний предел должен быть меньше верхнего" : overlap ? `Диапазон пересекается с записью ${metalName(overlap.metal)}, ${rangeOf(overlap)}` : "";
  const canSave = !!form.metal && numbersOk && rangeOk && !overlap;

  const save = () => {
    if (!canSave) return;
    const rec = { metal: form.metal, minKg, maxKg, plusG, minusG };
    if (editItem) setItems(prev => prev.map(i => (i.id === editItem.id ? { ...i, ...rec } : i)));
    else setItems(prev => [...prev, { id: `tol-${Date.now()}`, ...rec }]);
    closeAll();
    show("Запись сохранена");
  };

  const f = (k: keyof TolForm) => (v: string) => setForm(x => ({ ...x, [k]: v.replace(/[^\d.,]/g, "") }));

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-blue-600 hover:text-blue-700 text-sm font-medium mb-4">
        <ArrowLeft className="w-4 h-4" />
        Назад к справочникам
      </button>

      <div className="text-xs text-gray-500 mb-4">Справочники / Допустимые отклонения от массы</div>

      <PageHeader
        title="Допустимые отклонения от массы"
        subtitle={`${items.length} значений · допуск при взвешивании по металлу и диапазону массы`}
        actions={<Btn onClick={goAdd}><Plus className="w-4 h-4" />Добавить запись</Btn>}
      />

      <FilterBar active={!!massFilter || metalFilter !== ALL} onReset={() => { setMassFilter(""); setMetalFilter(ALL); setPage(1); }}>
        <FilterSelect label="Металл" value={metalFilter} options={usedMetals} onChange={resetPage(setMetalFilter)} optionLabel={metalName} w="w-56" />
        <FilterSearch label="Масса, кг" value={massFilter} onChange={resetPage(v => setMassFilter(v.replace(/[^\d.,]/g, "")))} placeholder="Напр. 0,5" scope="Диапазон массы" w="w-64" />
      </FilterBar>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-gray-50 border-b border-gray-200">
            <SortTh sortKey="metal" sort={sort} onSort={toggleSort}>Металл</SortTh>
            <SortTh sortKey="range" sort={sort} onSort={toggleSort}>Диапазон массы</SortTh>
            <SortTh sortKey="plus" sort={sort} onSort={toggleSort}>Допуск вверх (+), г</SortTh>
            <SortTh sortKey="minus" sort={sort} onSort={toggleSort}>Допуск вниз (−), г</SortTh>
            <th className="w-24"></th>
          </tr></thead>
          <tbody className="divide-y divide-gray-100">
            {pageItems.map(item => (
              <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 text-gray-900">{metalName(item.metal)}</td>
                <td className="px-4 py-3 font-medium text-gray-900">{rangeOf(item)}</td>
                <td className="px-4 py-3 text-green-700 font-medium">+{fmtNum(item.plusG)}</td>
                <td className="px-4 py-3 text-red-600 font-medium">−{fmtNum(item.minusG)}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <EyeIcon onClick={() => goView(item)} />
                    <EditIcon onClick={() => goEdit(item)} />
                    <DeleteIcon onClick={() => confirm(`Удалить допуск «${metalName(item.metal)}, ${rangeOf(item)}»?`, () => { setItems(prev => prev.filter(x => x.id !== item.id)); show("Запись удалена"); })} />
                  </div>
                </td>
              </tr>
            ))}
            {pageItems.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-400">Записи не найдены</td></tr>
            )}
            <FillerRows count={fillerCount(ordered.length, page, perPage)} cols={5} />
          </tbody>
        </table>
        <Pagination page={page} total={ordered.length} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />
      </div>

      {(showAdd || editItem) && (
        <Modal
          title={editItem ? "Редактировать запись" : "Добавить запись"}
          onClose={closeAll}
          footer={<>
            <Btn variant="secondary" onClick={closeAll}>Отмена</Btn>
            <Btn onClick={save} disabled={!canSave}>Сохранить</Btn>
          </>}
        >
          <div className="grid grid-cols-2 gap-4">
            <Field label="Металл" required full>
              <Select value={form.metal} options={metalOptions} onChange={v => setForm(x => ({ ...x, metal: v }))} optionLabel={metalName} />
            </Field>
            <Field label="Предел взвешивания от, кг" required><Input value={form.minKg} onChange={f("minKg")} placeholder="0" /></Field>
            <Field label="Предел взвешивания до, кг" required><Input value={form.maxKg} onChange={f("maxKg")} placeholder="0,2" /></Field>
            <Field label="Допуск вверх (+), г" required><Input value={form.plusG} onChange={f("plusG")} placeholder="0,02" /></Field>
            <Field label="Допуск вниз (−), г" required><Input value={form.minusG} onChange={f("minusG")} placeholder="0,02" /></Field>
          </div>
          {error && <div className="mt-3 text-xs text-red-600">{error}</div>}
          <p className="mt-3 text-xs text-gray-500">Нижний предел входит в диапазон, верхний — нет (кроме последнего диапазона металла).</p>
        </Modal>
      )}

      {viewItem && (
        <Modal title={`Допуск: ${metalName(viewItem.metal)}, ${rangeOf(viewItem)}`} onClose={closeAll} footer={<>
          <Btn variant="secondary" onClick={() => goEdit(viewItem)}>Редактировать</Btn>
          <Btn variant="secondary" onClick={closeAll}>Закрыть</Btn>
        </>}>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Металл" full><Input value={metalName(viewItem.metal)} disabled /></Field>
            <Field label="Предел взвешивания от, кг"><Input value={fmtNum(viewItem.minKg)} disabled /></Field>
            <Field label="Предел взвешивания до, кг"><Input value={fmtNum(viewItem.maxKg)} disabled /></Field>
            <Field label="Допуск вверх (+), г"><Input value={fmtNum(viewItem.plusG)} disabled /></Field>
            <Field label="Допуск вниз (−), г"><Input value={fmtNum(viewItem.minusG)} disabled /></Field>
          </div>
        </Modal>
      )}
      {confirmState && <ConfirmDialog message={confirmState.message} onConfirm={doConfirm} onCancel={cancel} />}
      {toast && <Toast message={toast} onDone={clear} />}
    </div>
  );
}

// ── Марки сплавов (норма состава для сверки шихтовой карты) ───────────────────

type RangeForm = { element: string; min: string; max: string };
type GradeForm = {
  name: string; materialCodes: string[]; base: AlloyBase; nd: string; rest: string;
  ranges: RangeForm[]; impurities: Record<string, string>; allowDeviation: boolean; status: string;
};
const IMPURITY_KEYS = [...ALLOY_IMPURITIES, "total"] as const;
const numStr = (v: number | undefined) => (v == null ? "" : fmtNum(v));
const optNum = (s: string) => { const v = numIn(s); return s.trim() && Number.isFinite(v) ? v : undefined; };
const emptyGrade = (): GradeForm => ({
  name: "", materialCodes: [], base: "Ag", nd: "", rest: "cu",
  ranges: [{ element: "ag", min: "", max: "" }], impurities: {}, allowDeviation: false, status: "Активно",
});
const gradeToForm = (g: AlloyGrade): GradeForm => ({
  name: g.name, materialCodes: g.materialCodes ?? [], base: g.base, nd: g.nd, rest: g.rest ?? "",
  ranges: g.ranges.map(r => ({ element: r.element, min: numStr(r.min), max: numStr(r.max) })),
  impurities: Object.fromEntries(Object.entries(g.impurities).map(([k, v]) => [k, numStr(v)])),
  allowDeviation: g.allowDeviation, status: g.status,
});

// Ошибка формы марки (пусто — можно сохранять)
function gradeFormError(f: GradeForm, others: AlloyGrade[]): string {
  if (!f.name.trim()) return "Укажите марку";
  if (others.some(g => g.name.trim().toLowerCase() === f.name.trim().toLowerCase())) return "Марка с таким наименованием уже есть";
  if (!f.nd.trim()) return "Укажите нормативный документ";
  if (f.ranges.length === 0) return "Добавьте хотя бы один диапазон элемента";
  const els = f.ranges.map(r => r.element);
  if (new Set(els).size !== els.length) return "Элемент указан в диапазонах дважды";
  for (const r of f.ranges) {
    const min = optNum(r.min), max = optNum(r.max);
    if ([r.min, r.max].some(s => s.trim() && !Number.isFinite(numIn(s)))) return "Значения диапазонов — числа";
    if (min == null && max == null) return "Для каждого элемента укажите мин или макс";
    if (min != null && max != null && min > max) return "Мин не может быть больше макс";
  }
  if (Object.values(f.impurities).some(s => s.trim() && !Number.isFinite(numIn(s)))) return "Примеси — числа";
  return "";
}

function GradeFormFields({ form, setForm, disabled = false }: { form: GradeForm; setForm?: React.Dispatch<React.SetStateAction<GradeForm>>; disabled?: boolean }) {
  const { materialCodes, chemElements } = useApp();
  const codeOpt = (v: string) => `${v} · ${materialCodes.find(c => c.code === v)?.shortName ?? ""}`;
  const short = (id: string) => chemElements.find(e => e.id === id)?.shortName ?? id.toUpperCase();
  const set = (patch: Partial<GradeForm>) => setForm?.(f => ({ ...f, ...patch }));
  const setRange = (i: number, patch: Partial<RangeForm>) => setForm?.(f => ({ ...f, ranges: f.ranges.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const dec = (v: string) => v.replace(/[^\d.,]/g, "");
  const freeEl = ALLOY_RANGE_ELEMENTS.find(e => !form.ranges.some(r => r.element === e));
  const recordStatuses = useRecordStatuses();
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Марка" required={!disabled}><Input value={form.name} onChange={v => set({ name: v })} placeholder="СрМ 92,5" disabled={disabled} /></Field>
        <Field label="Код материала">
          <MultiSelect hideAll allLabel="Выберите коды материала" values={form.materialCodes} options={materialCodes.map(c => c.code)} optionLabel={codeOpt} onChange={v => set({ materialCodes: v })} disabled={disabled} />
        </Field>
        <Field label="Основа" required={!disabled}><Select value={form.base} options={ALLOY_BASES} onChange={v => set({ base: v as AlloyBase })} disabled={disabled} /></Field>
        <Field label="Нормативный документ" required={!disabled}><Input value={form.nd} onChange={v => set({ nd: v })} placeholder="ГОСТ 6836-2002" disabled={disabled} /></Field>
        <Field label="Остальное">
          <Select value={form.rest} options={["", ...ALLOY_RANGE_ELEMENTS]} optionLabel={v => (v ? short(v) : "Нет")} onChange={v => set({ rest: v })} disabled={disabled} />
        </Field>
        <Field label="Статус" required={!disabled}><Select value={form.status} options={recordStatuses} onChange={v => set({ status: v })} disabled={disabled} /></Field>
      </div>

      <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Диапазоны элементов{!disabled && <RequiredMark />}</h4>
          {!disabled && freeEl && (
            <Btn size="sm" variant="secondary" onClick={() => setForm?.(f => ({ ...f, ranges: [...f.ranges, { element: freeEl, min: "", max: "" }] }))}><Plus className="w-4 h-4" />Добавить элемент</Btn>
          )}
        </div>
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-gray-500">
            <th className="py-1 pr-2 text-left font-medium">Элемент</th>
            <th className="py-1 px-2 text-left font-medium">Мин, %</th>
            <th className="py-1 px-2 text-left font-medium">Макс, %</th>
            {!disabled && <th className="w-8"></th>}
          </tr></thead>
          <tbody>
            {form.ranges.map((r, i) => (
              <tr key={i}>
                <td className="py-1 pr-2 w-32">
                  <Select value={r.element} options={ALLOY_RANGE_ELEMENTS.filter(e => e === r.element || !form.ranges.some(x => x.element === e))} optionLabel={short} onChange={v => setRange(i, { element: v })} disabled={disabled} />
                </td>
                <td className="py-1 px-2"><Input value={r.min} onChange={v => setRange(i, { min: dec(v) })} placeholder="Не задано" disabled={disabled} /></td>
                <td className="py-1 px-2"><Input value={r.max} onChange={v => setRange(i, { max: dec(v) })} placeholder="Не задано" disabled={disabled} /></td>
                {!disabled && <td className="py-1 text-center">
                  <button onClick={() => setForm?.(f => ({ ...f, ranges: f.ranges.filter((_, j) => j !== i) }))} className="text-gray-400 hover:text-red-500" title="Убрать"><X className="w-3.5 h-3.5" /></button>
                </td>}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-gray-500 mt-2">Одно из значений «Мин» или «Макс» может быть пустым. Состав шихты соответствует марке, если по каждому элементу факт не меньше мин и не больше макс.</p>
      </div>

      <div>
        <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Примеси, не более, % <span className="normal-case font-normal text-gray-400">(справочно, в шихте не рассчитываются)</span></h4>
        <div className="grid grid-cols-5 gap-3">
          {IMPURITY_KEYS.map(k => (
            <Field key={k} label={k === "total" ? "Всего, %" : `${short(k)}, %`}>
              <Input value={form.impurities[k] ?? ""} onChange={v => setForm?.(f => ({ ...f, impurities: { ...f.impurities, [k]: dec(v) } }))} placeholder="Не задано" disabled={disabled} />
            </Field>
          ))}
        </div>
      </div>

      <ChemFlagCheckbox label="Допускается отклонение (карту, не соответствующую марке, можно оформить с примечанием)" checked={form.allowDeviation} onChange={v => set({ allowDeviation: v })} disabled={disabled} />
    </div>
  );
}

function AlloyGradesPage({ onBack }: { onBack: () => void }) {
  const { alloyGrades: items, setAlloyGrades: setItems, chemElements } = useApp();
  const short = (id: string) => chemElements.find(e => e.id === id)?.shortName ?? id.toUpperCase();
  const createdStamp = useCreatedStamp();
  const [form, setForm] = useState<GradeForm>(emptyGrade);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [codeFilter, setCodeFilter] = useState(ALL);
  const [baseFilter, setBaseFilter] = useState(ALL);
  const { materialCodes } = useApp();
  const recordStatuses = useRecordStatuses();
  const [page, setPage] = useState(1);
  const { showAdd, viewItem, editItem, editKey, goAdd, goView, goEdit, closeAll } = useRecordScreens(items, g => g.id);
  useEffect(() => {
    if (editItem) setForm(gradeToForm(editItem));
    else if (showAdd) setForm(emptyGrade());
  }, [editKey, showAdd]);
  const { toast, show, clear } = useToast();
  const [perPage, setPerPage] = usePerPage("sprav-grades", 10);

  // Элементы диапазонов (Au, Ag, Pd, Pt, Cu) — в окне «Пределы» (колонка таблицы «Пределы» → «Просмотреть»)
  const rangeEls = ALLOY_RANGE_ELEMENTS;
  const usedCodes = Array.from(new Set(items.flatMap(g => g.materialCodes ?? [])));
  const usedBases = ALLOY_BASES.filter(b => items.some(g => g.base === b));
  const filtered = items.filter(g => {
    const q = qOf(search);
    return (statusFilter === ALL || g.status === statusFilter)
      && (codeFilter === ALL || (g.materialCodes ?? []).includes(codeFilter))
      && (baseFilter === ALL || g.base === baseFilter)
      && (has(g.name, q) || has(g.nd, q));
  });
  const resetPage = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); };
  const { sorted, sort, toggleSort } = useSort(filtered, {
    name: g => g.name,
    base: g => g.base,
    nd: g => g.nd,
    status: g => g.status,
    created: g => createdSortKey(g),
  });
  const pageItems = sorted.slice((page - 1) * perPage, page * perPage);

  const error = gradeFormError(form, items.filter(g => g.id !== editItem?.id));
  const save = () => {
    if (error) return;
    const rec = {
      name: form.name.trim(), materialCodes: form.materialCodes.length ? form.materialCodes : undefined, base: form.base, nd: form.nd.trim(), rest: form.rest || undefined,
      ranges: form.ranges.map(r => ({ element: r.element, min: optNum(r.min), max: optNum(r.max) })),
      impurities: Object.fromEntries(Object.entries(form.impurities).map(([k, v]) => [k, optNum(v)]).filter(([, v]) => v != null)),
      allowDeviation: form.allowDeviation, status: form.status as AlloyGrade["status"],
    };
    if (editItem) setItems(prev => prev.map(g => (g.id === editItem.id ? { ...g, ...rec } : g)));
    else setItems(prev => [...prev, { id: `grade-${Date.now()}`, ...rec, ...createdStamp() }]);
    closeAll();
    show("Запись сохранена");
  };
  const cell = (v: number | undefined) => (v != null ? fmtNum(v) : <span className="text-gray-300">—</span>);
  const totalCols = 10;
  // Окно «Пределы»: диапазоны элементов (мин / макс), элемент-остаток и примеси «не более» по выбранной марке
  const [limitsItem, setLimitsItem] = useState<AlloyGrade | null>(null);
  const limitRows = (g: AlloyGrade) => [
    ...rangeEls.map(e => ({ el: e, r: g.ranges.find(x => x.element === e) }))
      .filter(x => x.r || g.rest === x.el)
      .map(({ el, r }) => ({ key: el, label: `${chemElements.find(c => c.id === el)?.name ?? el} (${short(el)})`, min: r?.min, max: r?.max, note: g.rest === el ? "Остальное" : "" })),
    ...IMPURITY_KEYS.filter(k => g.impurities[k] != null)
      .map(k => ({ key: `imp-${k}`, label: k === "total" ? "Примеси, всего" : `Примесь ${short(k)}`, min: undefined, max: g.impurities[k], note: "не более" })),
  ];
  // Удаление: марка не выбрана ни в одном приказе на плавку и шихтовой карте
  const { shihtovyeKarty, shihtaPrikazy } = useApp();
  const { confirmState, confirm, cancel, doConfirm } = useConfirm();
  const gradeUsed = (g: AlloyGrade) => shihtaPrikazy.some(p => p.alloyId === g.id) || shihtovyeKarty.some(k => k.alloyId === g.id);

  return (
    <div>
      <button onClick={onBack} className="flex items-center gap-1.5 text-blue-600 hover:text-blue-700 text-sm font-medium mb-4">
        <ArrowLeft className="w-4 h-4" />
        Назад к справочникам
      </button>
      <div className="text-xs text-gray-500 mb-4">Справочники / Марки сплавов</div>
      <PageHeader
        title="Марки сплавов"
        subtitle={`${items.length} значений · норма состава для сверки шихтовых карт`}
        actions={<Btn onClick={goAdd}><Plus className="w-4 h-4" />Добавить запись</Btn>}
      />

      <FilterBar
        active={!!search || statusFilter !== ALL || codeFilter !== ALL || baseFilter !== ALL}
        onReset={() => { setSearch(""); setStatusFilter(ALL); setCodeFilter(ALL); setBaseFilter(ALL); setPage(1); }}
      >
        <FilterSearch label="Марка / Нормативный документ" value={search} onChange={resetPage(setSearch)} placeholder="СрМ 92,5, ГОСТ..." scope="Марка · НД" />
        <FilterSelect label="Код материала" value={codeFilter} options={usedCodes} onChange={resetPage(setCodeFilter)} optionLabel={c => `${c} · ${materialCodes.find(m => m.code === c)?.shortName ?? ""}`} w="w-56" />
        <FilterSelect label="Основа" value={baseFilter} options={usedBases} onChange={resetPage(setBaseFilter)} w="w-32" />
        <FilterSelect label="Статус" value={statusFilter} options={recordStatuses} onChange={resetPage(setStatusFilter)} w="w-40" />
      </FilterBar>

      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200 whitespace-nowrap">
              <SortTh sortKey="name" sort={sort} onSort={toggleSort}>Марка</SortTh>
              <th className="px-4 py-3 text-left font-medium text-gray-500 text-xs uppercase tracking-wide">Код материала</th>
              <SortTh sortKey="base" sort={sort} onSort={toggleSort}>Основа</SortTh>
              <SortTh sortKey="nd" sort={sort} onSort={toggleSort}>Нормативный документ</SortTh>
              <th className="px-4 py-3 text-left font-medium text-gray-500 text-xs uppercase tracking-wide">Пределы</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500 text-xs uppercase tracking-wide">Остальное</th>
              <th className="px-4 py-3 text-left font-medium text-gray-500 text-xs uppercase tracking-wide">Отклонение</th>
              <SortTh sortKey="status" sort={sort} onSort={toggleSort}>Статус</SortTh>
              <SortTh sortKey="created" sort={sort} onSort={toggleSort}>{CREATED_LABEL}</SortTh>
              <th className="w-20"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {pageItems.map(g => (
              <tr key={g.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">{g.name}</td>
                <td className="px-4 py-3">{g.materialCodes?.length ? (
                  <div className="flex flex-wrap gap-1">
                    {g.materialCodes.map(c => (
                      <span key={c} className="inline-flex items-center px-2 py-0.5 rounded-md text-xs border border-blue-200 bg-blue-50 text-blue-700 whitespace-nowrap">
                        <span className="font-mono">{c}</span>{materialCodes.find(m => m.code === c)?.shortName ? ` · ${materialCodes.find(m => m.code === c)?.shortName}` : ""}
                      </span>
                    ))}
                  </div>
                ) : <span className="text-gray-300">—</span>}</td>
                <td className="px-4 py-3">{g.base}</td>
                <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{g.nd}</td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => setLimitsItem(g)}
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
                  >
                    Просмотреть
                  </button>
                </td>
                <td className="px-4 py-3">{g.rest ? short(g.rest) : <span className="text-gray-300">—</span>}</td>
                <td className="px-4 py-3">{g.allowDeviation ? "Да" : "Нет"}</td>
                <td className="px-4 py-3"><Badge label={g.status} group="zapisi-spravochnikov" /></td>
                <CreatedCell row={g} />
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <EyeIcon onClick={() => goView(g)} />
                    <EditIcon onClick={() => goEdit(g)} />
                    <DeleteIcon
                      onClick={() => confirm(`Удалить марку сплава «${g.name}»?`, () => { setItems(prev => prev.filter(x => x.id !== g.id)); show("Запись удалена"); })}
                      disabled={gradeUsed(g)}
                      title={gradeUsed(g) ? "Марка указана в приказах на плавку или шихтовых картах — удаление недоступно" : "Удалить"}
                    />
                  </div>
                </td>
              </tr>
            ))}
            {pageItems.length === 0 && (
              <tr><td colSpan={totalCols} className="px-4 py-8 text-center text-sm text-gray-400">Записи не найдены</td></tr>
            )}
            <FillerRows count={fillerCount(sorted.length, page, perPage)} cols={totalCols} />
          </tbody>
        </table>
        <Pagination page={page} total={sorted.length} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />
      </div>

      {(showAdd || editItem) && (
        <Modal largeWide title={editItem ? `Редактировать марку «${editItem.name}»` : "Добавить марку сплава"} onClose={closeAll} footer={<>
          <Btn variant="secondary" onClick={closeAll}>Отмена</Btn>
          <Btn onClick={save} disabled={!!error}>Сохранить</Btn>
        </>}>
          <GradeFormFields form={form} setForm={setForm} />
          {error && <div className="mt-3 text-xs text-red-600">{error}</div>}
        </Modal>
      )}
      {viewItem && (
        <Modal largeWide title={`Марка сплава: ${viewItem.name}`} onClose={closeAll} footer={<>
          <Btn variant="secondary" onClick={() => goEdit(viewItem)}>Редактировать</Btn>
          <Btn variant="secondary" onClick={closeAll}>Закрыть</Btn>
        </>}>
          <GradeFormFields form={gradeToForm(viewItem)} disabled />
        </Modal>
      )}
      {limitsItem && (
        <Modal
          title={`Пределы марки ${limitsItem.name}`}
          onClose={() => setLimitsItem(null)}
          footer={<Btn variant="secondary" onClick={() => setLimitsItem(null)}>Закрыть</Btn>}
        >
          <div className="text-xs text-gray-500 mb-3">{limitsItem.nd} · основа {limitsItem.base}</div>
          <table className="w-full text-sm">
            <thead><tr className="bg-gray-50 border-b border-gray-200 text-xs text-gray-500">
              <th className="px-3 py-2 text-left font-medium">Элемент</th>
              <th className="px-3 py-2 text-right font-medium">Мин, %</th>
              <th className="px-3 py-2 text-right font-medium">Макс, %</th>
              <th className="px-3 py-2 text-left font-medium">Примечание</th>
            </tr></thead>
            <tbody className="divide-y divide-gray-100">
              {limitRows(limitsItem).map(row => (
                <tr key={row.key}>
                  <td className="px-3 py-2 text-gray-900">{row.label}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{cell(row.min)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{cell(row.max)}</td>
                  <td className="px-3 py-2 text-gray-500">{row.note || <span className="text-gray-300">—</span>}</td>
                </tr>
              ))}
              {limitRows(limitsItem).length === 0 && (
                <tr><td colSpan={4} className="px-3 py-6 text-center text-gray-400">Пределы не заданы</td></tr>
              )}
            </tbody>
          </table>
        </Modal>
      )}
      {confirmState && <ConfirmDialog message={confirmState.message} onConfirm={doConfirm} onCancel={cancel} />}
      {toast && <Toast message={toast} onDone={clear} />}
    </div>
  );
}

function ChemFlagCheckbox({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-center gap-2 text-sm text-gray-700 ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
      <input type="checkbox" checked={checked} onChange={e => onChange?.(e.target.checked)} disabled={disabled} className="w-4 h-4 accent-blue-600" />
      {label}
    </label>
  );
}

export function Spravochniki() {
  const { storageLocations, chemElements, materialCodes, statusDicts, massTolerances, alloyGrades, navigate } = useApp();
  // Справочник — /spravochniki/<slug>
  const { pathname } = useLocation();
  const { page, segs } = matchPage(pathname);
  const slug = page === "spravochnik-detail" ? segs[1] : undefined;
  const open = (s?: string) => (s ? navigate("spravochnik-detail", { dict: s }) : navigate("spravochniki"));
  const selected = (Object.keys(DICT_SLUG) as SpravKey[]).find(k => DICT_SLUG[k] === slug) ?? null;
  const showMaterialCodes = slug === SPRAV_SLUGS["Коды материалов"];
  const showMaterialClasses = slug === SPRAV_SLUGS["Классы материалов"];
  const showStorageLocations = slug === SPRAV_SLUGS["Места хранения"];
  const showChemElements = slug === SPRAV_SLUGS["Химический состав"];
  const setSelected = (k: SpravKey | null) => open(k ? DICT_SLUG[k] : undefined);
  const setShowMaterialCodes = (on: boolean) => open(on ? SPRAV_SLUGS["Коды материалов"] : undefined);
  const setShowMaterialClasses = (on: boolean) => open(on ? SPRAV_SLUGS["Классы материалов"] : undefined);
  const setShowStorageLocations = (on: boolean) => open(on ? SPRAV_SLUGS["Места хранения"] : undefined);
  const setShowChemElements = (on: boolean) => open(on ? SPRAV_SLUGS["Химический состав"] : undefined);
  const showMassTolerances = slug === SPRAV_SLUGS["Допустимые отклонения от массы"];

  const statusDict = statusDicts.find(d => statusSlug(d) === slug) ?? null;
  if (statusDict) {
    return <StatusDictPage key={statusDict.group} dict={statusDict} onBack={() => open()} />;
  }
  if (selected) {
    return <DictPage key={selected} name={selected} onBack={() => setSelected(null)} />;
  }
  if (showMaterialCodes) {
    return <MaterialCodesPage onBack={() => setShowMaterialCodes(false)} />;
  }
  if (showMaterialClasses) {
    return <MaterialClassesPage onBack={() => setShowMaterialClasses(false)} />;
  }
  if (showStorageLocations) {
    return <StorageLocationsPage onBack={() => setShowStorageLocations(false)} />;
  }
  if (showMassTolerances) {
    return <MassTolerancesPage onBack={() => open()} />;
  }
  if (slug === SPRAV_SLUGS["Марки сплавов"]) {
    return <AlloyGradesPage onBack={() => open()} />;
  }
  if (showChemElements) {
    return <ChemElementsPage onBack={() => setShowChemElements(false)} />;
  }

  return (
    <div>
      <PageHeader
        title="Справочники"
        subtitle="Системные словари и классификаторы"
        breadcrumb={["Справочники"]}
      />

      <div className="grid grid-cols-4 gap-4">
        {(Object.entries(spravochniki) as [SpravKey, typeof spravochniki[SpravKey]][]).map(([key, val]) => {
          const Icon = dictIcon[key];
          return (
            <button
              key={key}
              onClick={() => setSelected(key)}
              className="bg-white rounded-xl border border-gray-200 p-5 text-left hover:shadow-md transition-all hover:border-blue-300 group"
            >
              <div className="w-10 h-10 mb-3 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-blue-600 transition-colors">{key}</h3>
              <p className="text-sm text-gray-400">{val.items.length} значений</p>
            </button>
          );
        })}
        <button
          onClick={() => setShowMaterialCodes(true)}
          className="bg-white rounded-xl border border-gray-200 p-5 text-left hover:shadow-md transition-all hover:border-blue-300 group"
        >
          <div className="w-10 h-10 mb-3 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
            <Tag className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-blue-600 transition-colors">Коды материалов</h3>
          <p className="text-sm text-gray-400">{materialCodes.length} значений</p>
        </button>
        <button
          onClick={() => setShowMaterialClasses(true)}
          className="bg-white rounded-xl border border-gray-200 p-5 text-left hover:shadow-md transition-all hover:border-blue-300 group"
        >
          <div className="w-10 h-10 mb-3 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
            <Shapes className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-blue-600 transition-colors">Классы материалов</h3>
          <p className="text-sm text-gray-400">{initialMaterialClasses.length} значений</p>
        </button>
        <button
          onClick={() => setShowStorageLocations(true)}
          className="bg-white rounded-xl border border-gray-200 p-5 text-left hover:shadow-md transition-all hover:border-blue-300 group"
        >
          <div className="w-10 h-10 mb-3 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
            <MapPin className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-blue-600 transition-colors">Места хранения</h3>
          <p className="text-sm text-gray-400">{storageLocations.length} значений</p>
        </button>
        <button
          onClick={() => setShowChemElements(true)}
          className="bg-white rounded-xl border border-gray-200 p-5 text-left hover:shadow-md transition-all hover:border-blue-300 group"
        >
          <div className="w-10 h-10 mb-3 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
            <FlaskConical className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-blue-600 transition-colors">Химический состав</h3>
          <p className="text-sm text-gray-400">{chemElements.length} значений</p>
        </button>
        <button
          onClick={() => open(SPRAV_SLUGS["Допустимые отклонения от массы"])}
          className="bg-white rounded-xl border border-gray-200 p-5 text-left hover:shadow-md transition-all hover:border-blue-300 group"
        >
          <div className="w-10 h-10 mb-3 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
            <Ruler className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-blue-600 transition-colors">Допустимые отклонения от массы</h3>
          <p className="text-sm text-gray-400">{massTolerances.length} значений</p>
        </button>
        <button
          onClick={() => open(SPRAV_SLUGS["Марки сплавов"])}
          className="bg-white rounded-xl border border-gray-200 p-5 text-left hover:shadow-md transition-all hover:border-blue-300 group"
        >
          <div className="w-10 h-10 mb-3 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
            <Atom className="w-5 h-5" />
          </div>
          <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-blue-600 transition-colors">Марки сплавов</h3>
          <p className="text-sm text-gray-400">{alloyGrades.length} значений</p>
        </button>
      </div>

      <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mt-8 mb-3">Статусы</h2>
      <div className="grid grid-cols-4 gap-4">
        {statusDicts.map(d => (
          <button
            key={d.group}
            onClick={() => open(statusSlug(d))}
            className="bg-white rounded-xl border border-gray-200 p-5 text-left hover:shadow-md transition-all hover:border-blue-300 group"
          >
            <div className="w-10 h-10 mb-3 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
              <CircleDot className="w-5 h-5" />
            </div>
            <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-blue-600 transition-colors">{d.name}</h3>
            <p className="text-sm text-gray-400">{d.items.length} значений</p>
            <div className="flex flex-wrap gap-1 mt-2">
              {d.items.slice(0, 4).map(i => <Badge key={i.id} label={i.name} group={d.group} />)}
              {d.items.length > 4 && <span className="text-xs text-gray-400 self-center">+{d.items.length - 4}</span>}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
