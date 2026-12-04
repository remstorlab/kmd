import { applyProba, gramsFrom } from "./chem";
import type { PrihodPosition } from "../components/DMPositionFormModal";
// «Закрыта» — позиция выдана со склада наружу по оформленной накладной на отгрузку.
export type StatusGP = "На складе" | "Резерв" | "В подотчёте" | "Закрыта";
export type StatusDM = "На складе" | "Резерв" | "В подотчёте" | "Закрыта";
export type DocStatus = "Оформлено" | "В работе";
export type OpType = "Выдача" | "Возврат" | "Выдача-Возврат";
export type OpVid = "Отбор пробы" | "Анализ в ЛКИ" | "Плавка" | "Гальванопокрытие" | "Производство ГП" | "НИОКР";
export type UserStatus = "Активен" | "Заблокирован";
export type LogType = "Создание" | "Изменение" | "Удаление";
// Жизненный цикл шихтовой карты и приказа на плавку: «На редактировании» (Сохранить) → (Оформить приказ) все карты
// приказа — «Готово для Требования», если хотя бы одна позиция склада карт приказа на СДМ1 (приказ выбирается в
// документе «Требование»), или «Готово для плавки», если все позиции на СДМ2 (приказ выдаётся в операции «Плавка»);
// оформленное требование переводит карты в «Готово для плавки» → (выдача на плавку) «Выполнена».
// Если позицию из резерва карты выдали в другой операции — эта карта (и приказ) «На редактировании»; после правки
// и оформления статус снова определяется по складам позиций (data/shihta.ts: readyStatus, prikazStatus).
export const SH_READY_TREB = "Готово для Требования";
export const SH_READY_PLAVKA = "Готово для плавки";
export type ShihtaStatus = "На редактировании" | typeof SH_READY_TREB | typeof SH_READY_PLAVKA | "Выполнена";
// Статус приказа — по статусам его карт
export type PrikazStatus = ShihtaStatus;

export interface GPItem {
  // Кто и когда создал запись (колонка «Дата, время - Пользователь» в реестрах)
  createdAt?: string;
  createdBy?: string;
  id: string;
  name: string;
  nomenkl: string;
  qty: number;
  unit: string;
  klass: string;
  code: string;
  location: string;
  // Склад — значение справочника «Склады»
  sklad: string;
  // Заказчик и признак «Собственность заказчика» — из документа приёма (накладной / приходного ордера)
  zakazchik?: string;
  ownProperty?: boolean;
  status: StatusGP;
  // Проба, веса и химический состав изделий
  proba?: number;
  ligWeight?: number;
  netWeight?: number;
  chem?: ChemComposition;
  // Оборот (целое ≥ 0), как у позиций ДМ
  oborot?: number;
  // Исходная запись, из которой выделена эта часть при частичной выдаче / резерве (см. data/stock.ts)
  parentId?: string;
}

export type Metal = "Au" | "Ag" | "Pt" | "Pd";

// Извлекает базовый металл (Au/Ag/Pt/Pd) по значению поля «Код материала»:
// поле хранит код из справочника «Коды материалов», металл — префикс его краткого наименования.
export function baseMetal(code: string, codes: MaterialCode[] = initialMaterialCodes): Metal {
  const c = codes.find(x => x.code === code);
  // Основной металл в сплаве — из справочника «Коды материалов»
  const m = c?.mainElement;
  if (m === "au" || m === "ag" || m === "pt" || m === "pd") return m === "au" ? "Au" : m === "ag" ? "Ag" : m === "pt" ? "Pt" : "Pd";
  const prefix = (c?.shortName ?? code).slice(0, 2);
  if (prefix === "Au" || prefix === "Ag" || prefix === "Pt" || prefix === "Pd") return prefix;
  // Сплав с кратким наименованием по ГОСТ (СрМ 925): металл — первый элемент состава кода
  const main = Object.keys(c?.composition ?? {})[0];
  return main === "ag" ? "Ag" : main === "pt" ? "Pt" : main === "pd" ? "Pd" : "Au";
}

// ── Оборот позиции ДМ ──
// Оборот — сколько раз металл прошёл переплав. Ведётся для позиций СрМ 925 (код материала OBOROT_CODE, он же
// марка сплава «СрМ 92,5» шихтовых карт) и для продукции, полученной из них в операциях движения материала;
// у остальных материалов — 0. При возврате с плавки по ШК марки СрМ 92,5 новые позиции получают оборот ШК + 1,
// в прочих операциях новые позиции наследуют оборот выданного СрМ 925 (максимальный).
export const OBOROT_CODE = "0925";
// Предельный оборот: при нём и выше металл рекомендуется передать на аффинаж. Задаётся полем «Предельный оборот»
// справочника «Коды материалов» (необязательное целое; пусто — null — код в расчётах не участвует).
// Кэш пределов по коду обновляется из состояния приложения (setOborotLimits, store/AppContext).
let oborotLimits: Record<string, number> = {};
export function setOborotLimits(codes: { code: string; oborotLimit?: number | null }[]) {
  oborotLimits = Object.fromEntries(codes.filter(c => (c.oborotLimit ?? 0) > 0).map(c => [c.code, c.oborotLimit as number]));
}
export function oborotLimit(code?: string | null): number | null {
  return (code ? oborotLimits[code] : undefined) ?? null;
}
export const oborotOf = (x: { oborot?: number } | null | undefined) => x?.oborot ?? 0;
export const oborotOver = (v: number | null | undefined, code?: string | null) => {
  const lim = oborotLimit(code);
  return lim !== null && (v ?? 0) >= lim;
};
export const oborotHint = (code?: string | null) =>
  `Достигнут предельный оборот (${oborotLimit(code) ?? "—"}). Рекомендуется передать на аффинаж`;

export interface DMItem {
  // Кто и когда создал запись (колонка «Дата, время - Пользователь» в реестрах)
  createdAt?: string;
  createdBy?: string;
  id: string;
  name: string;
  nomenkl: string;
  klass: string;
  metal: string;
  qty: number;
  proba: number;
  ligWeight: number;
  netWeight: number;
  location: string;
  // Склад — значение справочника «Склады»
  sklad: string;
  // Заказчик и признак «Собственность заказчика» — из документа приёма (накладной / приходного ордера)
  zakazchik?: string;
  ownProperty?: boolean;
  status: StatusDM;
  chem?: ChemComposition;
  // Доп. информация из формы позиции ДМ
  info?: string;
  // Оборот (целое ≥ 0): число переплавов металла СрМ 925; у остальных материалов — 0 (не задан)
  oborot?: number;
  // Исходная запись, из которой выделена эта часть при частичной выдаче / резерве (см. data/stock.ts)
  parentId?: string;
}

export interface SkladDoc {
  // Кто и когда создал запись (колонка «Дата, время - Пользователь» в реестрах)
  createdAt?: string;
  createdBy?: string;
  id: string;
  date: string;
  // Значение справочника «Типы документов приёмки» / «Типы документов отгрузки»
  type: string;
  number: string;
  status: DocStatus;
  sender: string;
  receiver: string;
  // Позиции накладной на отгрузку (выдача со склада) / требования (перемещение со склада на склад)
  positions?: VydachaDocPosition[];
  // Требование: шихтовая карта, под которую перемещаются позиции (старые документы — до приказов на плавку)
  shihtaId?: string;
  // Требование: приказы на плавку — перемещаются зарезервированные позиции всех их шихтовых карт (несколько приказов)
  prikazIds?: string[];
  // Требование (документы до множественного выбора): один приказ на плавку; читать через docPrikazIds
  prikazId?: string;
  // Требование: заказчик и признак собственности — по позициям шихтовой карты
  zakazchik?: string;
  ownProperty?: boolean;
  // Доп. информация — произвольный текст, необязательно
  info?: string;
  // Позиции приходного ордера / накладной (приём на склад)
  prihodPositions?: PrihodPosition[];
  // Возврат СГП №2: записи склада, перемещённые последним сохранением (from — запись СГП №2, to — запись на получателе)
  moved?: MovedRecord[];
}

// Запись склада, перемещённая документом: при повторном сохранении перемещение отменяется и выполняется заново
export interface MovedRecord { src: "gp" | "dm"; from: string; to: string }

// Позиция выдачи: ссылка на позицию склада (id + учёт ГП/ДМ) и количество к выдаче.
export interface VydachaDocPosition {
  id: string;
  src: "gp" | "dm";
  nomenkl: string;
  name: string;
  klass: string;
  code: string;
  qty: number;
  unit: string;
  proba: number | null;
  lig: number | null;
  net: number | null;
  location: string;
  // Требование, Возврат СГП №2: новое место хранения на складе-получателе (окно «Изменение места хранения» по
  // карандашу позиции). Не задано — такое же, как текущее (location), но на складе-получателе. Применяется к позиции
  // только при перемещении; удаление позиции из документа текущее место не меняет
  toLocation?: string;
  // Склад позиции (справочник «Склады»)
  sklad?: string;
  // Химический состав (для подсказки у чистого веса)
  chem?: ChemComposition;
  // Оборот позиции склада ДМ
  oborot?: number;
  // Требование: позиция резерва шихтовых карт выбранного приказа на плавку — добавлена по приказу, не удаляется
  // и не редактируется в документе (снятие приказа убирает такие позиции)
  poShihte?: boolean;
  issue: number;
  // Частичная выдача (issue < qty): лигатурный вес выдаваемой части, г (вводится вручную);
  // остаток на складе = lig − issueLig (см. IssueLine в data/stock.ts)
  issueLig?: string;
  // Частичная выдача: номенкл. № выдаваемой части (новая запись склада); остаток сохраняет nomenkl.
  // Резервируется при подборе, передаётся в takeFromStock при оформлении
  partNomenkl?: string;
}

// Статус операции движения материала: (Сохранить) «В работе» → (Оформить) «Завершено».
// В работе все вкладки операции редактируются; завершённая операция — только для просмотра.
export type OperStage = "В работе" | "Завершено";

// Строка вкладки «Списание»: date — ISO (yyyy-mm-dd), name — технологическая операция, ves — вес, г,
// type — значение справочника «Тип списания», metal — код материала из позиций вкладки «Выдача»
export type OperLoss = { id: string; date: string; name: string; ves: string; type?: string; metal?: string };

// Тип списания: потеря увеличивает списанный вес, прирост — уменьшает
export const SPISANIE_POTERYA = "Потеря";
export const SPISANIE_PRIROST = "Прирост";
export const lossWeight = (l: OperLoss) =>
  (l.type === SPISANIE_PRIROST ? -1 : 1) * (parseFloat(String(l.ves).replace(",", ".")) || 0);

// ves — вес позиции для расчётов операции; metal (код материала), lig / net (лигатурный / чистый вес, г) — для отображения как на складе ДМ
export type OperPosition = { n: number; name: string; nomenkl: string; klass: string; proba: number; qty?: number; ves: number; ag: string; cu: string; chem?: ChemComposition; loc: string; metal?: string; lig?: number; net?: number;
  // Плавка: позиция выдана по «Выдать по ШК» (резерв шихтовых карт приказа) — не редактируется и не удаляется в таблице;
  // снимается только вместе с приказом (крестик у приказа)
  poShihte?: boolean;
  // id записи склада ДМ, из которой выдана позиция (при частичной выдаче — выделенная часть)
  srcId?: string;
  // Частичная выдача: номенкл. № выданной части (новая запись склада); nomenkl — номер исходной записи
  partNomenkl?: string;
  // Оборот позиции (СрМ 925): выдача — оборот записи склада; возврат — из выдачи сохраняется,
  // новая позиция — оборот ШК + 1 (плавка СрМ 92,5) или оборот выданного СрМ 925 (прочие операции)
  oborot?: number;
  // Доп. информация из формы позиции ДМ
  info?: string };

export interface Operation {
  // Кто и когда создал запись (колонка «Дата, время - Пользователь» в реестрах)
  createdAt?: string;
  createdBy?: string;
  id: string;
  date: string;
  type: OpType;
  vid: OpVid;
  positions: number;
  document: string;
  responsible: string;
  stage: OperStage;
  // Описание операции (вводится при создании)
  description?: string;
  // Доп. информация — произвольный текст, необязательно
  info?: string;
  statusVydacha: "Выдано" | "Не выдано";
  statusVozvrat: "Не начат" | "Частично" | "Полностью";
  statusClose: "Не закрыто" | "Закрыто: списано" | "Закрыто";
  // Позиции вкладок «Выдача» / «Возврат» (сохраняются с операцией)
  vydachaPos?: OperPosition[];
  vozvratPos?: OperPosition[];
  // Документы, прикреплённые во вкладках «Выдача» / «Возврат»
  vydachaFiles?: File[];
  vozvratFiles?: File[];
  // Вкладка «Списание»: потери и документы списания
  losses?: OperLoss[];
  spisanieFiles?: File[];
  // Реквизиты шапки (для печатной формы)
  docType?: string;
  zakazchik?: string;
  plavkaNo?: string;
  // Плавка: шихтовые карты, выданные по «Выдать по ШК» (для расчёта оборота позиций возврата)
  shihtaIds?: string[];
  vydal?: string;
  poluchil?: string;
}

// Вид строки шихты: позиция склада ДМ или доп. материал (лигатура Cu-P, медь МО, прочее — справочник «Типы доп. материалов шихты»)
export type ShihtaMatKind = "sklad" | "cup" | "medMO" | "prochee";

export interface ShihtaMaterial {
  name: string;
  nomenkl: string;
  klass: string;
  proba: number;
  // Масса в шихту, г
  ves: number;
  loc: string;
  // Количество, шт (для позиций, зарезервированных со склада ДМ)
  qty?: number;
  // Содержание в чистоте, г — на массу в шихту
  chem?: ChemComposition;
  // Вид строки (по умолчанию: с номенкл. № — позиция склада, без — прочий доп. материал)
  kind?: ShihtaMatKind;
  // Лигатура Cu-P: содержание фосфора, %
  phosphorPct?: number;
  // Склад позиции
  sklad?: string;
  // Код материала позиции склада (справочник «Коды материалов»)
  code?: string;
  // Оборот позиции склада (у доп. материалов и материалов без оборота — 0)
  oborot?: number;
}

// Позиция карты, выданная в другой операции: наименование, номенкл. № и документ выдачи
export interface IssuedElsewhere { name: string; nomenkl: string; doc: string }

export interface ShihtovayaKarta {
  id: string;
  date: string;
  name: string;
  // Номер плавки — целое число, сквозная нумерация с 1 января
  plavkaNo: string;
  status: ShihtaStatus;
  // Марка сплава — id записи справочника «Марки сплавов»
  alloyId?: string;
  // Оборот шихты — расчётный: максимум оборотов материалов шихты (data/shihta.ts, shihtaOborot); хранится числом-строкой
  oborot?: string;
  // Назначение слитков — значение справочника «Назначение слитков»
  naznachenie?: string;
  osnovanie?: string;
  note?: string;
  // Позиции ДМ из резерва карты, выданные в другой операции (причина возврата карты в «На редактировании»).
  vydannyePozicii?: IssuedElsewhere[];
  materials: ShihtaMaterial[];
  // Прикреплённые документы (несколько файлов)
  files?: File[];
  // Приказ на плавку, в рамках которого выполняется карта
  prikazId?: string;
  createdAt: string;
  createdBy: string;
}

