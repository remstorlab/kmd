import React, { useState } from "react";
import { Btn, Modal, Field, Input, Select, KlassSelect, MaterialCodeSelect } from "./ui";
import { StorageLocation, ChemComposition, spravValues, isStoneKlass, oborotHint as oborotOverHint, oborotOver, opVydacha, opVozvrat } from "../data/mock";
import ChemCompositionBlock from "./ChemCompositionBlock";
import { ChemPercent, compositionOf, applyProba, gramsFrom, pctFrom, mainElementOf, num0, r2 } from "../data/chem";
import { useApp } from "../store/AppContext";

// ── Позиция ДМ: добавление / просмотр / редактирование (с химическим составом) ──
// Единая форма для всех мест, где позиция ДМ создаётся вручную: приём на склад, возврат в движении материала.

export interface PrihodPosition {
  id: string;
  nomenkl: string;
  name: string;
  klass: string;
  code: string;
  kol: string;
  unit: string;
  proba: string;
  lig: string;
  net: string;
  seyf: string;
  polka: string;
  chem: ChemComposition;
  // Доп. информация — произвольный текст, необязательно
  info?: string;
  // Оборот — целое ≥ 0, необязательно (пусто — 0); при приёмке на СДМ1 — 0
  oborot?: string;
  // Запись склада, созданная приёмом позиции (по умолчанию dm-<id> / gp-<id>; у демо-документов — запись остатков)
  stockId?: string;
}

