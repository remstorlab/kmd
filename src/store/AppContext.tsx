import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { matchPage, pagePath, LOGIN_PATH } from "../router";
import {
  GPItem, DMItem, SkladDoc, Operation, ShihtovayaKarta, PrikazPlavka,
  Podotchetnik, AppUser, Role, LogEntry, SecurityPolicy, StorageLocation, ChemElement, MaterialCode, StatusDict, MassTolerance, AlloyGrade,
  initialGPItems, initialDMItems, initialSkladDocs, initialVydachaDocs,
  initialOperations, initialShihtovyeKarty, initialPrikazy, initialPodotchetniki,
  initialUsers, initialRoles, initialLogs, initialSecurityPolicy, initialStorageLocations, initialChemElements, initialMaterialCodes, setOborotLimits, initialStatusDicts, initialMassTolerances, initialAlloyGrades,
} from "../data/mock";

export type Page =
  | "dashboard"
  | "sklady-hub" | "ostatok-sdm1" | "ostatok-sdm2" | "ostatok-sgp"
  | "sklad-oper-hub" | "prihod-list" | "vydacha-list"
  | "dvizhenie-mat"
  | "shihtovye-karty"
  | "podotchetniki" | "podotchetnik-card"
  | "otchetnost"
  | "spravochniki" | "spravochnik-detail"
  | "logirovanie"
  | "admin-users" | "admin-roles" | "admin-settings";

// ── Password policy helpers ─────────────────────────────────────────────────

export function evaluatePasswordRules(pwd: string, policy: SecurityPolicy): string[] {
  const errors: string[] = [];
  if (pwd.length < policy.minLength) {
    errors.push(`Минимальная длина пароля — ${policy.minLength} символов`);
  }
  const hasUpper = /[A-ZА-ЯЁ]/.test(pwd);
  const hasLower = /[a-zа-яё]/.test(pwd);
  const hasDigit = /[0-9]/.test(pwd);
  const hasSpecial = /[^A-Za-zА-Яа-яЁё0-9]/.test(pwd);
  const typeCount = [hasUpper, hasLower, hasDigit, hasSpecial].filter(Boolean).length;
  if (typeCount < policy.minCharTypes) {
    errors.push(`Пароль должен содержать символы не менее чем ${policy.minCharTypes} типов из 4 (заглавные буквы, строчные буквы, цифры, спецсимволы)`);
  }
  return errors;
}

