import React from "react";
import { Printer } from "lucide-react";
import { Btn } from "./ui";
import { exportReportDoc, printReport } from "../utils/reportPrint";

// Кнопки футера окна отчёта: печать (иконка) и «Экспорт в Word». Доступны после формирования отчёта.
export default function ReportActions({
  reportRef,
  title,
  fileName,
  generated,
  onDone,
}: {
  reportRef: React.RefObject<HTMLDivElement | null>;
  title: string;
  // Имя файла Word без расширения
  fileName: string;
  generated: boolean;
  onDone?: (message: string) => void;
}) {
  const print = () => printReport(reportRef.current, title);
  const word = () => {
    exportReportDoc(reportRef.current, `${fileName}.doc`);
    onDone?.("Отчёт выгружен в Word");
  };
  return (
    <>
      <button
        type="button"
        onClick={print}
        disabled={!generated}
        title="Печать"
        aria-label="Печать"
        className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 disabled:bg-gray-100 disabled:text-gray-400 disabled:border-gray-200 disabled:cursor-not-allowed"
      >
        <Printer className="w-4 h-4" />
      </button>
      <Btn variant="secondary" onClick={word} disabled={!generated}>Экспорт в Word</Btn>
    </>
  );
}
