import React, { useMemo, useState } from "react";
import { makeStamp } from "../utils/reportStamp";

// Время формирования отчёта: фиксируется, когда отчёт становится сформированным
// (и заново при каждом нажатии «Сформировать» — вызвать reform()); сбрасывается, когда отчёт закрыт.
export function useFormedAt(generated: boolean): [Date, () => void] {
  const [at, setAt] = useState<Date | null>(null);
  if (generated && !at) setAt(new Date());
  if (!generated && at) setAt(null);
  return [at ?? new Date(), () => setAt(new Date())];
}

// Штамп «Сформировано дата время» справа вверху листа отчёта — картинкой
export default function ReportStamp({ at }: { at: Date }) {
  const img = useMemo(() => makeStamp(at), [at]);
  if (!img.src) return null;
  return (
    <div data-xls="stamp" className="flex justify-end mb-2">
      <img src={img.src} width={img.width} height={img.height} alt={`Сформировано`} draggable={false} className="select-none" />
    </div>
  );
}