// Генерация пароля по парольной политике: длина не меньше минимальной (но не короче 12),
// все 4 типа символов (покрывает требование «не менее N типов»). Без похожих символов (0/O, 1/l/I).
export function generatePassword(policy: SecurityPolicy): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "!@#$%^&*-_=+?"];
  const all = sets.join("");
  const len = Math.max(policy.minLength, 12);
  const rand = (n: number) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % n;
  };
  const chars = sets.map(s => s[rand(s.length)]);
  while (chars.length < len) chars.push(all[rand(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  const pwd = chars.join("");
  return evaluatePasswordRules(pwd, policy).length ? generatePassword(policy) : pwd;
}

export function passwordDiffPositions(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  let diff = 0;
  for (let i = 0; i < maxLen; i++) if (a[i] !== b[i]) diff++;
  return diff;
}

export function daysSince(dateStr: string): number {
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
}

interface AuthUser {
  username: string;
  password: string;
  name: string;
  // Полное ФИО — для документов (например, «Выдал» в операциях движения материала)
  fullName: string;
  email: string;
  initials: string;
  passwordChangedAt: string;
  passwordHistory: string[];
}

const initialAuthUsers: AuthUser[] = [
  { username: "admin", password: "admin", name: "Е. Ковалева", fullName: "Ковалева Елена Викторовна", email: "e.kovaleva@kmd.kz", initials: "ЕК", passwordChangedAt: "2026-05-01", passwordHistory: [] },
  { username: "nurlanov", password: "1234", name: "А.Б. Нурланов", fullName: "Нурланов Асхат Бекович", email: "a.nurlanov@kmd.kz", initials: "АН", passwordChangedAt: "2026-09-01", passwordHistory: [] },
];

export type Theme = "light" | "dark";
export type Lang = "ru" | "kz";

// ── Translations ──────────────────────────────────────────────────────────────

export const t: Record<Lang, Record<string, string>> = {
  ru: {
    // Nav
    "nav.dashboard": "Главная",
    "nav.sklady": "Склады",
    "nav.skladOper": "Складские операции",
    "nav.dvizhenie": "Движение материала",
    "nav.shihtovye": "Шихтовые карты",
    "nav.podotchet": "Подотчётные лица",
    "nav.otchet": "Отчётность",
    "nav.sprav": "Справочники",
    "nav.log": "Логирование",
    "nav.admin": "Администрирование",
    // Login
    "login.title": "СДМ",
    "login.sub": "Система учёта ДМ",
    "login.username": "Имя пользователя",
    "login.password": "Пароль",
    "login.remember": "Запомнить меня",
    "login.btn": "Войти в систему",
    "login.error": "Неверный логин или пароль",
    "login.hint": "Введите admin / admin для входа",
    // Header
    "header.logout": "Выйти",
    "header.theme.dark": "Тёмная тема",
    "header.theme.light": "Светлая тема",
    // Common
    "btn.save": "Сохранить",
    "btn.cancel": "Отмена",
    "btn.add": "Добавить",
    "btn.delete": "Удалить",
    "btn.export": "Экспорт в Excel",
    "btn.accept": "Принять на склад",
    "btn.release": "Выдать со склада",
    "filter.reset": "Сбросить фильтры",
    "filter.allStatus": "Все статусы",
    "filter.allWarehouses": "Все склады",
  },
  kz: {
    // Nav
    "nav.dashboard": "Басты бет",
    "nav.sklady": "Қоймалар",
    "nav.skladOper": "Қойма операциялары",
    "nav.dvizhenie": "Материал қозғалысы",
    "nav.shihtovye": "Шихта карталары",
    "nav.podotchet": "Есепшілер",
    "nav.otchet": "Есептілік",
    "nav.sprav": "Анықтамалықтар",
    "nav.log": "Тіркеу журналы",
    "nav.admin": "Басқару панелі",
    // Login
    "login.title": "СДМ",
    "login.sub": "Бағалы материалдарды есепке алу жүйесі",
    "login.username": "Пайдаланушы аты",
    "login.password": "Құпия сөз",
    "login.remember": "Мені есте сақтау",
    "login.btn": "Жүйеге кіру",
    "login.error": "Қате логин немесе құпия сөз",
    "login.hint": "Кіру үшін admin / admin енгізіңіз",
    // Header
    "header.logout": "Шығу",
    "header.theme.dark": "Күңгірт тақырып",
    "header.theme.light": "Жарық тақырып",
    // Common
    "btn.save": "Сақтау",
    "btn.cancel": "Болдырмау",
    "btn.add": "Қосу",
    "btn.delete": "Жою",
    "btn.export": "Excel-ге экспорт",
    "btn.accept": "Қоймаға қабылдау",
    "btn.release": "Қоймадан беру",
    "filter.reset": "Сүзгілерді тазалау",
    "filter.allStatus": "Барлық мәртебелер",
    "filter.allWarehouses": "Барлық қоймалар",
  },
};

interface AppCtx {
  // Auth
  isLoggedIn: boolean;
  currentUser: { name: string; fullName: string; email: string; initials: string; username: string; passwordChangedAt: string } | null;
  login: (username: string, password: string) => boolean;
  logout: (reason?: string) => void;
  sessionEndedReason: string | null;
  clearSessionEndedReason: () => void;
  changePassword: (oldPwd: string, newPwd: string) => string | null;

  // Security policy
  securityPolicy: SecurityPolicy;
  setSecurityPolicy: React.Dispatch<React.SetStateAction<SecurityPolicy>>;

  // Theme
  theme: Theme;
  toggleTheme: () => void;

  // Language
  lang: Lang;
  setLang: (l: Lang) => void;
  tr: (key: string) => string;

  // Navigation
  page: Page;
  pageParams: Record<string, string>;
  navigate: (p: Page, params?: Record<string, string>) => void;

  // Data
  gpItems: GPItem[];
  setGpItems: React.Dispatch<React.SetStateAction<GPItem[]>>;
  dmItems: DMItem[];
  setDmItems: React.Dispatch<React.SetStateAction<DMItem[]>>;
  skladDocs: SkladDoc[];
  setSkladDocs: React.Dispatch<React.SetStateAction<SkladDoc[]>>;
  vydachaDocs: SkladDoc[];
  setVydachaDocs: React.Dispatch<React.SetStateAction<SkladDoc[]>>;
  operations: Operation[];
  setOperations: React.Dispatch<React.SetStateAction<Operation[]>>;
  shihtovyeKarty: ShihtovayaKarta[];
  setShihtovyeKarty: React.Dispatch<React.SetStateAction<ShihtovayaKarta[]>>;
  // Приказы на плавку — записи реестра шихтовых карт
  shihtaPrikazy: PrikazPlavka[];
  setShihtaPrikazy: React.Dispatch<React.SetStateAction<PrikazPlavka[]>>;
  podotchetniki: Podotchetnik[];
  setPodotchetniki: React.Dispatch<React.SetStateAction<Podotchetnik[]>>;
  users: AppUser[];
  setUsers: React.Dispatch<React.SetStateAction<AppUser[]>>;
  roles: Role[];
  setRoles: React.Dispatch<React.SetStateAction<Role[]>>;
  logs: LogEntry[];
  setLogs: React.Dispatch<React.SetStateAction<LogEntry[]>>;
  storageLocations: StorageLocation[];
  setStorageLocations: React.Dispatch<React.SetStateAction<StorageLocation[]>>;
  materialCodes: MaterialCode[];
  setMaterialCodes: React.Dispatch<React.SetStateAction<MaterialCode[]>>;
  chemElements: ChemElement[];
  setChemElements: React.Dispatch<React.SetStateAction<ChemElement[]>>;
  statusDicts: StatusDict[];
  setStatusDicts: React.Dispatch<React.SetStateAction<StatusDict[]>>;
  massTolerances: MassTolerance[];
  setMassTolerances: React.Dispatch<React.SetStateAction<MassTolerance[]>>;
  alloyGrades: AlloyGrade[];
  setAlloyGrades: React.Dispatch<React.SetStateAction<AlloyGrade[]>>;
}

const Ctx = createContext<AppCtx>(null!);

export function AppProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const routerNavigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Демо-режим: при открытии любого экрана по прямой ссылке (кроме /login) сразу входим под первым
  // пользователем — так каждый экран доступен по URL без авторизации (например, для импорта в Figma).
  const openedByLink = location.pathname !== LOGIN_PATH;
  const toCurrentUser = (u: AuthUser): NonNullable<AppCtx["currentUser"]> =>
    ({ name: u.name, fullName: u.fullName, email: u.email, initials: u.initials, username: u.username, passwordChangedAt: u.passwordChangedAt });
  const [isLoggedIn, setIsLoggedIn] = useState(openedByLink);
  const [currentUser, setCurrentUser] = useState<AppCtx["currentUser"]>(() => (openedByLink ? toCurrentUser(initialAuthUsers[0]) : null));
  const [authUsers, setAuthUsers] = useState<AuthUser[]>(initialAuthUsers);
  const [sessionEndedReason, setSessionEndedReason] = useState<string | null>(null);
  const [securityPolicy, setSecurityPolicy] = useState<SecurityPolicy>(initialSecurityPolicy);

  const [theme, setTheme] = useState<Theme>(() => {
    return (localStorage.getItem("dm-theme") as Theme) || "light";
  });
  const [lang, setLangState] = useState<Lang>(() => {
    return (localStorage.getItem("dm-lang") as Lang) || "ru";
  });

  // Текущий раздел и параметры — из адреса
  const page = matchPage(location.pathname).page;
  const pageParams = Object.fromEntries(searchParams);

  // Apply dark class to <html>
  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    localStorage.setItem("dm-theme", theme);
  }, [theme]);

  const toggleTheme = () => setTheme(t => t === "light" ? "dark" : "light");

  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem("dm-lang", l);
  };

  const tr = (key: string) => t[lang][key] ?? t["ru"][key] ?? key;

  const login = (username: string, password: string): boolean => {
    const user = authUsers.find(u => u.username === username && u.password === password);
    if (user) {
      setIsLoggedIn(true);
      setCurrentUser(toCurrentUser(user));
      if (location.pathname === LOGIN_PATH) routerNavigate("/");
      return true;
    }
    return false;
  };

  const logout = (reason?: string) => {
    setIsLoggedIn(false);
    setCurrentUser(null);
    routerNavigate(LOGIN_PATH);
    if (reason) setSessionEndedReason(reason);
  };

  const clearSessionEndedReason = () => setSessionEndedReason(null);

  const changePassword = (oldPwd: string, newPwd: string): string | null => {
    const au = authUsers.find(u => u.username === currentUser?.username);
    if (!au) return "Пользователь не найден";
    if (au.password !== oldPwd) return "Текущий пароль указан неверно";

    const ruleErrors = evaluatePasswordRules(newPwd, securityPolicy);
    if (ruleErrors.length > 0) return ruleErrors[0];

    const history = [au.password, ...au.passwordHistory].slice(0, securityPolicy.historyDepth);
    for (const old of history) {
      if (newPwd === old) return "Новый пароль совпадает с одним из последних использованных паролей";
      if (passwordDiffPositions(newPwd, old) < securityPolicy.minDiffPositions) {
        return `Новый пароль должен отличаться от предыдущих не менее чем в ${securityPolicy.minDiffPositions} позициях символов`;
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    setAuthUsers(prev => prev.map(u => u.username === au.username
      ? { ...u, password: newPwd, passwordChangedAt: today, passwordHistory: history }
      : u
    ));
    setCurrentUser(cu => cu ? { ...cu, passwordChangedAt: today } : cu);
    return null;
  };

  const navigate = (p: Page, params: Record<string, string> = {}) => routerNavigate(pagePath(p, params));

  const [gpItems, setGpItems] = useState(initialGPItems);
  const [dmItems, setDmItems] = useState(initialDMItems);
  const [skladDocs, setSkladDocs] = useState(initialSkladDocs);
  const [vydachaDocs, setVydachaDocs] = useState(initialVydachaDocs);
  const [operations, setOperations] = useState(initialOperations);
  const [shihtovyeKarty, setShihtovyeKarty] = useState(initialShihtovyeKarty);
  const [shihtaPrikazy, setShihtaPrikazy] = useState(initialPrikazy);
  const [podotchetniki, setPodotchetniki] = useState(initialPodotchetniki);
  const [users, setUsers] = useState(initialUsers);
  const [roles, setRoles] = useState(initialRoles);
  const [logs, setLogs] = useState(initialLogs);
  const [storageLocations, setStorageLocations] = useState(initialStorageLocations);
  const [chemElements, setChemElements] = useState(initialChemElements);
  const [materialCodes, setMaterialCodes] = useState(initialMaterialCodes);
  // Пределы оборота по кодам материала читают функции data/mock (oborotLimit): обновляем кэш до отрисовки потребителей
  setOborotLimits(materialCodes);
  const [statusDicts, setStatusDicts] = useState(initialStatusDicts);
  const [massTolerances, setMassTolerances] = useState(initialMassTolerances);
  const [alloyGrades, setAlloyGrades] = useState(initialAlloyGrades);

  return (
    <Ctx.Provider value={{
      isLoggedIn, currentUser, login, logout,
      sessionEndedReason, clearSessionEndedReason, changePassword,
      securityPolicy, setSecurityPolicy,
      theme, toggleTheme,
      lang, setLang, tr,
      page, pageParams, navigate,
      gpItems, setGpItems,
      dmItems, setDmItems,
      skladDocs, setSkladDocs,
      vydachaDocs, setVydachaDocs,
      operations, setOperations,
      shihtovyeKarty, setShihtovyeKarty,
      shihtaPrikazy, setShihtaPrikazy,
      podotchetniki, setPodotchetniki,
      users, setUsers,
      roles, setRoles,
      logs, setLogs,
      storageLocations, setStorageLocations,
      chemElements, setChemElements,
      materialCodes, setMaterialCodes,
      statusDicts, setStatusDicts,
      massTolerances, setMassTolerances,
      alloyGrades, setAlloyGrades,
    }}>
      {children}
    </Ctx.Provider>
  );
}

export function useApp() {
  return useContext(Ctx);
}