// Приказ на плавку — запись реестра шихтовых карт: объединяет несколько карт, выполняемых по одному приказу.
// Итоговый набор шихтовых материалов — сумма по всем картам приказа; выдаётся на плавку одной операцией («Выдать по ШК»).
// Статус приказа не хранится — выводится из статусов его карт (data/shihta.ts, prikazStatus).
export interface PrikazPlavka {
  id: string;
  // Номер приказа на плавку
  number: string;
  // Дата приказа
  date: string;
  name: string;
  note?: string;
  // Марка сплава и назначение слитков — задаются в приказе, во всех его шихтовых картах только для чтения
  alloyId?: string;
  naznachenie?: string;
  // Прикреплённые документы приказа
  files?: File[];
  createdAt: string;
  createdBy: string;
}

export interface PodotchetPosition {
  name: string;
  nomenkl: string;
  klass: string;
  metal: string; // краткое наименование из справочника «Коды материалов»
  qty: number;
  proba: number;
  ligWeight: number;
  netWeight: number;
  location: string;
  status: StatusDM;
}

export interface PodotchetProcess {
  id: string;
  name: string;
  vid: OpVid;
  date: string;
  completedDate?: string;
  positions: PodotchetPosition[];
}

export interface Podotchetnik {
  id: string;
  name: string;
  tabelNo: string;
  department: string;
  position: string;
  materials: { name: string; nomenkl: string; weight: number }[];
  currentProcesses: PodotchetProcess[];
  completedProcesses: PodotchetProcess[];
}

export interface AppUser {
  // Кто и когда создал запись (колонка «Дата, время - Пользователь» в реестрах)
  createdAt?: string;
  createdBy?: string;
  id: string;
  name: string;
  // Роли пользователя (несколько) — значения из «Управления ролями»
  roles: string[];
  status: UserStatus;
  email: string;
  username: string;
}

export interface RolePermissions {
  base: Record<string, string[]>;
  actions: Record<string, string[]>;
}

export interface SecurityPolicy {
  minLength: number;
  minCharTypes: number;
  expiryDays: number;
  historyDepth: number;
  minDiffPositions: number;
  sessionTimeoutMinutes: number;
}

export const initialSecurityPolicy: SecurityPolicy = {
  minLength: 8,
  minCharTypes: 3,
  expiryDays: 90,
  historyDepth: 3,
  minDiffPositions: 3,
  sessionTimeoutMinutes: 30,
};

export interface Role {
  id: string;
  name: string;
  active: boolean;
  permissions?: RolePermissions;
  createdAt: string;
  createdBy: string;
}

export type LogItemStatus = "Новая" | "Изменена" | "Без изменений" | "Удалена" | "Объединена" | "Преобразована" | "Исчезла";

export interface LogSnapshotItem {
  title: string;
  status: LogItemStatus;
  attrs: { label: string; value: string }[];
}

export interface LogEntry {
  id: string;
  datetime: string;
  user: string;
  section: string;
  type: LogType;
  description: string;
  before?: LogSnapshotItem[];
  after?: LogSnapshotItem[];
}

// --- Демо-данные ---
// Все значения атрибутов — из справочников: «Классы материалов», «Коды материалов», «Пробы», «Места хранения»
// (СДМ №1, СДМ №2), «Заказчики / Организации», «Подотчётные лица», «Типы операций», «Виды операций», типы документов,
// «Технологические операции», «Тип списания», статусы. Данные согласованы между разделами: позиции в подотчёте
// выданы в операциях движения, резерв — в шихтовых картах, закрытые — по оформленным накладным.

const r2 = (v: number) => Math.round(v * 100) / 100;

// Процентное содержание элементов по кодам материала (справочник «Коды материалов», поле composition).
// Первый элемент — основной металл кода, к нему относится проба.
const CODE_COMPOSITION: Record<string, Record<string, number>> = {
  "1000": { au: 100 },
  "2000": { ag: 100 },
  "3000": { pd: 100 },
  "4000": { pt: 100 },
  "0100": { au: 58.5, cu: 41.5 },                     // ЗлМ 585
  "0200": { au: 58.5, ag: 25, pd: 16.5 },             // ЗлСрПд 585-250-165
  "0300": { au: 75, ag: 15, cu: 10 },                 // ЗлСрМ 750-150
  "0400": { au: 75, ag: 12.5, cu: 12.5 },             // ЗлСрМ 750-125
  "0500": { au: 58.5, ag: 8, cu: 33.5 },              // ЗлСрМ 585-80
  "0600": { au: 50, ag: 50 },                         // AuAg
  "0700": { au: 37.5, ag: 10, pd: 3.8, cu: 48.7 },    // ЗлСрПдМ 375-100-38
  "0800": { au: 95, ag: 2.5, cu: 2.5 },               // ЗлСрМ 950
  "8000": { au: 37.5, ag: 2, cu: 60.5 },              // ЗлСрМ 375-20
  "7000": { au: 37.5, ag: 10, cu: 52.5 },             // ЗлСрМ 375-100
  "0925": { ag: 92.5, cu: 7.5 },                      // СрМ 925 (марка сплава СрМ 92,5)
  "0120": { au: 100 },                                // Сигнальные образцы золота
};
// Без хим. состава основного металла нет — расчёт по пробе не выполняется
const mainOf = (code: string) => Object.keys(CODE_COMPOSITION[code] ?? {})[0] ?? "";

// Хим. состав демо-позиции — тем же расчётом, что и в форме позиции ДМ (data/chem.ts):
// справочное содержание кода → поправка по пробе (основной металл = Проба / 10 %, остаток — Cu) → граммы от лиг. веса.
// Чистый вес позиции = граммы основного металла (= Лигатурный вес × Проба / 1000). Без пробы (камни) — состава нет.
function chemOf(code: string, lig: number, proba: number): ChemComposition {
  if (!(proba > 0) || !(lig > 0)) return {};
  const pct = Object.fromEntries(Object.entries(CODE_COMPOSITION[code] ?? {}).map(([k, v]) => [k, v.toFixed(2)]));
  return gramsFrom(applyProba(pct, String(proba), mainOf(code)), lig);
}
const netOf = (code: string, chem: ChemComposition) => Number(chem[mainOf(code)] ?? 0);

// --- Склады (справочник «Склады») ---
// СДМ №1 — склад приёмки: на него принимаются позиции по приходному ордеру и накладной, с него
// позиции резервируются под шихтовые карты. По «Требованию» позиции перемещаются со СДМ1 на СДМ2 (место хранения,
// статус и остальные атрибуты сохраняются). СДМ №2 — склад выдачи: накладные на отгрузку / передачу
// и операции движения материала (в т. ч. плавка по шихтовой карте) формируются только с него.
export const SDM1 = "СДМ №1";
export const SDM2 = "СДМ №2";
// СГП №2 — получатель всех выдач со склада (СДМ2). Позиции встают на СГП №2 без места хранения («-»);
// обратно на склады СДМ возвращаются документом прихода «Возврат СГП №2».
export const SGP = "СГП №2";

// --- GP Items ---
// qty — количество изделий, unitG — лигатурная масса одного изделия, г
const gp = (id: string, name: string, nomenkl: string, qty: number, code: string, proba: number, unitG: number, location: string, status: StatusGP = "На складе", sklad = SDM2): GPItem => {
  const ligWeight = r2(qty * unitG);
  const chem = chemOf(code, ligWeight, proba);
  return { id, name, nomenkl, qty, unit: "шт", klass: "Готовая продукция", code, location, sklad, status, proba, ligWeight, netWeight: netOf(code, chem), chem };
};
const L = (s: number, p: number) => `Сейф №${s}, Полка ${p}`;

export const initialGPItems: GPItem[] = [
  gp("gp1", "Кольцо обручальное 585", "5015311", 24, "0100", 585, 3.80, L(1, 1)),
  gp("gp2", "Цепочка золотая Бисмарк", "5015313", 12, "0300", 750, 8.50, L(1, 2)),
  gp("gp3", "Серьги с бриллиантами 0.5ct", "5015314", 8, "0100", 585, 4.20, L(2, 1)),
  gp("gp4", "Браслет серебряный", "5015315", 36, "2000", 925, 12.00, L(3, 1)),
  gp("gp5", "Подвеска платиновая", "5015316", 6, "4000", 900, 5.40, L(4, 1)),
  gp("gp6", "Запонки золотые", "5015317", 18, "0300", 750, 6.30, L(4, 2)),
  gp("gp7", "Колье серебряное ажурное", "5015318", 14, "2000", 925, 18.50, L(3, 1)),
  gp("gp8", "Печатка мужская золотая", "5015319", 10, "0100", 585, 9.80, L(1, 1)),
  gp("gp9", "Кулон сердце серебро", "5015321", 22, "2000", 925, 3.10, L(1, 1)),
  gp("gp10", "Браслет золотой плетёный", "5015322", 9, "0100", 585, 11.40, L(1, 2)),
  gp("gp11", "Серьги серебряные с топазом", "5015323", 16, "2000", 925, 5.60, L(2, 1)),
  gp("gp12", "Кольцо с изумрудом 750", "5015324", 4, "0300", 750, 4.90, L(3, 2)),
  gp("gp13", "Цепочка серебряная якорная", "5015325", 30, "2000", 925, 7.20, L(4, 1)),
  gp("gp14", "Перстень золотой с рубином", "5015326", 5, "0100", 585, 7.70, L(4, 2)),
  gp("gp15", "Брошь серебряная", "5015327", 11, "2000", 925, 9.30, L(3, 1)),
  gp("gp16", "Медальон золотой 585", "5015328", 7, "0100", 585, 6.10, L(3, 2)),
  gp("gp17", "Кольцо обручальное 750", "5015329", 20, "0300", 750, 4.10, L(1, 1)),
  gp("gp18", "Подвеска серебряная луна", "5015330", 19, "2000", 925, 2.80, L(1, 2)),
  gp("gp19", "Серьги золотые пуссеты", "5015331", 28, "0100", 585, 1.60, L(2, 1)),
  gp("gp20", "Браслет платиновый тонкий", "5015332", 3, "4000", 900, 10.20, L(4, 1)),
  gp("gp21", "Колье золотое с жемчугом", "5015333", 6, "0100", 585, 14.80, L(4, 1)),
  gp("gp22", "Кулон серебряный якорь", "5015334", 15, "2000", 925, 4.40, L(4, 2)),
  gp("gp23", "Часы золотые Au-750", "5015335", 2, "0300", 750, 42.00, L(3, 2)),
  gp("gp24", "Кольцо серебряное с ониксом", "5015336", 13, "2000", 925, 6.70, L(3, 2)),
  gp("gp25", "Брошь золотая бабочка", "5015337", 8, "0100", 585, 5.20, L(1, 1)),
  gp("gp26", "Цепочка золотая гурмет", "5015338", 11, "0300", 750, 10.60, L(1, 2)),
  gp("gp27", "Серьги серебряные геометрия", "5015339", 25, "2000", 925, 3.90, L(2, 1)),
  gp("gp28", "Перстень золотой классика", "5015340", 9, "0300", 750, 8.80, L(3, 1)),
  gp("gp29", "Ожерелье серебряное rose", "5015341", 7, "2000", 925, 24.50, L(4, 1)),
  gp("gp30", "Кольцо платиновое обручальное", "5015342", 17, "4000", 900, 6.90, L(4, 2)),
  gp("gp31", "Браслет серебряный шармы", "5015343", 21, "2000", 925, 15.80, L(3, 1)),
  gp("gp32", "Серьги золотые капли", "5015344", 14, "0100", 585, 2.90, L(3, 2)),
  // Приняты на склад приёмки СДМ1, ещё не перемещены на СДМ2
  gp("gp33", "Колье платиновое с бриллиантом", "5015345", 1, "4000", 900, 21.30, L(3, 1), "На складе", SDM1),
  gp("gp34", "Кулон золотой infinity", "5015346", 16, "0100", 585, 2.40, L(1, 2), "На складе", SDM1),
  // Выданы по оформленной накладной НО-0204 — на СГП №2, без места хранения
  gp("gp35", "Монета «Атамекен» Ag 925", "5015347", 50, "2000", 925, 31.10, "-", "На складе", SGP),
  gp("gp36", "Орден «Алтын алка»", "5015348", 10, "0300", 750, 22.40, "-", "На складе", SGP),
  // Изделия из остальных сплавов справочника «Коды материалов»
  gp("gp37", "Кольцо ЗлСрМ 750-125 с фианитом", "5015405", 15, "0400", 750, 3.60, L(1, 1)),
  gp("gp38", "Серьги ЗлСрМ 585-80 конго", "5015406", 20, "0500", 585, 2.20, L(1, 2)),
  gp("gp39", "Медаль «Отан» ЗлСрМ 950", "5015407", 5, "0800", 958, 15.00, L(2, 1)),
  gp("gp40", "Кольцо ЗлСрМ 375-100 тонкое", "5015408", 12, "7000", 375, 2.90, L(3, 2)),
  gp("gp41", "Подвеска ЗлСрМ 375-20 «Тулпар»", "5015409", 25, "8000", 375, 1.80, L(4, 1)),
  gp("gp42", "Монета палладиевая «Барыс» Pd 999", "5015410", 8, "3000", 999, 31.10, L(4, 2)),
  // Возвращены с СГП №2 по оформленному документу ВС-0012 — на СДМ1 без места хранения
  gp("gp43", "Монета «Тумар» Ag 925", "5015411", 20, "2000", 925, 31.10, "-", "На складе", SDM1),
];

// --- DM Items ---
const dm = (id: string, name: string, nomenkl: string, klass: string, metal: string, proba: number, ligWeight: number, location: string, status: StatusDM = "На складе", qty = 1, sklad = SDM2): DMItem => {
  const chem = chemOf(metal, ligWeight, proba);
  return { id, name, nomenkl, klass, metal, qty, proba, ligWeight, netWeight: netOf(metal, chem), location, sklad, status, chem };
};
// Позиция с заданным содержанием драгметаллов, г (фактические данные анализа): Cu — остаток до лигатурного веса
const dmX = (id: string, name: string, nomenkl: string, klass: string, metal: string, proba: number, ligWeight: number, metals: Record<string, number>, location: string, status: StatusDM = "На складе", sklad = SDM1): DMItem => {
  const rest = r2(ligWeight - Object.values(metals).reduce((a, v) => a + v, 0));
  const chem: ChemComposition = Object.fromEntries([...Object.entries(metals), ...(rest > 0 ? [["cu", rest] as [string, number]] : [])].map(([k, v]) => [k, v.toFixed(2)]));
  return { id, name, nomenkl, klass, metal, qty: 1, proba, ligWeight, netWeight: netOf(metal, chem), location, sklad, status, chem };
};
// Позиция на складе приёмки СДМ1
const dm1 = (id: string, name: string, nomenkl: string, klass: string, metal: string, proba: number, ligWeight: number, location: string, status: StatusDM = "На складе") =>
  dm(id, name, nomenkl, klass, metal, proba, ligWeight, location, status, 1, SDM1);

