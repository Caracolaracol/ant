// Calendario del modo diario, arriba de la barra lateral (cada cámara lo activa en Ajustes → Editor).
// Muestra un mes con la semana empezando el lunes; al hacer clic en un día se abre la nota de ese
// día (`Daily/AAAA-MM-DD.md`) o se crea. Los días que ya tienen nota llevan un punto, hoy va con
// el color de acento y el día de la nota visible queda marcado.

import { useState } from "react";
import { dayKey } from "../diary";
import { useUiText } from "../language";

interface Props {
  /** Días que ya tienen nota, como `AAAA-MM-DD`. */
  daysWithNote: Set<string>;
  /** Día de la nota visible (`AAAA-MM-DD`), o `null` si no es una nota diaria. */
  visibleNoteDay: string | null;
  onChooseDay(chosenDay: Date): void;
}

/** Primer día del mes de `fecha`. */
const firstDayOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);

/**
 * Días que se dibujan para el mes de `primerDia`: semanas completas de lunes a domingo, con `null`
 * en los huecos antes del día 1 y después del último.
 */
function monthCells(firstDay: Date): (Date | null)[] {
  // getDay(): 0 = domingo; aquí 0 = lunes.
  const blanksBeforeFirstDay = (firstDay.getDay() + 6) % 7;
  const dayCount = new Date(firstDay.getFullYear(), firstDay.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = Array(blanksBeforeFirstDay).fill(null);
  for (let dayNumber = 1; dayNumber <= dayCount; dayNumber++) {
    cells.push(new Date(firstDay.getFullYear(), firstDay.getMonth(), dayNumber));
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}

export function Calendar({ daysWithNote, visibleNoteDay, onChooseDay }: Props) {
  const [visibleMonth, setVisibleMonth] = useState(() => firstDayOfMonth(new Date()));
  const uiText = useUiText();
  const todayKey = dayKey(new Date());

  /** Avanza (`paso` = 1) o retrocede (`paso` = -1) un mes. */
  const changeMonth = (step: 1 | -1) =>
    setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() + step, 1));

  // «November 2026» o «noviembre 2026» (sin el «de» que pone el español).
  const monthName = visibleMonth
    .toLocaleDateString(uiText.locale, { month: "long", year: "numeric" })
    .replace(" de ", " ");

  return (
    <section className="calendario">
      <div className="calendario-cabecera">
        <button className="calendario-flecha" title={uiText.previousMonth} onClick={() => changeMonth(-1)}>‹</button>
        {/* Clic en el mes: vuelve al mes de hoy. */}
        <span className="calendario-mes" title={uiText.goToToday} onClick={() => setVisibleMonth(firstDayOfMonth(new Date()))}>
          {monthName}
        </span>
        <button className="calendario-flecha" title={uiText.nextMonth} onClick={() => changeMonth(1)}>›</button>
      </div>
      <div className="calendario-grilla">
        {/* Iniciales de los días, de lunes a domingo. */}
        {uiText.weekDays.map((dayInitial, i) => (
          <span key={`inicial-${i}`} className="calendario-semana">{dayInitial}</span>
        ))}
        {monthCells(visibleMonth).map((day, i) => {
          if (!day) return <span key={i} />;
          const thisDayKey = dayKey(day);
          const classes = ["calendario-dia"];
          if (thisDayKey === todayKey) classes.push("hoy");
          if (thisDayKey === visibleNoteDay) classes.push("activo");
          if (daysWithNote.has(thisDayKey)) classes.push("con-nota");
          return (
            <button key={i} className={classes.join(" ")} title={thisDayKey} onClick={() => onChooseDay(day)}>
              {day.getDate()}
            </button>
          );
        })}
      </div>
    </section>
  );
}