// Оборот из поля формы: целое ≥ 0, пусто — 0
export const oborotFromForm = (v: string | undefined) => {
  const n = parseInt(String(v ?? "").trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// «-» — место хранения не задано (сейф / полка не выбраны, позиция в подотчёте)
export const NO_LOC = "-";
const isSet = (v: string) => !!v && v !== NO_LOC;

// Место хранения позиции записывается одной строкой по ячейке справочника «Места хранения»: «Сейф №1, Полка 2»
export const formatLoc = (seyf: string, polka: string) =>
  !isSet(seyf) ? NO_LOC : isSet(polka) ? `Сейф №${seyf}, Полка ${polka}` : `Сейф №${seyf}`;
// Обратный разбор строки места хранения (понимает и старый вид «Сейф 1/Полка 2»)
export const parseLoc = (loc: string) => {
  const m = /Сейф\s*№?\s*([^,/\s]+)\s*(?:[,/]\s*Полка\s*№?\s*([^,/\s]+))?/.exec(loc);
  return { seyf: m?.[1] ?? NO_LOC, polka: m?.[2] ?? NO_LOC };
};

export const locOf = (p: PrihodPosition) => formatLoc(p.seyf, p.polka);

// Места хранения склада из справочника «Места хранения»
export const seyfsOf = (locs: StorageLocation[], sklad: string) =>
  Array.from(new Set(locs.filter(l => l.sklad === sklad && l.available).map(l => l.seyfNum)));
export const polkasOf = (locs: StorageLocation[], sklad: string, seyf: string) =>
  locs.filter(l => l.sklad === sklad && l.seyfNum === seyf && l.available && l.polkaNum).map(l => l.polkaNum);

// Номенклатурный номер — 7 цифр (напр. 5015390): следующий после максимального из уже занятых.
const NOMENKL_RE = /^\d{7}$/;
const NOMENKL_START = 5015390;
export function nextNomenkl(used: string[]): string {
  const max = used.filter(n => NOMENKL_RE.test(n)).reduce((m, n) => Math.max(m, Number(n)), NOMENKL_START - 1);
  return String(max + 1);
}

// Все занятые номенклатурные номера: склады ДМ и ГП, номера частей частичной выдачи во всех документах
// и операциях (в т. ч. оформленных) + переданные (позиции ещё не сохранённых документов)
export function useUsedNomenkl() {
  const { dmItems, gpItems, skladDocs, operations } = useApp();
  // except — документ / операция, позиции которых не учитываются (редактируемые сейчас: их номера передаёт форма);
  // stock — записи склада вместо текущих (например, после отката прошлого перемещения документа)
  return (except?: string, stock?: { nomenkl: string }[]): Set<string> => new Set([
    ...(stock ?? [...dmItems, ...gpItems]).map(i => i.nomenkl),
    ...skladDocs.filter(d => d.id !== except).flatMap(d => (d.positions ?? []).map(p => p.partNomenkl)),
    ...operations.filter(o => o.id !== except).flatMap(o => [...opVydacha(o), ...opVozvrat(o)].map(p => p.partNomenkl)),
  ].filter((n): n is string => !!n));
}

export function useNextNomenkl() {
  const used = useUsedNomenkl();
  return (reserved: string[] = []) => nextNomenkl([...used(), ...reserved]);
}

let posSeq = 0;
const newPosId = () => `pp-${Date.now()}-${posSeq++}`;

// Новая позиция: сейф и полка не выбраны («-»), проба не задана
export function emptyPosition(_locs: StorageLocation[], _sklad: string, klass: string, code: string): PrihodPosition {
  return {
    id: newPosId(), nomenkl: "", name: "", klass, code, kol: "", unit: "шт", proba: "", lig: "", net: "",
    seyf: NO_LOC, polka: NO_LOC, chem: {}, info: "", oborot: "0",
  };
}

export default function DMPositionFormModal({ mode, sklad, initial, reservedNomenkl = [], onClose, onSave, onSaveMany, title: titleProp, saveLabel, lockWeights = false, header, headerActions, extraWide = false, fixedHeight = false, oborotHint, oborotByCode }: {
  mode: "add" | "edit" | "view";
  sklad: string;
  initial: PrihodPosition;
  // Номера, уже выданные позициям текущего (несохранённого) документа — не повторяются
  reservedNomenkl?: string[];
  onClose: () => void;
  onSave: (p: PrihodPosition) => void;
  // Добавление нескольких одинаковых позиций: номенклатурный номер +1 у каждой, остальные атрибуты те же.
  // Если не передан — признак «Добавить несколько одинаковых» не показывается.
  onSaveMany?: (ps: PrihodPosition[]) => void;
  // Для других сценариев на основе формы (напр. объединение позиций): свой заголовок и кнопка,
  // блок над полями, массы — только для чтения (рассчитаны заранее)
  title?: string;
  saveLabel?: string;
  lockWeights?: boolean;
  header?: React.ReactNode;
  // Кнопки в заголовке окна (напр. «Журнал»)
  headerActions?: React.ReactNode;
  // Ширина окна первого уровня (как у документов)
  extraWide?: boolean;
  fixedHeight?: boolean;
  // Подсказка под полем «Оборот» (напр. как рассчитан оборот позиции возврата с плавки)
  oborotHint?: string;
  // Расчётный оборот для кода материала (возврат с плавки: СрМ 925 — оборот + 1): при выборе этого кода значение
  // подставляется (поле остаётся редактируемым), при другом коде — 0 для ввода; подсказка oborotHint — только у этого кода
  oborotByCode?: { code: string; value: number };
}) {
  const ro = mode === "view";
  const { storageLocations: locs, materialCodes } = useApp();
  const genNomenkl = useNextNomenkl();
  // Номер присваивается автоматически при добавлении и не редактируется
  const [form, setForm] = useState(() => (mode === "add" && !initial.nomenkl ? { ...initial, nomenkl: genNomenkl(reservedNomenkl) } : initial));
  const set = (k: Exclude<keyof PrihodPosition, "chem" | "nomenkl">) => (v: string) => setForm(f => ({ ...f, [k]: v }));

  // ── Хим. состав: % содержания по справочнику «Коды материалов» с поправкой на пробу, граммы — от лигатурного веса ──
  const ligN = num0(form.lig);
  const main = mainElementOf(form.code, materialCodes);
  const [pct, setPct] = useState<ChemPercent>(() => {
    if (Object.keys(initial.chem ?? {}).length) return pctFrom(initial.chem, num0(initial.lig));
    return applyProba(compositionOf(initial.code, materialCodes), initial.proba, mainElementOf(initial.code, materialCodes));
  });
  const applyPct = (p: ChemPercent, lig = ligN) => { setPct(p); setForm(f => ({ ...f, chem: gramsFrom(p, lig) })); };
  // Код материала: справочное содержание (с поправкой на уже выбранную пробу)
  const changeCode = (code: string) => {
    setForm(f => ({ ...f, code, ...(oborotByCode ? { oborot: code === oborotByCode.code ? String(oborotByCode.value) : "0" } : {}) }));
    applyPct(applyProba(compositionOf(code, materialCodes), form.proba, mainElementOf(code, materialCodes)));
  };
  // Проба: содержание основного металла = Проба / 10 %, остаток (Cu) пересчитывается
  const changeProba = (proba: string) => {
    setForm(f => ({ ...f, proba }));
    const base = Object.keys(pct).length ? pct : compositionOf(form.code, materialCodes);
    applyPct(applyProba(base, proba, main));
  };
  // Лигатурный вес: граммы элементов пересчитываются по %
  const changeLig = (lig: string) => setForm(f => ({ ...f, lig, chem: gramsFrom(pct, num0(lig)) }));
  // Чистый вес — граммы основного металла (Лигатурный вес × Проба / 1000); при заранее рассчитанных массах — как передан
  const netN = lockWeights ? num0(form.net) : form.chem[main] ? num0(form.chem[main]) : num0(form.proba) > 0 ? r2((ligN * num0(form.proba)) / 1000) : 0;
  // Драгоценные камни: металла в чистоте нет — чистый вес 0.00, хим. состав не задаётся
  const netStr = isStoneKlass(form.klass) ? "0.00" : netN.toFixed(2);

  const seyfs = seyfsOf(locs, sklad);
  // «-» — не выбрано; значение не из справочника сохраняется в списке
  const withNone = (list: string[], v: string) => [NO_LOC, ...(isSet(v) && !list.includes(v) ? [v] : []), ...list];
  const seyfOptions = withNone(seyfs, form.seyf);
  // Полка — конечное место хранения: при выбранном сейфе выбирается обязательно (без «-»)
  const sefPolkas = isSet(form.seyf) ? polkasOf(locs, sklad, form.seyf) : [];
  const polkaOptions = isSet(form.seyf) ? [...(isSet(form.polka) && !sefPolkas.includes(form.polka) ? [form.polka] : []), ...sefPolkas] : [NO_LOC];

  // Проба — из справочника «Пробы»; значение не из справочника сохраняется в списке
  const probas = spravValues("Пробы");
  const probaOptions = ["", ...(form.proba && !probas.includes(form.proba) ? [form.proba] : []), ...probas];

  // Драгоценные камни: лигатурный вес подставляется 0.00 (можно сохранить с ним или указать массу камней),
  // блок хим. состава скрыт; количество изделий обязательно — звёздочка, сообщение об ошибке — при попытке сохранить
  const isStone = isStoneKlass(form.klass);
  const changeKlass = (klass: string) => setForm(f => (isStoneKlass(klass)
    ? { ...f, klass, lig: "0.00", net: "0.00", chem: {} }
    : { ...f, klass, chem: gramsFrom(pct, num0(f.lig)) }));
  // Позиция к сохранению: у камней хим. состав пустой
  const toSave = (p: PrihodPosition): PrihodPosition => ({ ...p, net: netStr, chem: isStone ? {} : { ...p.chem }, oborot: String(oborotFromForm(p.oborot)) });
  const noKol = isStone && !(parseInt(form.kol, 10) > 0);
  const [tried, setTried] = useState(false);
  const kolError = !ro && tried && noKol;
  // Проба обязательна для всех классов, кроме драгоценных камней
  const noProba = !isStone && !form.proba;
  const probaError = !ro && tried && noProba;

  const changeSeyf = (seyf: string) => setForm(f => ({ ...f, seyf, polka: isSet(seyf) ? polkasOf(locs, sklad, seyf)[0] ?? NO_LOC : NO_LOC }));

  const [many, setMany] = useState(false);
  const [manyCount, setManyCount] = useState("2");
  const canMany = mode === "add" && !!onSaveMany;
  const count = parseInt(manyCount, 10) || 0;
  const badCount = canMany && many && (count < 2 || count > 999);
  const canSave = !!form.name.trim() && !!form.nomenkl.trim() && !badCount && (!isSet(form.seyf) || isSet(form.polka));

  const save = () => {
    if (!canSave) return;
    if (noKol || noProba) { setTried(true); return; }
    if (canMany && many && onSaveMany) {
      const first = Number(form.nomenkl);
      onSaveMany(Array.from({ length: count }, (_, i) => ({
        ...toSave(form), id: `${form.id}-${i + 1}`, nomenkl: String(first + i),
      })));
    } else onSave(toSave(form));
  };
  const lastNomenkl = String(Number(form.nomenkl) + Math.max(count, 1) - 1);
  const title = titleProp ?? (mode === "add" ? "Добавить позицию ДМ" : mode === "edit" ? "Редактирование позиции ДМ" : "Просмотр позиции ДМ");

  return (
    <Modal
      title={title}
      onClose={onClose}
      wide={!extraWide}
      extraWide={extraWide}
      fixedHeight={fixedHeight}
      headerActions={headerActions}
      footer={ro ? <Btn variant="secondary" onClick={onClose}>Закрыть</Btn> : <>
        <Btn variant="secondary" onClick={onClose}>Отмена</Btn>
        <Btn onClick={save} disabled={!canSave}>{saveLabel ?? (mode === "add" ? (canMany && many && count >= 2 ? `Добавить (${count})` : "Добавить") : "Сохранить")}</Btn>
      </>}
    >
      {header}
      <div className="grid grid-cols-4 gap-4 mb-4">
        <Field label="Номенкл. номер"><Input value={form.nomenkl} disabled /></Field>
        <Field label="Класс" required={!ro}><KlassSelect value={form.klass} onChange={changeKlass} disabled={ro} /></Field>
        <Field label="Код материала" required={!ro}><MaterialCodeSelect value={form.code} onChange={changeCode} disabled={ro} /></Field>
        <Field label="Наименование" required={!ro} full><Input value={form.name} onChange={set("name")} placeholder="Наименование позиции" disabled={ro} /></Field>
        {/* Сколько изделий входит в одну позицию; для драгоценных камней — обязательно */}
        <Field label="Количество" required={!ro && isStone}>
          <div className={kolError ? "rounded-lg ring-1 ring-red-400" : ""}>
            <Input value={form.kol} onChange={v => set("kol")(v.replace(/[^\d]/g, ""))} placeholder="в пределах позиции" disabled={ro} />
          </div>
          {kolError && <div className="text-xs text-red-600 mt-1">Для класса «Драгоценные камни» необходимо указать количество</div>}
        </Field>
        <Field label="Проба" required={!ro && !isStone}>
          <div className={probaError ? "rounded-lg ring-1 ring-red-400" : ""}>
            <Select value={form.proba} options={probaOptions} onChange={changeProba} optionLabel={v => v || (isStone ? "Не указана" : "Выберите пробу")} disabled={ro} />
          </div>
          {probaError && <div className="text-xs text-red-600 mt-1">Укажите пробу</div>}
        </Field>
        <Field label="Вес лигатурный, г" required={!ro && !lockWeights}><Input value={form.lig} onChange={changeLig} placeholder="0.00" disabled={ro || lockWeights} /></Field>
        {/* Оборот — целое ≥ 0, необязательно (пусто — 0); при пределе по коду материала (поле «Предельный оборот» справочника «Коды материалов») — подсказка о передаче на аффинаж */}
        <Field label="Оборот">
          <div
            className={oborotOver(oborotFromForm(form.oborot), form.code) ? "rounded-lg ring-1 ring-red-400" : ""}
            title={[!oborotByCode || form.code === oborotByCode.code ? oborotHint : "", oborotOver(oborotFromForm(form.oborot), form.code) ? oborotOverHint(form.code) : ""].filter(Boolean).join("\n") || undefined}
          >
            {/* Только число; пусто — 0 (оборотов не было), ведущие нули убираются */}
            <Input value={String(oborotFromForm(form.oborot))} onChange={v => set("oborot")(v.replace(/[^\d]/g, "").replace(/^0+(?=\d)/, "") || "0")} placeholder="0" disabled={ro} />
          </div>
        </Field>
        {/* Чистый вес не вводится — рассчитывается (граммы основного металла в блоке «Химический состав») */}
        <Field label="Склад"><Input value={sklad} disabled /></Field>
        {/* Необязательные: «-» — место хранения не задано */}
        <Field label="Сейф"><Select value={form.seyf || NO_LOC} options={seyfOptions} onChange={changeSeyf} disabled={ro} /></Field>
        <Field label="Полка" required={!ro && isSet(form.seyf)}><Select value={form.polka || NO_LOC} options={polkaOptions} onChange={set("polka")} disabled={ro || !isSet(form.seyf)} /></Field>
        <Field label="Доп. информация" full><Input value={form.info ?? ""} onChange={set("info")} placeholder="Дополнительная информация о позиции" disabled={ro} /></Field>
      </div>
      {!isStone && <ChemCompositionBlock
        value={form.chem}
        onChange={(chem, p) => { setForm(f => ({ ...f, chem })); setPct(p); }}
        disabled={ro}
        lig={ligN}
        pct={pct}
        main={main}
        proba={form.proba}
        net={netN}
      />}
      {canMany && (
        <div className="mt-4 bg-gray-50 border border-gray-200 rounded-lg p-3">
          <div className="flex items-center gap-4 flex-wrap">
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input type="checkbox" checked={many} onChange={e => setMany(e.target.checked)} className="w-4 h-4 accent-blue-600" />
              Добавить несколько одинаковых
            </label>
            {many && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500">Количество позиций</span>
                <div className={`w-24 ${badCount ? "rounded-lg ring-1 ring-red-400" : ""}`}>
                  <Input value={manyCount} onChange={v => setManyCount(v.replace(/[^\d]/g, ""))} placeholder="2" />
                </div>
              </div>
            )}
          </div>
          {many && (
            <div className={`text-xs mt-2 ${badCount ? "text-red-600" : "text-gray-500"}`}>
              {badCount
                ? "Укажите количество позиций от 2 до 999"
                : `Будет создано ${count} позиций с одинаковыми атрибутами, номенкл. номера ${form.nomenkl} – ${lastNomenkl}`}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