export const initialDMItems: DMItem[] = [
  // На складе приёмки СДМ1
  dm1("dm1", "Слиток золота ЗлА-1", "5015371", "Слиток", "1000", 999, 500.25, L(1, 1)),
  dm1("dm3", "Стружка золотая 585", "5015373", "Стружка", "0100", 585, 45.80, L(2, 1)),
  dm1("dm4", "Проба золота Au-750", "5015374", "Основная проба", "0300", 750, 12.30, L(2, 1)),
  dm1("dm8", "Золотой порошок Au", "5015378", "Гранулы", "1000", 999.9, 25.00, L(3, 1)),
  // Фактическая проба 99,99 %: чистый вес 1 000,50 × 99,99 % = 1 000,40 г
  dm1("dm2", "Слиток серебра СрА-2", "5015372", "Слиток", "2000", 999.9, 1000.50, L(1, 2)),
  dm1("dm6", "Слиток платины ПлА-1", "5015376", "Слиток", "4000", 999, 300.00, L(1, 1)),
  dm1("dm7", "Лом золота 585", "5015377", "Скрап", "0100", 585, 88.40, L(3, 2)),
  dm1("dm20", "Проволока золотая 585", "5015390", "Проволока", "0100", 585, 35.00, L(2, 1)),
  // На складе выдачи СДМ2
  dm("dm14", "Слиток серебра СрА-4", "5015384", "Слиток", "2000", 999, 791.40, L(1, 2)),
  dm("dm15", "Проба серебра Ag-999", "5015385", "Основная проба", "2000", 999, 8.50, L(3, 1)),
  dm("dm17", "Отходы после анализа Au-585", "5015387", "Отходы", "0100", 585, 5.90, L(4, 2)),
  dm("dm21", "Припой серебряный ПСр-72", "5015391", "Припой", "2000", 750, 18.00, L(3, 2)),
  dm("dm22", "Хлорид серебра", "5015392", "Хлорид серебра", "2000", 750, 40.00, L(4, 2)),
  // Драгоценные камни: qty — штук, ligWeight — масса камней, г (1 кар = 0,2 г), металлов в чистоте нет
  { id: "dm9", name: "Бриллиант Кр57 0,05 кар", nomenkl: "5015379", klass: "Драгоценные камни", metal: "0050", qty: 120, proba: 0, ligWeight: 1.20, netWeight: 0, location: L(1, 1), sklad: SDM1, status: "На складе" },
  { id: "dm10", name: "Изумруд огранённый 1 кар", nomenkl: "5015380", klass: "Драгоценные камни", metal: "0050", qty: 3, proba: 0, ligWeight: 0.60, netWeight: 0, location: L(4, 1), sklad: SDM2, status: "На складе" },
  // В подотчёте — выданы в операциях «В работе» (место хранения снято)
  dm("dm11", "Слиток золота ЗлА-2", "5015381", "Слиток", "1000", 999, 300.00, "-", "В подотчёте"),
  dm("dm12", "Стружка золотая 750", "5015382", "Стружка", "0300", 750, 62.40, "-", "В подотчёте"),
  dm("dm13", "Подкат золотой 999", "5015383", "Подкат", "1000", 999, 520.00, "-", "В подотчёте"),
  dm("dm5", "Раствор серебра AgNO3", "5015375", "Электролит", "2000", 999, 250.00, "-", "В подотчёте"),
  dm("dm18", "Пластина серебряная", "5015388", "Пластина", "2000", 999, 120.00, "-", "В подотчёте"),
  // Закрыта: израсходована на анализ в ЛКИ
  dm("dm16", "Контрольная проба Au-585", "5015386", "Контрольная проба", "0100", 585, 6.20, "-", "Закрыта"),
  // Выдана по оформленной накладной НО-0203 — на СГП №2, без места хранения
  dm("dm19", "Слиток золота ЗлБ-1", "5015389", "Слиток", "1000", 999, 200.00, "-", "На складе", 1, SGP),
  // Позиции из остальных кодов справочника «Коды материалов»
  dm("dm23", "Слиток палладия ПдА-1", "5015395", "Слиток", "3000", 999, 250.00, L(1, 1)),
  dm("dm24", "Пластина ЗлСрПд 585-250-165", "5015396", "Пластина", "0200", 585, 64.20, L(2, 2)),
  dm("dm26", "Проволока ЗлСрМ 585-80", "5015398", "Проволока", "0500", 585, 42.50, L(3, 1)),
  dm("dm28", "Пластина ЗлСрПдМ 375-100-38", "5015400", "Пластина", "0700", 375, 38.60, L(3, 2)),
  dm("dm29", "Слиток ЗлСрМ 950", "5015401", "Слиток", "0800", 958, 120.00, L(1, 2)),
  dm("dm30", "Сигнальный образец Au 585", "5015402", "Контрольная проба", "0120", 585, 4.80, L(4, 2)),
  dm("dm31", "Проволока ЗлСрМ 375-20", "5015403", "Проволока", "8000", 375, 27.00, L(2, 2)),
  dm("dm32", "Пластина ЗлСрМ 375-100", "5015404", "Пластина", "7000", 375, 55.40, L(4, 1)),
  dm1("dm25", "Подкат ЗлСрМ 750-125", "5015397", "Подкат", "0400", 750, 210.00, L(1, 2)),
  dm1("dm27", "Гранулы сплава AuAg", "5015399", "Гранулы", "0600", 500, 150.00, L(2, 2)),
  // Резерв шихтовой карты плавки № 47 (СрМ 92,5) — перемещены на СДМ2, карта доступна для плавки
  dmX("dm40", "Слиток серебра СрА-1", "5015420", "Слиток", "2000", 999.9, 22500.00, { ag: 22497.75 }, L(1, 2), "Резерв", SDM2),
  dmX("dm41", "Отходы Ср 99,99", "5015421", "Отходы", "2000", 999.9, 20463.80, { ag: 20461.76 }, L(3, 1), "Резерв", SDM2),
  dmX("dm42", "Отходы СрМ 92,5", "5015422", "Отходы", "0925", 925, 28578.70, { ag: 26435.32, fe: 8.57, pb: 0.57 }, L(3, 2), "Резерв", SDM2),
  // Резерв шихтовой карты плавки № 13 (ЗлСрМ 750-150, черновик приказа № 1190) — на СДМ1
  dmX("dm43", "Н/п чеканки «Барс»", "5015423", "НП чеканки", "0500", 589.5, 3431.59, { au: 2022.95, ag: 261.04, fe: 1.03, pb: 0.10 }, L(2, 2), "Резерв", SDM1),
  dmX("dm44", "Отходы Зл 99,99", "5015424", "Отходы", "1000", 999.9, 4000.00, { au: 3999.60 }, L(1, 1), "Резерв", SDM1),
  dmX("dm45", "Слиток серебра СрА 99,99", "5015425", "Слиток", "2000", 999.9, 600.00, { ag: 599.94 }, L(1, 2), "Резерв", SDM1),
  // Остатки для шихтовых карт: серебро и золото с фактическими пробами (99,99; 92,50; 92,52)
  dmX("dm46", "Слиток серебра СрА-5", "5015426", "Слиток", "2000", 999.9, 22500.00, { ag: 22497.75, fe: 0.45, pb: 0.23 }, L(1, 2)),
  dmX("dm47", "Отходы Ср 99,99", "5015427", "Отходы", "2000", 999.9, 20463.80, { ag: 20461.76 }, L(3, 1)),
  dmX("dm48", "Отходы СрМ 92,5", "5015428", "Отходы", "0925", 925, 28578.70, { ag: 26435.32, fe: 8.57, pb: 0.57, sb: 0.29 }, L(3, 2)),
  dmX("dm49", "Отходы Зл 999", "5015429", "Отходы", "1000", 999.9, 3010.00, { au: 3009.70 }, L(2, 1)),
  dm1("dm50", "Стружка серебряная СрМ 92,52", "5015430", "Стружка", "0925", 925.2, 1250.40, L(4, 1)),
  dm1("dm51", "Отходы ЗлСрМ 585-80", "5015431", "Отходы", "0500", 585, 512.30, L(4, 2)),
  dm("dm52", "Гранулы серебра Ag 99,99", "5015432", "Гранулы", "2000", 999.9, 800.00, L(2, 1)),
  // Карта плавки № 46: СрА-6 в резерве; отходы СрМ 92,5 выданы в операцию «Отбор пробы» (№ 1235) — карта на редактировании
  dmX("dm53", "Слиток серебра СрА-6", "5015433", "Слиток", "2000", 999.9, 1500.00, { ag: 1499.85 }, L(1, 2), "Резерв", SDM2),
  dmX("dm54", "Отходы СрМ 92,5", "5015434", "Отходы", "0925", 925, 2000.00, { ag: 1850.00, fe: 0.60 }, "-", "В подотчёте", SDM2),
  // Резерв шихтовой карты плавки № 48 (СрМ 92,5, приказ № 1240) — на СДМ2
  dmX("dm55", "Слиток серебра СрА-1", "5015435", "Слиток", "2000", 999.9, 70000.00, { ag: 69993.00 }, L(1, 2), "Резерв", SDM2),
  // Перфолента СрМ 92,5 после вырубки — возврат в шихту
  dmX("dm56", "Перфолента СрМ 92,5", "5015436", "Перфолента", "0925", 925, 4200.00, { ag: 3885.00, fe: 1.26, sb: 0.04 }, L(2, 2), "На складе", SDM2),
  // Резерв шихтовой карты плавки № 49 (СрМ 92,5, приказ № 1242 «Новая») — на СДМ1, требование ещё не оформлено
  dmX("dm57", "Слиток серебра СрА-1", "5015437", "Слиток", "2000", 999.9, 18000.00, { ag: 17998.20 }, L(1, 2), "Резерв", SDM1),
  dmX("dm58", "Отходы СрМ 92,5", "5015438", "Отходы", "0925", 925, 6000.00, { ag: 5550.00, fe: 1.80, pb: 0.12, bi: 0.06 }, L(3, 2), "Резерв", SDM1),
  // Резерв шихтовой карты плавки № 50 (ЗлСрМ 585-80, приказ № 1243 «Готово для Требования», требования ещё нет) — на СДМ1
  dmX("dm59", "Отходы ЗлСрМ 585-80", "5015439", "Отходы", "0500", 585, 1200.00, { au: 702.00, ag: 96.00, fe: 0.36, pb: 0.06 }, L(4, 2), "Резерв", SDM1),
  dmX("dm60", "Отходы Зл 99,99", "5015440", "Отходы", "1000", 999.9, 300.00, { au: 299.97 }, L(1, 1), "Резерв", SDM1),
];

// Оборот позиций СрМ 925 (демо): у остальных материалов не задан (0)
const DEMO_OBOROT: Record<string, number> = { dm42: 3, dm48: 4, dm50: 5, dm54: 2, dm56: 2 };
for (const it of initialDMItems) if (DEMO_OBOROT[it.id] != null) it.oborot = DEMO_OBOROT[it.id];

// Заказчик и признак собственности заказчика — из документов приёма. По умолчанию — «Монетный двор»
// (собственный материал); давальческий материал Национального банка — собственность заказчика.
const NATSBANK = new Set(["dm1", "dm3", "dm7", "dm20", "dm2", "dm14", "gp33", "dm19"]);
for (const it of [...initialDMItems, ...initialGPItems]) {
  const nb = NATSBANK.has(it.id);
  it.zakazchik = nb ? "Национальный банк" : "Монетный двор";
  it.ownProperty = nb;
}

// Класс драгоценных камней (в описях масса показывается в каратах)
export const STONE_KLASS = "Драгоценные камни";
export const isStoneKlass = (klass: string) => klass === STONE_KLASS;

// --- Складские документы ---
// Склад выдачи: отправитель накладных на отгрузку / передачу и склад операций движения материала.
export const MAIN_SKLAD = SDM2;
// Склад приёмки: получатель по умолчанию в приходном ордере и накладной, отправитель по умолчанию в требовании.
export const PRIHOD_SKLAD = SDM1;

// Типы документов приёмки / отгрузки — значения справочников
export const DOC_PRIHOD_ORDER = "Приходный ордер";
export const DOC_PRIHOD_NAKLAD = "Накладная";
// Акт — приёмка с теми же полями, что и накладная (получатель по умолчанию СДМ1, отправитель — «Заказчики / Организации»)
export const DOC_PRIHOD_AKT = "Акт";
// Требование — перемещение позиций со склада на склад (СДМ1 → СДМ2) без смены места хранения и статуса
export const DOC_TREBOVANIE = "Требование";
// Приказы на плавку требования: prikazIds, у старых документов — prikazId
export const docPrikazIds = (d: Pick<SkladDoc, "prikazIds" | "prikazId">): string[] => d.prikazIds ?? (d.prikazId ? [d.prikazId] : []);
// Возврат СГП №2 — возврат позиций со склада СГП №2 на склад СДМ (поля как у накладной, отправитель — СГП №2)
export const DOC_VOZVRAT_SGP = "Возврат СГП №2";

export const DOC_OTGRUZKA_DM = "Накладная на отгрузку ДМ";
export const DOC_PEREDACHA_GP = "Накладная на передачу ГП";

// Позиция документа приёма из записи остатков склада: документ уже сохранён, позиция стоит на складе (stockId) —
// реквизиты позиции совпадают с записью склада, статус в документе — текущий статус записи
const prihodPos = (docId: string, stockId: string): PrihodPosition => {
  const it: GPItem | DMItem = initialGPItems.find(x => x.id === stockId) ?? initialDMItems.find(x => x.id === stockId)!;
  const m = /Сейф\s*№?\s*([^,\s]+)(?:,\s*Полка\s*([^,\s]+))?/.exec(it.location);
  const code = "metal" in it ? it.metal : it.code;
  const s2 = (v: number | null | undefined) => (v ? v.toFixed(2) : "");
  return {
    id: `${docId}-${stockId}`, stockId, nomenkl: it.nomenkl, name: it.name, klass: it.klass, code,
    kol: String(it.qty), unit: "unit" in it ? it.unit : "шт", proba: it.proba ? String(it.proba) : "",
    lig: s2(it.ligWeight), net: s2(it.netWeight), seyf: m?.[1] ?? "-", polka: m?.[2] ?? "-",
    chem: it.chem ?? {}, oborot: String(("oborot" in it && it.oborot) || 0),
  };
};
const prihodPositions = (docId: string, ...stockIds: string[]) => stockIds.map(id => prihodPos(docId, id));

export const initialSkladDocs: SkladDoc[] = [
  { id: "sd1", date: "19.08.2026", type: DOC_PRIHOD_ORDER, number: "ПО-0342", status: "В работе", sender: "ОО «АурумПоставка»", receiver: PRIHOD_SKLAD, prihodPositions: prihodPositions("sd1", "dm6", "dm8") },
  { id: "sd2", date: "18.08.2026", type: DOC_PRIHOD_NAKLAD, number: "НП-0118", status: "В работе", sender: "Монетный двор", receiver: PRIHOD_SKLAD, prihodPositions: prihodPositions("sd2", "dm25", "dm27", "gp34") },
  { id: "sd3", date: "17.08.2026", type: DOC_PRIHOD_ORDER, number: "ПО-0341", status: "Оформлено", sender: "АО «Металл Инвест»", receiver: PRIHOD_SKLAD, prihodPositions: prihodPositions("sd3", "dm46", "dm47", "dm49") },
  { id: "sd4", date: "16.08.2026", type: DOC_PRIHOD_NAKLAD, number: "НП-0117", status: "Оформлено", sender: "Национальный банк", receiver: PRIHOD_SKLAD, info: "Давальческий материал по договору с Национальным банком. Приёмка в присутствии представителя заказчика, пломбы целы, расхождений по массе не выявлено. Паспорта качества приложены к накладной.", prihodPositions: prihodPositions("sd4", "dm1", "dm2", "dm14", "gp33") },
  { id: "sd5", date: "15.08.2026", type: DOC_PRIHOD_ORDER, number: "ПО-0340", status: "Оформлено", sender: "ОО «СереброТрейд»", receiver: PRIHOD_SKLAD, prihodPositions: prihodPositions("sd5", "dm50", "dm52") },
  { id: "sd6", date: "14.08.2026", type: DOC_PRIHOD_NAKLAD, number: "НП-0116", status: "Оформлено", sender: "Монетный двор", receiver: PRIHOD_SKLAD, prihodPositions: prihodPositions("sd6", "dm4", "dm23", "dm29") },
  { id: "sd9", date: "13.08.2026", type: DOC_PRIHOD_AKT, number: "АКТ-0042", status: "В работе", sender: "Национальный банк", receiver: PRIHOD_SKLAD, prihodPositions: prihodPositions("sd9", "dm3", "dm7", "dm20") },
];

// Позиция накладной на выдачу из позиции склада (выдаётся целиком)
const vpos = (src: "gp" | "dm", id: string): VydachaDocPosition => {
  if (src === "gp") {
    const i = initialGPItems.find(x => x.id === id)!;
    return { id, src, nomenkl: i.nomenkl, name: i.name, klass: i.klass, code: i.code, qty: i.qty, unit: i.unit, proba: i.proba ?? null, lig: i.ligWeight ?? null, net: i.netWeight ?? null, location: i.location, sklad: i.sklad, chem: i.chem, issue: i.qty };
  }
  const i = initialDMItems.find(x => x.id === id)!;
  return { id, src, nomenkl: i.nomenkl, name: i.name, klass: i.klass, code: i.metal, qty: i.qty, unit: "шт", proba: i.proba, lig: i.ligWeight, net: i.netWeight, location: i.location, sklad: i.sklad, chem: i.chem, issue: i.qty };
};

// Требования по приказам на плавку (позиции по шихте — poShihte)
initialSkladDocs.unshift(
  // Требование ТР-0015 (в работе) по приказу № 1242 «Готово для Требования»: позиции резерва карты плавки № 49 (по шихте)
  // и добавленный вручную слиток СДМ1 «На складе»; позиции ещё на СДМ1
  { id: "sd7", date: "21.08.2026", type: DOC_TREBOVANIE, number: "ТР-0015", status: "В работе", sender: SDM1, receiver: SDM2, prikazIds: ["pp6"], positions: [{ ...vpos("dm", "dm57"), poShihte: true }, { ...vpos("dm", "dm58"), poShihte: true }, vpos("dm", "dm46")] },
  // Требование ТР-0014 (оформлено) по приказу № 1240: резерв карт плавок № 47, 48 перемещён на СДМ2 — приказ
  // «Готово для плавки», доступен для выдачи на плавку
  { id: "sd11", date: "20.08.2026", type: DOC_TREBOVANIE, number: "ТР-0014", status: "Оформлено", sender: SDM1, receiver: SDM2, prikazIds: ["pp1"], positions: ["dm40", "dm41", "dm42", "dm55"].map(id => ({ ...vpos("dm", id), poShihte: true })) },
  // Требование ТР-0012 (оформлено) по приказу № 1236: резерв карты плавки № 46 перемещён на СДМ2; позже отходы
  // СрМ 92,5 выданы в «Отбор пробы» — карта и приказ «На редактировании»
  { id: "sd12", date: "19.08.2026", type: DOC_TREBOVANIE, number: "ТР-0012", status: "Оформлено", sender: SDM1, receiver: SDM2, prikazIds: ["pp2"], positions: ["dm53", "dm54"].map(id => ({ ...vpos("dm", id), poShihte: true })) },
);

// Возврат СГП №2 ВС-0012 (оформлен): монеты «Тумар» возвращены с СГП №2 на СДМ1 — запись gp43-sgp (на СГП №2)
// перемещена в gp43 (на СДМ1)
initialSkladDocs.push({
  id: "sd10", date: "12.08.2026", type: DOC_VOZVRAT_SGP, number: "ВС-0012", status: "Оформлено", sender: SGP, receiver: SDM1,
  info: "Возврат невостребованной партии монет с СГП №2",
  positions: [{ ...vpos("gp", "gp43"), id: "gp43-sgp", location: "-", sklad: SGP }],
  moved: [{ src: "gp", from: "gp43-sgp", to: "gp43" }],
});

export const initialVydachaDocs: SkladDoc[] = [
  { id: "vd1", date: "19.08.2026", type: DOC_PEREDACHA_GP, number: "НО-0205", status: "В работе", sender: MAIN_SKLAD, receiver: SGP, zakazchik: "Монетный двор", positions: [vpos("gp", "gp2"), vpos("gp", "gp9")] },
  { id: "vd2", date: "17.08.2026", type: DOC_PEREDACHA_GP, number: "НО-0204", status: "Оформлено", sender: MAIN_SKLAD, receiver: SGP, zakazchik: "Монетный двор", positions: [vpos("gp", "gp35"), vpos("gp", "gp36")] },
  { id: "vd3", date: "15.08.2026", type: DOC_OTGRUZKA_DM, number: "НО-0203", status: "Оформлено", sender: MAIN_SKLAD, receiver: SGP, zakazchik: "Национальный банк", info: "Передача на СГП №2 для изготовления памятных монет", positions: [vpos("dm", "dm19")] },
];

// --- Операции движения ---
// Позиция операции из позиции склада ДМ; ves — лигатурный вес (основа расчётов операции)
const opPos = (n: number, id: string, loc: string, over: Partial<OperPosition> = {}): OperPosition => {
  const i = initialDMItems.find(x => x.id === id)!;
  const lig = over.lig ?? i.ligWeight;
  const chem = chemOf(i.metal, lig, i.proba);
  const net = netOf(i.metal, chem);
  return { n, name: i.name, nomenkl: i.nomenkl, klass: i.klass, proba: i.proba, qty: i.qty, ves: lig, ag: chem.ag ?? "-", cu: chem.cu ?? "-", chem, loc, metal: i.metal, lig, net, ...(i.oborot ? { oborot: i.oborot } : {}), ...over };
};
// Новая позиция возврата (создана при возврате, на склад ещё не поставлена)
const newPos = (n: number, name: string, nomenkl: string, klass: string, metal: string, proba: number, lig: number, loc: string, qty?: number): OperPosition => {
  const chem = chemOf(metal, lig, proba);
  const net = netOf(metal, chem);
  return { n, name, nomenkl, klass, proba, qty, ves: lig, ag: chem.ag ?? "-", cu: chem.cu ?? "-", chem, loc, metal, lig, net };
};
const VYDAL = "Ким Александр Юрьевич";

// Потери операции «Производство ГП» (вкладка «Списание»)
const demoGpLosses: OperLoss[] = [
  { id: "l1", date: "2026-08-18", name: "Прокат, отжиг, травление", ves: "0.35", type: "Потеря", metal: "1000" },
  { id: "l2", date: "2026-08-18", name: "Вырубка и обрубка", ves: "0.80", type: "Потеря", metal: "1000" },
  { id: "l3", date: "2026-08-18", name: "Чеканка", ves: "0.60", type: "Потеря", metal: "1000" },
  { id: "l4", date: "2026-08-18", name: "Полирование", ves: "0.15", type: "Потеря", metal: "1000" },
];

export const initialOperations: Operation[] = [
  {
    id: "op1", date: "19.08.2026", type: "Выдача", vid: "Плавка", positions: 2, document: "1234", responsible: "Нурланов Асхат Бекович",
    stage: "В работе", description: "Слитки Au 999 для монетной заготовки", statusVydacha: "Выдано", statusVozvrat: "Не начат", statusClose: "Не закрыто",
    docType: "Приказ", zakazchik: "Монетный двор", plavkaNo: "П-2026-0091", vydal: VYDAL, poluchil: "Нурланов Асхат Бекович",
    vydachaPos: [opPos(1, "dm11", L(1, 1)), opPos(2, "dm12", L(2, 1))], vozvratPos: [], losses: [],
  },
  {
    id: "op2", date: "18.08.2026", type: "Выдача-Возврат", vid: "Производство ГП", positions: 1, document: "1233", responsible: "Петров Сергей Владимирович",
    stage: "В работе", description: "Памятная монета «Сакральная география» Au 999", statusVydacha: "Выдано", statusVozvrat: "Частично", statusClose: "Не закрыто",
    docType: "Заказ-наряд", zakazchik: "Монетный двор", vydal: VYDAL, poluchil: "Петров Сергей Владимирович",
    vydachaPos: [opPos(1, "dm13", L(2, 1))],
    vozvratPos: [
      newPos(1, "Заготовка монеты Ø38,6 мм", "5015393", "Полуфабрикат заготовки", "1000", 999, 372.00, L(1, 2), 12),
      newPos(2, "Отходы вырубки Au 999", "5015394", "Отходы", "1000", 999, 143.00, L(3, 2)),
    ],
    losses: demoGpLosses,
  },
  {
    id: "op3", date: "17.08.2026", type: "Выдача-Возврат", vid: "Отбор пробы", positions: 1, document: "1232", responsible: "Смирнов Константин Дмитриевич",
    stage: "Завершено", description: "Отбор пробы от слитка серебра СрА-4", statusVydacha: "Выдано", statusVozvrat: "Полностью", statusClose: "Закрыто",
    docType: "Приказ", zakazchik: "Монетный двор", vydal: VYDAL, poluchil: "Смирнов Константин Дмитриевич",
    vydachaPos: [opPos(1, "dm14", L(1, 2), { lig: 800.00, ves: 800.00 })],
    vozvratPos: [opPos(1, "dm14", L(1, 2)), opPos(2, "dm15", L(3, 1))],
    losses: [{ id: "l1", date: "2026-08-17", name: "Проведение входного контроля стандартных слитков", ves: "0.08", type: "Потеря", metal: "2000" }],
  },
  {
    id: "op4", date: "16.08.2026", type: "Выдача-Возврат", vid: "Анализ в ЛКИ", positions: 1, document: "1231", responsible: "Нурланов Асхат Бекович",
    stage: "Завершено", description: "Химический анализ контрольной пробы Au-585", statusVydacha: "Выдано", statusVozvrat: "Полностью", statusClose: "Закрыто",
    docType: "Накладная в ЛКИ", zakazchik: "Монетный двор", vydal: VYDAL, poluchil: "Нурланов Асхат Бекович",
    vydachaPos: [opPos(1, "dm16", L(2, 1))],
    vozvratPos: [opPos(1, "dm17", L(4, 2))],
    losses: [{ id: "l1", date: "2026-08-16", name: "Слесарная (опиловка, снятие заусенцев, стружки, проточка)", ves: "0.30", type: "Потеря", metal: "0100" }],
  },
  {
    id: "op5", date: "15.08.2026", type: "Выдача", vid: "Гальванопокрытие", positions: 2, document: "1230", responsible: "Иванова Мария Сергеевна",
    stage: "В работе", description: "Серебрение заготовок медалей", statusVydacha: "Выдано", statusVozvrat: "Не начат", statusClose: "Не закрыто",
    docType: "Маршрутный лист", zakazchik: "Монетный двор", vydal: VYDAL, poluchil: "Иванова Мария Сергеевна",
    vydachaPos: [opPos(1, "dm5", L(3, 1)), opPos(2, "dm18", L(1, 2))], vozvratPos: [], losses: [],
  },
  {
    id: "op6", date: "22.08.2026", type: "Выдача", vid: "Отбор пробы", positions: 1, document: "1235", responsible: "Петров Сергей Владимирович",
    stage: "В работе", description: "Отбор пробы от отходов СрМ 92,5", statusVydacha: "Выдано", statusVozvrat: "Не начат", statusClose: "Не закрыто",
    docType: "Приказ", zakazchik: "Монетный двор", vydal: VYDAL, poluchil: "Петров Сергей Владимирович",
    vydachaPos: [opPos(1, "dm54", L(3, 2))], vozvratPos: [], losses: [],
  },
];

// --- Шихтовые карты ---
// Позиция склада в карте: масса в шихту = лигатурный вес позиции, состав — из записи склада
const shMat = (id: string): ShihtaMaterial => {
  const i = initialDMItems.find(x => x.id === id)!;
  return { kind: "sklad", name: i.name, nomenkl: i.nomenkl, klass: i.klass, code: i.metal, proba: i.proba, ves: i.ligWeight, loc: i.location, qty: i.qty, chem: i.chem, sklad: i.sklad, oborot: i.oborot ?? 0 };
};
// Позиция, уже израсходованная в плавке (выполненная карта): содержание драгметаллов, г; Cu — остаток
const shDone = (name: string, nomenkl: string, klass: string, code: string, proba: number, ves: number, metals: Record<string, number>): ShihtaMaterial => {
  const rest = r2(ves - Object.values(metals).reduce((a, v) => a + v, 0));
  const chem: ChemComposition = Object.fromEntries([...Object.entries(metals), ...(rest > 0 ? [["cu", rest] as [string, number]] : [])].map(([k, v]) => [k, v.toFixed(2)]));
  return { kind: "sklad", name, nomenkl, klass, code, proba, ves, loc: "-", qty: 1, chem, sklad: SDM2 };
};
// Лигатура Cu-P: Cu = ROUND(M × (1 − P/100); 2), P = M − Cu (округление без ошибки двоичной дроби)
const shCuP = (ves: number, phosphorPct: number): ShihtaMaterial => {
  const cuG = Math.round(Number((ves * (1 - phosphorPct / 100) * 100).toFixed(6))) / 100;
  return { kind: "cup", name: "Лигатура Cu-P", nomenkl: "", klass: "", proba: 0, ves, loc: "", phosphorPct, chem: { cu: cuG.toFixed(2), p: r2(ves - cuG).toFixed(2) } };
};
const shMedMO = (ves: number): ShihtaMaterial => ({ kind: "medMO", name: "Медь МО", nomenkl: "", klass: "", proba: 0, ves, loc: "", chem: { cu: ves.toFixed(2) } });

// Демо-статусы. Приказы: № 1243 — «Готово для Требования» (резерв на СДМ1, свободен — выбирается в новом требовании);
// № 1242 — «Готово для Требования» (выбран в требовании ТР-0015 «В работе»); № 1240 — «Готово для плавки» (перемещён
// ТР-0014, доступен в «Выдать по ШК»); № 1236 и № 1190 — «На редактировании» (№ 1236 — позицию перемещённой карты
// выдали в другую операцию; № 1190 — черновик карты); № 1185 и № 1010 — «Выполнена».
// Карты: «Готово для Требования» (плавки № 50, 49), «Готово для плавки» (№ 47, 48), «На редактировании» (№ 46, 13),
// «Выполнена» (№ 12, 1).
export const initialShihtovyeKarty: ShihtovayaKarta[] = [
  {
    id: "sk8", date: "21.08.2026", name: "Шихта ЗлСрМ 585-80 (сувенирная продукция)", plavkaNo: "50", status: "Готово для Требования",
    alloyId: "auagm-585-80", naznachenie: "Сувенирная продукция", osnovanie: "Приказ № 1243 от 21.08.2026",
    materials: [shCuP(1.5, 9.44), shMat("dm59"), shMat("dm60"), shMedMO(160)],
    prikazId: "pp7", createdAt: "2026-08-21T10:20:00", createdBy: "Ковалева Елена",
  },
  {
    id: "sk7", date: "21.08.2026", name: "Шихта СрМ 92,5 (столовое серебро)", plavkaNo: "49", status: "Готово для Требования",
    alloyId: "agm-925", naznachenie: "Столовое серебро", osnovanie: "Приказ № 1242 от 21.08.2026",
    materials: [shCuP(41, 9.44), shMat("dm57"), shMat("dm58"), shMedMO(1950)],
    prikazId: "pp6", createdAt: "2026-08-21T09:40:00", createdBy: "Бекова Айгуль Маратовна",
  },
  {
    id: "sk1", date: "20.08.2026", name: "Шихта СрМ 92,5 (монеты коллекционные)", plavkaNo: "47", status: "Готово для плавки",
    alloyId: "agm-925", naznachenie: "Монеты коллекционные (пруф, пруф-лайк)",
    materials: [shCuP(127.55, 8.51), shMat("dm40"), shMat("dm41"), shMat("dm42"), shMedMO(3360)],
    prikazId: "pp1", createdAt: "2026-08-20T11:20:00", createdBy: "Бекова Айгуль Маратовна",
  },
  {
    id: "sk6", date: "20.08.2026", name: "Шихта СрМ 92,5 (монеты коллекционные)", plavkaNo: "48", status: "Готово для плавки",
    alloyId: "agm-925", naznachenie: "Монеты коллекционные (пруф, пруф-лайк)", osnovanie: "Приказ № 1240 от 20.08.2026",
    materials: [shCuP(129, 8.51), shMat("dm55"), shMedMO(5550)],
    prikazId: "pp1", createdAt: "2026-08-20T11:45:00", createdBy: "Бекова Айгуль Маратовна",
  },
  {
    id: "sk5", date: "19.08.2026", name: "Шихта СрМ 92,5 (столовое серебро)", plavkaNo: "46", status: "На редактировании",
    alloyId: "agm-925", naznachenie: "Столовое серебро",
    materials: [shMat("dm53"), shMat("dm54"), shMedMO(120)],
    vydannyePozicii: [{ name: "Отходы СрМ 92,5", nomenkl: "5015434", doc: "Отбор пробы, Приказ № 1235" }],
    // Позиции перемещены требованием ТР-0012, затем отходы выданы в «Отбор пробы» — карта на редактировании; после замены
    // позиции и оформления: позиция с СДМ №2 — «Готово для плавки», с СДМ №1 — «Готово для Требования»
    prikazId: "pp2", createdAt: "2026-08-19T15:40:00", createdBy: "Бекова Айгуль Маратовна",
  },
  {
    id: "sk3", date: "08.04.2026", name: "Шихта ЗлСрМ 750-150 (сувенирная продукция)", plavkaNo: "13", status: "На редактировании",
    alloyId: "auagm-750-150", naznachenie: "Сувенирная продукция",
    materials: [shCuP(3.5, 9.44), shMat("dm43"), shMat("dm44"), shMat("dm45")],
    prikazId: "pp3", createdAt: "2026-04-08T10:05:00", createdBy: "Ковалева Елена",
  },
  {
    id: "sk2", date: "02.04.2026", name: "Шихта ЗлСрМ 585-80 (сувенирная продукция)", plavkaNo: "12", status: "Выполнена",
    alloyId: "auagm-585-80", naznachenie: "Сувенирная продукция",
    materials: [
      shCuP(3, 9.44),
      shDone("Отходы Зл 99,99", "5015361", "Отходы", "1000", 999.9, 655.33, { au: 655.26 }),
      shDone("Н/п чеканки Зл 99,99", "5015362", "НП чеканки", "1000", 999.9, 848.00, { au: 847.92 }),
      shDone("Отходы ЗлСрМ 585-200", "5015363", "Отходы", "0500", 588.2, 1917.70, { au: 1128.00, ag: 379.45 }),
      shMedMO(1050),
    ],
    prikazId: "pp4", createdAt: "2026-04-02T09:12:00", createdBy: "Ковалева Елена",
  },
  {
    id: "sk4", date: "13.01.2026", name: "Шихта Ср 99,99 (инвестиционные монеты)", plavkaNo: "1", status: "Выполнена",
    alloyId: "ag-9999", naznachenie: "Инвестиционные монеты",
    materials: [
      shDone("Слиток серебра СрА 99,99", "5015360", "Слиток", "2000", 999.9, 92000.00, { ag: 91990.80 }),
      shDone("Отходы Ср 99,99", "5015364", "Отходы", "2000", 999.9, 48983.00, { ag: 48978.11 }),
    ],
    prikazId: "pp5", createdAt: "2026-01-13T08:30:00", createdBy: "Петров Сергей Владимирович",
  },
];

// Оборот шихты — максимум оборотов её материалов (материалы без оборота — 0)
for (const k of initialShihtovyeKarty) k.oborot = String(Math.max(0, ...k.materials.map(m => m.oborot ?? 0)));

export const initialPrikazy: PrikazPlavka[] = [
  { id: "pp7", number: "1243", date: "21.08.2026", name: "Слитки ЗлСрМ 585-80 для сувенирной продукции", createdAt: "2026-08-21T10:10:00", createdBy: "Ковалева Елена" },
  { id: "pp6", number: "1242", date: "21.08.2026", name: "Слитки СрМ 92,5 для столового серебра (партия 2)", createdAt: "2026-08-21T09:30:00", createdBy: "Бекова Айгуль Маратовна" },
  { id: "pp1", number: "1240", date: "20.08.2026", name: "Слитки СрМ 92,5 для монет пруф-качества", createdAt: "2026-08-20T11:00:00", createdBy: "Бекова Айгуль Маратовна" },
  { id: "pp2", number: "1236", date: "19.08.2026", name: "Слитки СрМ 92,5 для столового серебра", createdAt: "2026-08-19T15:30:00", createdBy: "Бекова Айгуль Маратовна" },
  { id: "pp3", number: "1190", date: "08.04.2026", name: "Слитки ЗлСрМ 750-150 для сувенирной продукции", createdAt: "2026-04-08T10:00:00", createdBy: "Ковалева Елена" },
  { id: "pp4", number: "1185", date: "02.04.2026", name: "Слитки ЗлСрМ 585-80 для сувенирной продукции", createdAt: "2026-04-02T09:00:00", createdBy: "Ковалева Елена" },
  { id: "pp5", number: "1010", date: "13.01.2026", name: "Слитки Ср 99,99 для инвестиционных монет", createdAt: "2026-01-13T08:20:00", createdBy: "Петров Сергей Владимирович" },
];
// Марка сплава и назначение слитков приказа — как в его шихтовых картах; основание карт — приказ
for (const p of initialPrikazy) {
  const k = initialShihtovyeKarty.find(x => x.prikazId === p.id);
  if (k) { p.alloyId = k.alloyId; p.naznachenie = k.naznachenie; }
  for (const x of initialShihtovyeKarty) if (x.prikazId === p.id) x.osnovanie = `Приказ № ${p.number} от ${p.date}`;
}

// --- Подотчётники ---
// Позиции процессов — позиции операций движения материала соответствующего подотчётного лица
const pPos = (id: string, status: StatusDM): PodotchetPosition => {
  const i = initialDMItems.find(x => x.id === id)!;
  return { name: i.name, nomenkl: i.nomenkl, klass: i.klass, metal: i.metal, qty: i.qty, proba: i.proba, ligWeight: i.ligWeight, netWeight: i.netWeight, location: i.location, status };
};
const pMat = (id: string) => {
  const i = initialDMItems.find(x => x.id === id)!;
  return { name: i.name, nomenkl: i.nomenkl, weight: i.ligWeight };
};
export const initialPodotchetniki: Podotchetnik[] = [
  {
    id: "p1", name: "Нурланов Асхат Бекович", tabelNo: "ТН-001", department: "Плавильный цех", position: "Плавильщик",
    materials: [pMat("dm11"), pMat("dm12")],
    currentProcesses: [
      { id: "pr-p1-1", name: "Слитки Au 999 для монетной заготовки", vid: "Плавка", date: "19.08.2026, 09:00", positions: [pPos("dm11", "В подотчёте"), pPos("dm12", "В подотчёте")] },
    ],
    completedProcesses: [
      { id: "pr-p1-c1", name: "Химический анализ контрольной пробы Au-585", vid: "Анализ в ЛКИ", date: "16.08.2026, 10:00", completedDate: "16.08.2026, 16:30", positions: [pPos("dm16", "Закрыта")] },
    ],
  },
  {
    id: "p2", name: "Петров Сергей Владимирович", tabelNo: "ТН-002", department: "Производственный цех", position: "Ювелир",
    materials: [pMat("dm13")],
    currentProcesses: [
      { id: "pr-p2-1", name: "Памятная монета «Сакральная география» Au 999", vid: "Производство ГП", date: "18.08.2026, 14:30", positions: [pPos("dm13", "В подотчёте")] },
    ],
    completedProcesses: [],
  },
  {
    id: "p3", name: "Смирнов Константин Дмитриевич", tabelNo: "ТН-003", department: "Лаборатория", position: "Лаборант",
    materials: [],
    currentProcesses: [],
    completedProcesses: [
      { id: "pr-p3-c1", name: "Отбор пробы от слитка серебра СрА-4", vid: "Отбор пробы", date: "17.08.2026, 09:15", completedDate: "17.08.2026, 15:00", positions: [pPos("dm14", "На складе")] },
    ],
  },
  {
    id: "p4", name: "Иванова Мария Сергеевна", tabelNo: "ТН-004", department: "Гальванический цех", position: "Гальваник",
    materials: [pMat("dm5"), pMat("dm18")],
    currentProcesses: [
      { id: "pr-p4-1", name: "Серебрение заготовок медалей", vid: "Гальванопокрытие", date: "15.08.2026, 13:00", positions: [pPos("dm5", "В подотчёте"), pPos("dm18", "В подотчёте")] },
    ],
    completedProcesses: [],
  },
  {
    id: "p5", name: "Ким Александр Юрьевич", tabelNo: "ТН-005", department: "Склад ДМ", position: "Кладовщик",
    materials: [], currentProcesses: [], completedProcesses: [],
  },
  {
    id: "p6", name: "Бекова Айгуль Маратовна", tabelNo: "ТН-006", department: "ПТО", position: "Технолог",
    materials: [], currentProcesses: [], completedProcesses: [],
  },
  {
    id: "p7", name: "Жумабаев Даурен Серикович", tabelNo: "ТН-007", department: "Ювелирный цех", position: "Мастер-ювелир",
    materials: [], currentProcesses: [], completedProcesses: [],
  },
  {
    id: "p8", name: "Орынбекова Динара Кайратовна", tabelNo: "ТН-008", department: "ОТК", position: "Контролёр ОТК",
    materials: [], currentProcesses: [], completedProcesses: [],
  },
];

// --- Пользователи ---
export const initialUsers: AppUser[] = [
  { id: "u1", name: "Ковалева Елена", roles: ["Администратор"], status: "Активен", email: "e.kovaleva@kmd.kz", username: "e.kovaleva" },
  { id: "u2", name: "Нурланов Асхат Бекович", roles: ["Сотрудник склада ДМ"], status: "Активен", email: "a.nurlanov@kmd.kz", username: "a.nurlanov" },
  { id: "u3", name: "Петров Сергей Владимирович", roles: ["Сотрудник ПТО", "Технолог"], status: "Активен", email: "s.petrov@kmd.kz", username: "s.petrov" },
  { id: "u4", name: "Ким Александр Юрьевич", roles: ["Сотрудник склада ДМ"], status: "Заблокирован", email: "a.kim@kmd.kz", username: "a.kim" },
  { id: "u5", name: "Иванова Мария Сергеевна", roles: ["Технолог"], status: "Активен", email: "m.ivanova@kmd.kz", username: "m.ivanova" },
];

// --- Роли ---
export const initialRoles: Role[] = [
  { id: "r1", name: "Администратор", active: true, createdAt: "2026-01-12T09:15:00", createdBy: "Ковалева Елена" },
  { id: "r2", name: "Сотрудник склада ДМ", active: true, createdAt: "2026-01-12T09:20:00", createdBy: "Ковалева Елена" },
  { id: "r3", name: "Сотрудник ПТО", active: true, createdAt: "2026-02-03T11:40:00", createdBy: "Ковалева Елена" },
  { id: "r4", name: "Технолог", active: false, createdAt: "2026-03-18T16:05:00", createdBy: "Нурланов Асхат Бекович" },
];

// --- Логи ---
// Атрибуты позиции в журнале — как в карточке позиции склада
const logAttrs = (name: string, nomenkl: string, klass: string, code: string, qty: string, proba: string, lig: string, net: string, loc: string, status: string) => [
  { label: "Наименование", value: name }, { label: "Номенкл. №", value: nomenkl }, { label: "Класс", value: klass }, { label: "Код материала", value: code },
  { label: "Количество", value: qty }, { label: "Проба", value: proba }, { label: "Вес лигат.", value: lig }, { label: "Вес чист. Au/Ag", value: net },
  { label: "Место хранения", value: loc }, { label: "Статус", value: status },
];
// Вес чистый в журнале — «Au / Ag», г, из хим. состава
const auAgText = (chem?: ChemComposition) => `${chem?.au ?? "—"} / ${chem?.ag ?? "—"} г`;
const logItem = (i: DMItem | GPItem, status: LogItemStatus, loc = i.location, st: string = i.status): LogSnapshotItem => {
  const code = "metal" in i ? i.metal : i.code;
  const short: Record<string, string> = { "1000": "Au чистое", "2000": "Ag чистое", "4000": "Pt чистое", "0100": "ЗлМ 585", "0300": "ЗлСрМ 750-150" };
  const label = short[code] ? { code, shortName: short[code] } : undefined;
  return {
    title: `${i.nomenkl} · ${i.name}`, status,
    attrs: logAttrs(i.name, i.nomenkl, i.klass, label ? `${label.code}-${label.shortName}` : code, String(i.qty || "—"), String(i.proba || "—"),
      `${(i.ligWeight ?? 0).toFixed(2)} г`, auAgText(i.chem), loc, st),
  };
};
const itemById = (id: string) => (initialDMItems.find(x => x.id === id) ?? initialGPItems.find(x => x.id === id))!;

export const initialLogs: LogEntry[] = [
  {
    id: "l1", datetime: "17.08.2026, 09:42", user: "Ковалева Е.", section: "Склады", type: "Создание",
    description: "Оформлен приходный ордер ПО-0341 на 3 позиции ДМ",
    before: [],
    after: [logItem(itemById("dm2"), "Новая"), logItem(itemById("dm6"), "Новая"), logItem(itemById("dm14"), "Новая", L(1, 2), "На складе")],
  },
  {
    id: "l2", datetime: "19.08.2026, 09:15", user: "Нурланов А.Б.", section: "Склады", type: "Изменение",
    description: "Изменено место хранения позиции 5015371",
    before: [logItem(itemById("dm1"), "Изменена", L(2, 1), "На складе")],
    after: [logItem(itemById("dm1"), "Изменена", L(1, 1), "На складе")],
  },
  {
    id: "l3", datetime: "18.08.2026, 16:30", user: "Петров С.В.", section: "Складские операции", type: "Создание",
    description: "Создана накладная НП-0118 на приём готовой продукции",
    before: [],
    after: [logItem(itemById("gp1"), "Новая")],
  },
  {
    id: "l4", datetime: "19.08.2026, 14:10", user: "Ковалева Е.", section: "Шихтовые карты", type: "Изменение",
    description: "Оформлена шихтовая карта, плавка № 47",
    before: [{ title: "Плавка № 47 · Шихтовая карта", status: "Изменена", attrs: [
      { label: "Наименование", value: "Шихта СрМ 92,5 (монеты коллекционные)" }, { label: "Номер плавки", value: "47" }, { label: "Статус", value: "На редактировании" },
    ] }],
    after: [{ title: "Плавка № 47 · Шихтовая карта", status: "Изменена", attrs: [
      { label: "Наименование", value: "Шихта СрМ 92,5 (монеты коллекционные)" }, { label: "Номер плавки", value: "47" }, { label: "Статус", value: "Готово для плавки" },
    ] }],
  },
  {
    id: "l5", datetime: "15.08.2026, 11:20", user: "Иванова М.С.", section: "Движение материала", type: "Создание",
    description: "Создана операция 1230 (Гальванопокрытие)",
    before: [],
    after: [{ title: "1230 · Операция движения материала", status: "Новая", attrs: [
      { label: "Тип операции", value: "Выдача" }, { label: "Вид операции", value: "Гальванопокрытие" }, { label: "Тип документа", value: "Маршрутный лист" },
      { label: "Подотчётное лицо", value: "Иванова Мария Сергеевна" }, { label: "Статус", value: "В работе" },
    ] }],
  },
  {
    id: "l6", datetime: "16.08.2026, 15:45", user: "Ким А.Ю.", section: "Склады", type: "Удаление",
    description: "Удалена позиция 5015320 (ошибочный ввод)",
    before: [{ title: "5015320 · Браслет серебряный", status: "Удалена", attrs: logAttrs("Браслет серебряный", "5015320", "Готовая продукция", "2000-Ag чистое", "36", "925", "432.00 г", "— / 399.60 г", L(3, 1), "На складе") }],
    after: [],
  },
  {
    id: "l7", datetime: "16.08.2026, 16:30", user: "Нурланов А.Б.", section: "Движение материала", type: "Изменение",
    description: "Завершена операция 1231 (Анализ в ЛКИ)",
    before: [logItem(itemById("dm16"), "Исчезла", "-", "В подотчёте")],
    after: [logItem(itemById("dm17"), "Новая")],
  },
  {
    id: "l8", datetime: "14.08.2026, 13:25", user: "Ковалева Е.", section: "Администрирование", type: "Создание",
    description: "Добавлен новый пользователь m.ivanova",
    before: [],
    after: [{ title: "m.ivanova · Иванова Мария Сергеевна", status: "Новая", attrs: [
      { label: "ФИО", value: "Иванова Мария Сергеевна" }, { label: "Логин", value: "m.ivanova" }, { label: "Роль", value: "Технолог" }, { label: "Email", value: "m.ivanova@kmd.kz" }, { label: "Статус", value: "Активен" },
    ] }],
  },
  {
    id: "l9", datetime: "12.08.2026, 10:05", user: "Петров С.В.", section: "Склады", type: "Изменение",
    description: "Объединены позиции 5015350 и 5015351 в новую позицию 5015352",
    before: [
      { title: "5015350 · Слиток золота ЗлБ-2", status: "Объединена", attrs: logAttrs("Слиток золота ЗлБ-2", "5015350", "Слиток", "1000-Au чистое", "1", "999", "300.00 г", "299.70 / — г", L(3, 1), "На складе") },
      { title: "5015351 · Слиток золота ЗлБ-3", status: "Объединена", attrs: logAttrs("Слиток золота ЗлБ-3", "5015351", "Слиток", "1000-Au чистое", "1", "999", "200.00 г", "199.80 / — г", L(3, 1), "На складе") },
    ],
    after: [{ title: "5015352 · Слиток золота ЗлБ-2/3", status: "Новая", attrs: logAttrs("Слиток золота ЗлБ-2/3", "5015352", "Слиток", "1000-Au чистое", "2", "999", "500.00 г", "499.50 / — г", L(3, 1), "На складе") }],
  },
  {
    id: "l10", datetime: "10.08.2026, 08:30", user: "Ким А.Ю.", section: "Шихтовые карты", type: "Изменение",
    description: "Слиток 5015355 переплавлен в стружку 5015356 по шихтовой карте П-2026-0087",
    before: [{ title: "5015355 · Слиток золота ЗлВ-1", status: "Преобразована", attrs: logAttrs("Слиток золота ЗлВ-1", "5015355", "Слиток", "0100-ЗлМ 585", "1", "585", "410.00 г", "239.85 / — г", L(2, 1), "На складе") }],
    after: [{ title: "5015356 · Стружка золотая ЗлВ-1", status: "Преобразована", attrs: logAttrs("Стружка золотая ЗлВ-1", "5015356", "Стружка", "0100-ЗлМ 585", "1", "585", "405.00 г", "236.93 / — г", L(2, 1), "На складе") }],
  },
];

// --- Позиции операций движения материала ---
// Позиции операции (сохраняются с операцией)
export const opVydacha = (o: Operation) => o.vydachaPos ?? [];
export const opVozvrat = (o: Operation) => o.vozvratPos ?? [];
export const opLosses = (o: Operation) => o.losses ?? [];

// Суммарные веса операции, г: выдано / возвращено / списано
export function opWeights(o: Operation) {
  const sum = (xs: number[]) => xs.reduce((a, v) => a + v, 0);
  return {
    vydacha: sum(opVydacha(o).map(p => p.ves)),
    vozvrat: sum(opVozvrat(o).map(p => p.ves)),
    spisanie: sum(opLosses(o).map(lossWeight)),
  };
}

// --- Справочники ---
// Запись справочника; position — должность (только у справочника «Подотчётные лица»)
// chemPct — справочник «Типы доп. материалов шихты»: хим. состав по умолчанию, % (id элемента → %)
export interface SpravItem { code: string; value: string; status: string; position?: string; chemPct?: Record<string, string> }
export interface SpravDict { count: number; items: SpravItem[] }
const spravData = {
  "Единицы измерения": {
    count: 6,
    items: [
      { code: "г", value: "Грамм", status: "Активно" },
      { code: "кг", value: "Килограмм", status: "Активно" },
      { code: "шт", value: "Штука", status: "Активно" },
      { code: "тр.оз.", value: "Тройская унция", status: "Активно" },
      { code: "л", value: "Литр", status: "Активно" },
      { code: "мл", value: "Миллилитр", status: "Активно" },
    ]
  },
  "Типы документов приёмки": {
    count: 5,
    items: [
      { code: "ПО", value: "Приходный ордер", status: "Активно" },
      { code: "НП", value: "Накладная", status: "Активно" },
      { code: "АКТ", value: "Акт", status: "Активно" },
      { code: "ТР", value: "Требование", status: "Активно" },
      { code: "ВС", value: "Возврат СГП №2", status: "Активно" },
    ]
  },
  "Типы документов отгрузки": {
    count: 2,
    items: [
      { code: "НО-ДМ", value: "Накладная на отгрузку ДМ", status: "Активно" },
      { code: "НП-ГП", value: "Накладная на передачу ГП", status: "Активно" },
    ]
  },
  "Типы документов движения материала": {
    count: 9,
    items: [
      { code: "ДВ", value: "Движение материала", status: "Активно" },
      { code: "ЗН", value: "Заказ-наряд", status: "Активно" },
      { code: "АС", value: "Акт списания", status: "Активно" },
      { code: "МСЛ", value: "Маршрутный лист", status: "Активно" },
      { code: "ИНВ", value: "Инвентаризационная опись", status: "Активно" },
      { code: "ШК", value: "Шихтовая карта", status: "Активно" },
      { code: "ПР", value: "Приказ", status: "Активно" },
      { code: "НЛКИ", value: "Накладная в ЛКИ", status: "Активно" },
      { code: "НВ-ДМ", value: "Накладная на выдачу ДМ", status: "Активно" },
    ]
  },
  // Единый справочник контрагентов: отправители приходного ордера и накладной, заказчик требования,
  // получатели накладных на отгрузку / передачу
  "Заказчики / Организации": {
    count: 7,
    items: [
      { code: "ОРГ-001", value: "АО «МонетаДМ»", status: "Активно" },
      { code: "ОРГ-002", value: "ОО «АурумПоставка»", status: "Активно" },
      { code: "ОРГ-003", value: "АО «Металл Инвест»", status: "Активно" },
      { code: "ОРГ-004", value: "ТД «Золото Казахстана»", status: "Активно" },
      { code: "ОРГ-005", value: "ОО «СереброТрейд»", status: "Активно" },
      { code: "ОРГ-006", value: "Национальный банк", status: "Активно" },
      { code: "ОРГ-007", value: "Монетный двор", status: "Активно" },
    ]
  },
  // Подотчётные лица: код — табельный №, значение — ФИО, position — должность.
  // Источник реестра раздела «Подотчётные лица» (баланс и процессы — initialPodotchetniki, связь по табельному №)
  "Подотчётные лица": {
    count: 8,
    items: [
      { code: "ТН-001", value: "Нурланов Асхат Бекович", position: "Плавильщик", status: "Активно" },
      { code: "ТН-002", value: "Петров Сергей Владимирович", position: "Ювелир", status: "Активно" },
      { code: "ТН-003", value: "Смирнов Константин Дмитриевич", position: "Лаборант", status: "Активно" },
      { code: "ТН-004", value: "Иванова Мария Сергеевна", position: "Гальваник", status: "Активно" },
      { code: "ТН-005", value: "Ким Александр Юрьевич", position: "Кладовщик", status: "Активно" },
      { code: "ТН-006", value: "Бекова Айгуль Маратовна", position: "Технолог", status: "Активно" },
      { code: "ТН-007", value: "Жумабаев Даурен Серикович", position: "Мастер-ювелир", status: "Активно" },
      { code: "ТН-008", value: "Орынбекова Динара Кайратовна", position: "Контролёр ОТК", status: "Активно" },
    ]
  },
  "Типы операций": {
    count: 3,
    items: [
      { code: "ТО-01", value: "Выдача", status: "Активно" },
      { code: "ТО-02", value: "Возврат", status: "Активно" },
      { code: "ТО-03", value: "Выдача-Возврат", status: "Активно" },
    ]
  },
  "Виды операций": {
    count: 6,
    items: [
      { code: "ВО-01", value: "Отбор пробы", status: "Активно" },
      { code: "ВО-02", value: "Анализ в ЛКИ", status: "Активно" },
      { code: "ВО-03", value: "Плавка", status: "Активно" },
      { code: "ВО-04", value: "Гальванопокрытие", status: "Активно" },
      { code: "ВО-05", value: "Производство ГП", status: "Активно" },
      { code: "ВО-06", value: "НИОКР", status: "Активно" },
    ]
  },
  "Склады": {
    count: 3,
    items: [
      { code: "СДМ1", value: "СДМ №1", status: "Активно" },
      { code: "СДМ2", value: "СДМ №2", status: "Активно" },
      { code: "СГП2", value: "СГП №2", status: "Активно" },
    ]
  },
  "Технологические операции": {
    count: 19,
    items: [
      { code: "ТХ-01", value: "Плавка драгоценных металлов", status: "Активно" },
      { code: "ТХ-02", value: "Плавка сплавов драгоценных металлов", status: "Активно" },
      { code: "ТХ-03", value: "Фрезерование", status: "Активно" },
      { code: "ТХ-04", value: "Прокат, отжиг, травление", status: "Активно" },
      { code: "ТХ-05", value: "Вырубка и обрубка", status: "Активно" },
      { code: "ТХ-06", value: "Чеканка", status: "Активно" },
      { code: "ТХ-07", value: "Слесарная (опиловка, снятие заусенцев, стружки, проточка)", status: "Активно" },
      { code: "ТХ-08", value: "Полирование", status: "Активно" },
      { code: "ТХ-09", value: "Галтовка", status: "Активно" },
      { code: "ТХ-10", value: "Приготовление электролита золочения", status: "Активно" },
      { code: "ТХ-11", value: "Золочение", status: "Активно" },
      { code: "ТХ-12", value: "Удаление золотого покрытия", status: "Активно" },
      { code: "ТХ-13", value: "Оксидирование", status: "Активно" },
      { code: "ТХ-14", value: "Плавка отходов драгоценных металлов и сплавов", status: "Активно" },
      { code: "ТХ-15", value: "Литье по выплавляемым моделям", status: "Активно" },
      { code: "ТХ-16", value: "Вакуумное ионно-плазменное напыление", status: "Активно" },
      { code: "ТХ-17", value: "Определение хлористого серебра и извлечение его из отходов", status: "Активно" },
      { code: "ТХ-18", value: "Извлечение драгоценных металлов из отходов (растворов, порошков, шлифов, шламов)", status: "Активно" },
      { code: "ТХ-19", value: "Проведение входного контроля стандартных слитков", status: "Активно" },
    ]
  },
  // Код — номер строки справочника
  "Пробы": {
    count: 15,
    items: ["999.9", "999", "995", "958", "925", "916", "900", "875", "850", "800", "750", "585", "583", "500", "375"]
      .map((value, i) => ({ code: String(i + 1), value, status: "Активно" })),
  },
  // Код — номер строки справочника
  // Назначение слитков (шапка шихтовой карты); мин. доля аффинированного металла — bullionAffinage
  "Назначение слитков": {
    count: 6,
    items: [
      { code: "НС-01", value: "Монеты коллекционные (пруф, пруф-лайк)", status: "Активно" },
      { code: "НС-02", value: "Инвестиционные монеты", status: "Активно" },
      { code: "НС-03", value: "Столовое серебро", status: "Активно" },
      { code: "НС-04", value: "Государственные награды", status: "Активно" },
      { code: "НС-05", value: "Медально-значковая продукция", status: "Активно" },
      { code: "НС-06", value: "Сувенирная продукция", status: "Активно" },
    ]
  },
  // Типы доп. материалов шихтовой карты: по коду записи определяется вид строки (см. DOP_TYPE_*), chemPct — хим. состав
  // по умолчанию, % (подставляется в окно доп. материала; граммы — от введённого лигат. веса)
  "Типы доп. материалов шихты": {
    count: 3,
    items: <SpravItem[]>[
      { code: "CUP", value: "Лигатура Cu-P (Фосфор 9,44%)", status: "Активно", chemPct: { cu: "90.56", p: "9.44" } },
      { code: "MO", value: "Медь МО", status: "Активно", chemPct: { cu: "100.00" } },
      { code: "PR", value: "Прочее", status: "Активно" },
    ]
  },
  "Тип списания": {
    count: 2,
    items: [
      { code: "1", value: "Потеря", status: "Активно" },
      { code: "2", value: "Прирост", status: "Активно" },
    ]
  },
};
export const spravochniki: Record<keyof typeof spravData, SpravDict> = spravData;

// Подотчётные лица раздела «Подотчётные лица»: записи справочника «Подотчётные лица» (ФИО, табельный №, должность)
// + баланс и процессы по табельному №. В реестре — активные записи и неактивные, у которых есть позиции в балансе.
export type PodotchetnoeLico = Podotchetnik & { status: string };
export function podotchetnyeLica(state: Podotchetnik[]): PodotchetnoeLico[] {
  return spravochniki["Подотчётные лица"].items
    .map(it => {
      const p = state.find(x => x.tabelNo === it.code);
      return {
        id: p?.id ?? it.code, department: p?.department ?? "",
        materials: p?.materials ?? [], currentProcesses: p?.currentProcesses ?? [], completedProcesses: p?.completedProcesses ?? [],
        name: it.value, tabelNo: it.code, position: it.position ?? "", status: it.status,
      };
    })
    .filter(p => p.status === "Активно" || p.materials.length > 0);
}

// Активные значения справочника — источник вариантов для полей выбора на формах.
export function spravValues(name: keyof typeof spravochniki): string[] {
  return spravochniki[name].items.filter(i => i.status === "Активно").map(i => i.value);
}

// --- Назначение слитков: минимальная доля аффинированного металла в шихте, % ---
// Ключ — код записи справочника «Назначение слитков»; пусто — правило не установлено.
export const bullionAffinage: Record<string, string> = {
  "НС-01": "50",
  "НС-02": "10",
  "НС-03": "",
  "НС-04": "10",
  "НС-05": "10",
  "НС-06": "10",
};

// Мин. доля аффинажа по значению назначения слитков (undefined — правило не установлено)
export function minAffinageOf(naznachenie: string | undefined): number | undefined {
  const code = spravochniki["Назначение слитков"].items.find(i => i.value === naznachenie)?.code;
  const v = parseFloat((code ? bullionAffinage[code] : "")?.replace(",", ".") ?? "");
  return Number.isFinite(v) ? v : undefined;
}

// Коды записей справочника «Типы доп. материалов шихты»: лигатура Cu-P (проверка фосфора по ГОСТ, суммирование по % P),
// медь МО; остальные типы — «прочее». Состав строки любого типа — граммы / % элементов (по умолчанию — chemPct типа)
export const DOP_TYPE_CUP = "CUP";
export const DOP_TYPE_MED_MO = "MO";
export const DOP_DICT = "Типы доп. материалов шихты";

// Хим. состав типа доп. материала по умолчанию, % (пусто — у типа состав не задан, напр. «Прочее»)
export const dopDefaultPct = (type: string): Record<string, string> =>
  ({ ...(spravochniki[DOP_DICT].items.find(i => i.value === type)?.chemPct ?? {}) });

// Назначение, при котором в шихту не допускается стружка
// Связь по коду записи справочника «Назначение слитков» (значение записи можно переименовать)
export const NAZN_PROOF_CODE = "НС-01";
export const isProofNazn = (naznachenie: string | undefined) =>
  !!naznachenie && spravochniki["Назначение слитков"].items.find(i => i.value === naznachenie)?.code === NAZN_PROOF_CODE;
export const STRUZHKA_KLASS = "Стружка";

// --- Марки сплавов ---
// Основа марки — металл, по которому подбирается состав; диапазоны элементов — норма, с которой сверяется шихта.
// Основа — краткое наименование элемента справочника «Химический состав». Списки для полей «Основа», «Остальное»,
// «Основа» — элементы «Отображать в ДМ» (showDm); «Остальное» и поля примесей — «Отображать в ШК» (showShk);
// элемент диапазона — «Отображать в ШК» или «Отображать в ДМ».
// Примеси марки выводятся колонками «Содержание в чистоте, г» шихтовой карты, если есть в материалах (shkColumns)
export type AlloyBase = string;

export interface AlloyRange {
  element: string;
  // Мин / макс, % — одно из значений может быть пустым
  min?: number;
  max?: number;
}

export interface AlloyGrade {
  createdAt?: string;
  createdBy?: string;
  id: string;
  name: string;
  // Коды материала — значения справочника «Коды материалов» (несколько)
  materialCodes?: string[];
  base: AlloyBase;
  // Нормативный документ
  nd: string;
  ranges: AlloyRange[];
  // Элемент-остаток марки: в шихтовой карте его доля и норма выводятся числом (норма — расчётная, см. restNorm)
  rest?: string;
  // Примеси, не более, %: fe / sb / bi / pb и всего
  impurities: Record<string, number | undefined>;
  // Допускается отклонение — оформление карты, не соответствующей марке, с примечанием
  allowDeviation: boolean;
  status: "Активно" | "Неактивно";
}

const ag = (min?: number, max?: number): AlloyRange => ({ element: "ag", min, max });
const au = (min?: number, max?: number): AlloyRange => ({ element: "au", min, max });
const cu = (min?: number, max?: number): AlloyRange => ({ element: "cu", min, max });
const grade = (id: string, name: string, base: AlloyBase, nd: string, ranges: AlloyRange[], rest?: string, extra: Partial<AlloyGrade> = {}): AlloyGrade =>
  ({ id, name, base, nd, ranges, rest, impurities: {}, allowDeviation: false, status: "Активно", ...extra });

// Код для расчёта оборота по марке: OBOROT_CODE, если он среди кодов марки, иначе первый код
export const gradeOborotCode = (g: Pick<AlloyGrade, "materialCodes"> | undefined) =>
  g?.materialCodes?.includes(OBOROT_CODE) ? OBOROT_CODE : g?.materialCodes?.[0];

// Примеси марок (не более, %) — демо-значения по ГОСТ 6836-2002 / 6835-2002 / 30649-99; элементы — из справочника
// «Химический состав» (любые, не только с признаком «Отображать в ШК»), total — «Примеси, всего»
const IMP_AG_9999 = { fe: 0.004, pb: 0.002, sb: 0.001, bi: 0.001, total: 0.01 };
const IMP_AG_999 = { fe: 0.035, pb: 0.005, sb: 0.002, bi: 0.002, total: 0.1 };
const IMP_AGM = { fe: 0.13, pb: 0.005, sb: 0.002, bi: 0.002, total: 0.15 };
const IMP_AU = { fe: 0.15, pb: 0.01, sb: 0.005, bi: 0.005, total: 0.17 };

export const initialAlloyGrades: AlloyGrade[] = [
  grade("ag-9999", "Ср 99,99", "Ag", "ГОСТ 6836-2002", [ag(99.99)], undefined, { materialCodes: ["2000"], impurities: IMP_AG_9999 }),
  grade("ag-999", "Ср 99,9", "Ag", "ГОСТ 6836-2002", [ag(99.9)], undefined, { materialCodes: ["2000"], impurities: IMP_AG_999 }),
  grade("agm-925", "СрМ 92,5", "Ag", "ГОСТ 6836-2002", [ag(92.2, 92.8)], "cu", {
    materialCodes: ["0925"],
    impurities: { pb: 0.004, fe: 0.1, sb: 0.002, bi: 0.002, total: 0.11 },
  }),
  grade("agm-80", "СрМ 80", "Ag", "ГОСТ 6836-2002", [ag(79.7, 80.3)], "cu", { impurities: IMP_AGM }),
  grade("aum-583", "ЗлМ 58,3", "Au", "ГОСТ 6835-2002", [au(58.0, 58.6), cu(41.4, 42.0)], undefined, { impurities: IMP_AU }),
  grade("aum-916", "ЗлМ 91,6", "Au", "ГОСТ 6835-2002", [au(91.3, 91.9), cu(8.1, 8.7)], undefined, { impurities: IMP_AU }),
  grade("auagm-585-80", "ЗлСрМ 585-80", "Au", "ГОСТ 30649-99", [au(58.5, 59.0), ag(7.5, 8.5)], "cu", { materialCodes: ["0500"], impurities: IMP_AU }),
  grade("auagm-375-160", "ЗлСрМ 375-160", "Au", "ГОСТ 30649-99", [au(37.5, 38.0), ag(15.5, 16.5)], "cu", { impurities: IMP_AU }),
  grade("auagm-750-150", "ЗлСрМ 750-150", "Au", "ГОСТ 30649-99", [au(75.0, 75.5), ag(14.5, 15.5)], "cu", { materialCodes: ["0300"], impurities: IMP_AU }),
  // Моковая запись для проверки флага «Допускается отклонение»; нормы уточняются
  grade("psr-45", "ПСр 45", "Ag", "ГОСТ 19738", [ag(44.5, 45.5)], undefined, { allowDeviation: true }),
];

// --- Нормативы потерь драгоценных металлов по технологическим операциям ---
// Ключ — код записи справочника «Технологические операции». unit — база расчёта норматива,
// au / ag — допустимые потери, % (пусто — для металла норматив не установлен).
// Значение может быть составным (полирование серебра: «30,00/3,00» — к массе съёма / к массе заготовки).
export interface TechOpLossNorm { unit: string; au: string; ag: string }

export const techOpLossNorms: Record<string, TechOpLossNorm> = {
  "ТХ-01": { unit: "% к массе навески", au: "0,054", ag: "0,054" },
  "ТХ-02": { unit: "% к массе навески", au: "0,060", ag: "0,080" },
  "ТХ-03": { unit: "% от массы стружки", au: "0,072", ag: "0,080" },
  "ТХ-04": { unit: "% от массы слитка", au: "0,048", ag: "0,048" },
  "ТХ-05": { unit: "% от массы заготовки", au: "0,009", ag: "0,008" },
  "ТХ-06": { unit: "% от массы заготовки", au: "0,0005", ag: "0,0020" },
  "ТХ-07": { unit: "% от массы стружки", au: "6,500", ag: "7,500" },
  "ТХ-08": { unit: "% к массе съёма / к массе заготовки", au: "", ag: "30,00/3,00" },
  "ТХ-09": { unit: "% к массе заготовки после операции", au: "0,020", ag: "0,020" },
  "ТХ-10": { unit: "% к массе навески", au: "1,000", ag: "" },
  "ТХ-11": { unit: "% к массе осаждённого металла", au: "4,400", ag: "" },
  "ТХ-12": { unit: "% к массе покрытия", au: "4,000", ag: "" },
  "ТХ-13": { unit: "% к массе после операции", au: "", ag: "0,120" },
  "ТХ-14": { unit: "% к массе до операции", au: "0,600", ag: "0,900" },
  "ТХ-15": { unit: "% к массе до операции", au: "0,350", ag: "0,400" },
  "ТХ-16": { unit: "% к массе напылённого металла на изделие", au: "13,00", ag: "18,00" },
  "ТХ-17": { unit: "% к массе навески", au: "", ag: "8,00" },
  "ТХ-18": { unit: "% к массе навески", au: "4,000", ag: "4,00" },
  "ТХ-19": { unit: "% от (съёма металла) массы стружки", au: "1,051", ag: "1,2" },
};

// Норматив потерь операции (по наименованию из справочника) для металла: Au — золото, Ag — серебро.
// undefined — операция не найдена или норматив для металла не установлен.
export function techOpLossNorm(opName: string, metal: Metal): { unit: string; value: string } | undefined {
  const code = spravochniki["Технологические операции"].items.find(i => i.value === opName)?.code;
  const norm = code ? techOpLossNorms[code] : undefined;
  const value = metal === "Au" ? norm?.au : metal === "Ag" ? norm?.ag : undefined;
  return norm && value ? { unit: norm.unit, value } : undefined;
}

// --- Справочники статусов ---
// Каждый статус: наименование и цвет. Цвет определяет вид бейджа статуса во всех разделах.
export type StatusColor = "green" | "blue" | "yellow" | "orange" | "red" | "purple" | "gray";
export const STATUS_COLORS: { value: StatusColor; label: string }[] = [
  { value: "green", label: "Зелёный" },
  { value: "blue", label: "Синий" },
  { value: "yellow", label: "Жёлтый" },
  { value: "orange", label: "Оранжевый" },
  { value: "red", label: "Красный" },
  { value: "purple", label: "Фиолетовый" },
  { value: "gray", label: "Серый" },
];

export interface StatusItem { id: string; name: string; color: StatusColor }
// group — ключ справочника, по которому бейдж ищет цвет статуса
export type StatusGroup =
  | "pozicii" | "dokumenty" | "operacii" | "shihta"
  | "gost" | "podotchet" | "polzovateli" | "zhurnal" | "mesta-hraneniya" | "zapisi-spravochnikov";
export interface StatusDict {
  group: StatusGroup;
  name: string;
  // Разделы, где используются статусы справочника
  sections: string;
  items: StatusItem[];
}

const st = (group: string, list: [string, StatusColor][]): StatusItem[] =>
  list.map(([name, color], i) => ({ id: `${group}-${i + 1}`, name, color }));

export const initialStatusDicts: StatusDict[] = [
  { group: "pozicii", name: "Статусы позиций", sections: "Склады ДМ и ГП, Движение материала, Подотчётники, Шихтовые карты",
    items: st("pozicii", [["На складе", "green"], ["Резерв", "yellow"], ["В подотчёте", "blue"], ["Закрыта", "gray"]]) },
  { group: "dokumenty", name: "Статусы складских документов", sections: "Складские операции (приход, выдача)",
    items: st("dokumenty", [["В работе", "yellow"], ["Оформлено", "green"]]) },
  { group: "operacii", name: "Статусы операций движения материала", sections: "Движение материала",
    items: st("operacii", [["В работе", "blue"], ["Завершено", "green"]]) },
  { group: "shihta", name: "Статусы шихтовых карт", sections: "Шихтовые карты, Движение материала (выдача по шихтовой карте)",
    items: st("shihta", [["На редактировании", "blue"], ["Готово для Требования", "orange"], ["Готово для плавки", "green"], ["Выполнена", "gray"]]) },
  { group: "gost", name: "Статусы соответствия ГОСТ", sections: "Шихтовые карты, Отчётность",
    items: st("gost", [["Соответствует", "green"], ["Не соответствует", "red"]]) },
  { group: "podotchet", name: "Статусы подотчётника", sections: "Подотчётники",
    items: st("podotchet", [["В работе", "yellow"]]) },
  { group: "polzovateli", name: "Статусы пользователей", sections: "Администрирование",
    items: st("polzovateli", [["Активен", "green"], ["Заблокирован", "red"]]) },
  { group: "zhurnal", name: "Статусы позиций в журнале событий", sections: "Логирование",
    items: st("zhurnal", [["Новая", "green"], ["Изменена", "blue"], ["Без изменений", "green"], ["Удалена", "red"], ["Объединена", "purple"], ["Преобразована", "purple"], ["Исчезла", "red"]]) },
  { group: "mesta-hraneniya", name: "Статусы мест хранения", sections: "Справочники → Места хранения",
    items: st("mesta-hraneniya", [["Доступно", "green"], ["Заблокировано", "red"]]) },
  { group: "zapisi-spravochnikov", name: "Статусы записей справочников", sections: "Справочники",
    items: st("zapisi-spravochnikov", [["Активно", "green"], ["Неактивно", "gray"]]) },
];

// Тип документа, единственно допустимый для вида операции «Анализ в ЛКИ».
export const DOC_TYPE_LKI = "Накладная в ЛКИ";
// Вид операции «НИОКР» — только тип «Выдача» и только «Накладная на выдачу ДМ».
export const DOC_TYPE_NIOKR = "Накладная на выдачу ДМ";

// --- Коды материалов ---
export interface MaterialCode {
  code: string;
  name: string;
  shortName: string;
  // Процентное содержание элементов сплава: id элемента справочника «Химический состав» → %
  // (ЗлСрМ 750-125 → Au 75, Ag 12,5, остальное Cu 12,5). По нему рассчитывается хим. состав позиций (data/chem.ts)
  composition?: Record<string, number>;
  // Основной металл в сплаве — id элемента состава (значение > 0): к нему относится проба при создании позиции
  // (содержание основного металла = Проба / 10 %, остаток — Cu; data/chem.ts: mainElementOf, applyProba)
  mainElement?: string;
  // Предельный оборот (целое > 0): null / не задан — код не участвует в расчётах оборота
  oborotLimit?: number | null;
}

export const initialMaterialCodes: MaterialCode[] = [
  { code: "2000", name: "Серебро чистое", shortName: "Ag чистое", composition: CODE_COMPOSITION["2000"] },
  { code: "3000", name: "Палладий чистый", shortName: "Pd чистый", composition: CODE_COMPOSITION["3000"] },
  { code: "1000", name: "Золото чистое", shortName: "Au чистое", composition: CODE_COMPOSITION["1000"] },
  { code: "0200", name: "Сплав ЗлСрПд 585-250-165", shortName: "ЗлСрПд 585-250-165", composition: CODE_COMPOSITION["0200"] },
  { code: "0300", name: "Сплав ЗлСрМ 750-150", shortName: "ЗлСрМ 750-150", composition: CODE_COMPOSITION["0300"] },
  { code: "0400", name: "Сплав ЗлСрМ 750-125", shortName: "ЗлСрМ 750-125", composition: CODE_COMPOSITION["0400"] },
  { code: "0500", name: "Сплав ЗлСрМ 585-80", shortName: "ЗлСрМ 585-80", composition: CODE_COMPOSITION["0500"] },
  { code: "0100", name: "Сплав ЗлМ 585", shortName: "ЗлМ 585", composition: CODE_COMPOSITION["0100"] },
  { code: "0600", name: "Сплав AuAg", shortName: "AuAg", composition: CODE_COMPOSITION["0600"] },
  { code: "4000", name: "Платина чистое", shortName: "Pt чистое", composition: CODE_COMPOSITION["4000"] },
  { code: "0700", name: "Сплав ЗлСрПдМ 375-100-38", shortName: "ЗлСрПдМ 375-100-38", composition: CODE_COMPOSITION["0700"] },
  { code: "0800", name: "Сплав ЗлСрМ 950", shortName: "ЗлСрМ 950", composition: CODE_COMPOSITION["0800"] },
  { code: "0120", name: "Сигнальные образцы золота", shortName: "Сигн. образцы Au", composition: CODE_COMPOSITION["0120"] },
  { code: "8000", name: "Сплав ЗлСрМ 375-20", shortName: "ЗлСрМ 375-20", composition: CODE_COMPOSITION["8000"] },
  { code: "7000", name: "Сплав ЗлСрМ 375-100", shortName: "ЗлСрМ 375-100", composition: CODE_COMPOSITION["7000"] },
  { code: "0050", name: "Бриллиантовые вставки", shortName: "Брилл. вставки" },
  { oborotLimit: 5, code: "0925", name: "Сплав СрМ 925", shortName: "СрМ 925", composition: CODE_COMPOSITION["0925"] },
];
// Основной металл кодов (демо): по краткому наименованию (Au / Ag / Pt / Pd …), иначе — первый элемент состава
for (const c of initialMaterialCodes) {
  if (c.mainElement || !c.composition) continue;
  const prefix = c.shortName.slice(0, 2).toLowerCase();
  c.mainElement = ["au", "ag", "pt", "pd"].includes(prefix) && (c.composition[prefix] ?? 0) > 0 ? prefix : Object.keys(c.composition)[0];
}

// --- Классы материалов ---
export interface MaterialClass {
  code: string;
  name: string;
}

export const initialMaterialClasses: MaterialClass[] = [
  { code: "Сл", name: "Слиток" },
  { code: "Гр", name: "Гранулы" },
  { code: "Пдк", name: "Подкат" },
  { code: "Пл", name: "Пластина" },
  { code: "Прв", name: "Проволока" },
  { code: "Крт", name: "Карточка" },
  { code: "Прп", name: "Припой" },
  { code: "ОП", name: "Основная проба" },
  { code: "КП", name: "Контрольная проба" },
  { code: "ПФ", name: "Полуфабрикат" },
  { code: "ПФЗ", name: "Полуфабрикат заготовки" },
  { code: "Кмп", name: "Комплектующие" },
  { code: "НПЗ", name: "НП заготовки" },
  { code: "НПЧ", name: "НП чеканки" },
  { code: "НП", name: "НП прочее" },
  { code: "ГП", name: "Готовая продукция" },
  { code: "ОЭ", name: "Образец-эталон" },
  { code: "Плт", name: "Палитра (образцы)" },
  { code: "ПФЛ", name: "Перфолента" },
  { code: "Стр", name: "Стружка" },
  { code: "Отх", name: "Отходы" },
  { code: "ХК", name: "Хвост-козёл" },
  { code: "Крл", name: "Королёк" },
  { code: "Шл", name: "Шлам" },
  { code: "ХлС", name: "Хлорид серебра" },
  { code: "Скр", name: "Скрап" },
  { code: "ОШ", name: "Остатки шихты" },
  { code: "Эл", name: "Электролит" },
  { code: "ДК", name: "Драгоценные камни" },
];

// --- Места хранения (Склад → Сейф → Полка; склад — из справочника «Склады») ---
export interface StorageLocation {
  // Кто и когда создал запись (колонка «Дата, время - Пользователь» в реестрах)
  createdAt?: string;
  createdBy?: string;
  id: string;
  sklad: string;
  seyfNum: string;
  polkaNum: string;
  available: boolean;
}

// Место хранения — Склад → Сейф № → Полка № (полка — конечное место хранения, без кодов ячеек).
// У обоих складов одинаковая сетка: Сейф №1–4, на каждом сейфе Полка 1–4.
const SEYFS = ["1", "2", "3", "4"];
const POLKAS = ["1", "2", "3", "4"];
export const initialStorageLocations: StorageLocation[] = [SDM1, SDM2].flatMap(sklad =>
  SEYFS.flatMap(seyfNum => POLKAS.map(polkaNum => ({
    id: `sl-${sklad === SDM1 ? 1 : 2}-${seyfNum}-${polkaNum}`, sklad, seyfNum, polkaNum, available: true,
  }))));

// Класс, по которому позиция относится к складу ГП; все остальные классы — склад ДМ.
export const GP_KLASS = "Готовая продукция";
export const isGPKlass = (klass: string) => klass === GP_KLASS;

// --- Химический состав (справочник элементов) ---
// Блоки «Химический состав» строятся по этому справочнику: в формах позиций ДМ — элементы
// с признаком «Отображать в ДМ», в шихтовых картах — с признаком «Отображать в ШК».
export interface ChemElement {
  id: string;
  name: string;
  shortName: string;
  showDm: boolean;
  showShk: boolean;
}

// Значения химического состава позиции, г: id элемента → масса («-» или пусто — нет данных)
export type ChemComposition = Record<string, string>;

export const initialChemElements: ChemElement[] = [
  { id: "au", name: "Золото", shortName: "Au", showDm: true, showShk: false },
  { id: "ag", name: "Серебро", shortName: "Ag", showDm: true, showShk: false },
  { id: "pd", name: "Палладий", shortName: "Pd", showDm: true, showShk: true },
  { id: "rh", name: "Родий", shortName: "Rh", showDm: false, showShk: false },
  { id: "pt", name: "Платина", shortName: "Pt", showDm: true, showShk: false },
  { id: "ir", name: "Иридий", shortName: "Ir", showDm: false, showShk: false },
  { id: "cu", name: "Медь", shortName: "Cu", showDm: true, showShk: true },
  { id: "p", name: "Фосфор", shortName: "P", showDm: false, showShk: true },
  { id: "fe", name: "Железо", shortName: "Fe", showDm: false, showShk: true },
  { id: "pb", name: "Свинец", shortName: "Pb", showDm: false, showShk: true },
  { id: "sb", name: "Сурьма", shortName: "Sb", showDm: false, showShk: true },
  { id: "bi", name: "Висмут", shortName: "Bi", showDm: false, showShk: true },
  { id: "te", name: "Теллур", shortName: "Te", showDm: false, showShk: false },
  { id: "zn", name: "Цинк", shortName: "Zn", showDm: false, showShk: false },
  { id: "cd", name: "Кадмий", shortName: "Cd", showDm: false, showShk: false },
  { id: "sn", name: "Олово", shortName: "Sn", showDm: false, showShk: false },
  { id: "ni", name: "Никель", shortName: "Ni", showDm: false, showShk: false },
  { id: "si", name: "Кремний", shortName: "Si", showDm: false, showShk: false },
  { id: "mg", name: "Магний", shortName: "Mg", showDm: false, showShk: false },
  { id: "mn", name: "Марганец", shortName: "Mn", showDm: false, showShk: false },
  { id: "cr", name: "Хром", shortName: "Cr", showDm: false, showShk: false },
  { id: "co", name: "Кобальт", shortName: "Co", showDm: false, showShk: false },
  { id: "as", name: "Мышьяк", shortName: "As", showDm: false, showShk: false },
  { id: "se", name: "Селен", shortName: "Se", showDm: false, showShk: false },
];

// --- Демо: кто и когда создал записи реестров («Дата, время - Пользователь») ---
// Документы и операции — в день документа, позиции склада — при приёмке, справочные записи — при настройке системы.
const isoOfRu = (ru: string, time: string) => {
  const [d, m, y] = ru.split(".");
  return `${y}-${m}-${d}T${time}:00`;
};
const DEMO_ADMIN = "Ковалева Елена Викторовна";
const DEMO_SKLAD_USER = "Ким Александр Юрьевич";
for (const d of [...initialSkladDocs, ...initialVydachaDocs]) {
  d.createdAt ??= isoOfRu(d.date, "10:15");
  d.createdBy ??= DEMO_SKLAD_USER;
}
for (const o of initialOperations) {
  o.createdAt ??= isoOfRu(o.date, "09:30");
  o.createdBy ??= o.vydal ?? DEMO_SKLAD_USER;
}
initialDMItems.forEach((it, i) => {
  it.createdAt ??= `2026-08-${String(1 + (i % 14)).padStart(2, "0")}T11:${String(10 + i).padStart(2, "0")}:00`;
  it.createdBy ??= DEMO_SKLAD_USER;
});
initialGPItems.forEach((it, i) => {
  it.createdAt ??= `2026-08-${String(1 + (i % 14)).padStart(2, "0")}T14:${String(10 + (i % 50)).padStart(2, "0")}:00`;
  it.createdBy ??= DEMO_SKLAD_USER;
});
initialUsers.forEach((u, i) => {
  u.createdAt ??= `2026-01-${String(12 + i).padStart(2, "0")}T09:${String(20 + i).padStart(2, "0")}:00`;
  u.createdBy ??= DEMO_ADMIN;
});
for (const l of initialStorageLocations) {
  l.createdAt ??= "2026-01-12T09:00:00";
  l.createdBy ??= DEMO_ADMIN;
}
// Записи простых справочников (значения задаются при настройке системы)
export const DEMO_DICT_CREATED = { createdAt: "2026-01-12T09:00:00", createdBy: DEMO_ADMIN };
for (const g of initialAlloyGrades) {
  g.createdAt ??= DEMO_DICT_CREATED.createdAt;
  g.createdBy ??= DEMO_DICT_CREATED.createdBy;
}

// ── Журнал действий с позициями склада (объединение / разделение) ─────────────
// Снимок позиции на момент действия: журнал не зависит от последующих изменений склада
export interface PosSnap {
  id: string;
  nomenkl: string;
  name: string;
  qty: number;
  ligWeight: number;
  netWeight: number;
  location: string;
}
export interface PosOp {
  id: string;
  // merge: несколько позиций → одна; split: одна → несколько
  kind: "merge" | "split";
  sklad: string;
  at: string;
  by: string;
  sources: PosSnap[];
  results: PosSnap[];
}
export const posSnap = (i: { id: string; nomenkl: string; name: string; qty: number; ligWeight: number; netWeight: number; location: string }): PosSnap =>
  ({ id: i.id, nomenkl: i.nomenkl, name: i.name, qty: i.qty, ligWeight: i.ligWeight, netWeight: i.netWeight, location: i.location });

// Демо-журнал действий с позициями складов СДМ №1 / СДМ №2
function buildDemoPosOps(): PosOp[] {
  const names = ["Слиток Au 999,9", "Лом серебра Ag 925", "Пластина Pd 999", "Гранулы Ag 999", "Проволока Au 585", "Сплав СрМ 925", "Лигатура Au-Cu", "Прутки Pt 950"];
  const users = ["Иванов И.И.", "Петрова А.С.", "Сидоров К.Н.", "Ахметова Д.Р."];
  const parts = [2, 3, 2, 4, 3, 2, 2, 3];
  let nom = 5015000;
  const snap = (name: string, qty: number, lig: number, net: number, loc: string): PosSnap =>
    ({ id: `demo-${nom}`, nomenkl: String(nom++), name, qty, ligWeight: +lig.toFixed(2), netWeight: +net.toFixed(2), location: loc });
  const ops: PosOp[] = [];
  for (let i = 0; i < 26; i++) {
    const kind: PosOp["kind"] = i % 3 === 2 ? "split" : "merge";
    const sklad = i % 2 ? SDM2 : SDM1;
    const n = parts[i % parts.length];
    const loc = `Сейф №${(i % 3) + 1}, Полка ${(i % 4) + 1}`;
    const base = names[i % names.length];
    const at = new Date(Date.UTC(2026, 10, 28 - i, 6 + (i % 7), (i * 13) % 60)).toISOString();
    let sources: PosSnap[], results: PosSnap[];
    if (kind === "merge") {
      sources = Array.from({ length: n }, (_, k) => snap(`${base}, партия ${k + 1}`, 2 + ((i + k) % 4), 40 + ((i * 7 + k * 11) % 90) + 0.35 * k, 35 + ((i * 5 + k * 9) % 80), loc));
      const sum = (f: (s: PosSnap) => number) => sources.reduce((a, s) => a + f(s), 0);
      results = [snap(base, sum(s => s.qty), sum(s => s.ligWeight), sum(s => s.netWeight), loc)];
    } else {
      const qty = n * 2 + (i % 3), lig = 150 + (i * 17) % 200, net = lig * 0.9;
      sources = [snap(`${base}, общая партия`, qty, lig, net, loc)];
      results = Array.from({ length: n }, (_, k) => {
        const last = k === n - 1;
        const q = last ? qty - Math.floor(qty / n) * (n - 1) : Math.floor(qty / n);
        const l = last ? lig - +(lig / n).toFixed(2) * (n - 1) : +(lig / n).toFixed(2);
        return snap(`${base}, часть ${k + 1}`, q, l, l * 0.9, loc);
      });
    }
    ops.push({ id: `demo-op-${i}`, kind, sklad, at, by: users[i % users.length], sources, results });
  }
  return ops;
}
export const initialPosOps: PosOp[] = buildDemoPosOps();
