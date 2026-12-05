// Diary mode calendar, at the top of the sidebar (each chamber turns it on in Settings → Editor).
// It shows a month with the week starting on Monday; clicking a day opens that day's note
// (`Daily/YYYY-MM-DD.md`) or creates it. Days that already have a note carry a dot, today goes in
// the accent color and the visible note's day stays marked.

import { useState } from "react";
import { dayKey } from "../diary";
import { useUiText } from "../language";

interface Props {
  /** Days that already have a note, as `YYYY-MM-DD`. */
  daysWithNote: Set<string>;
  /** Day of the visible note (`YYYY-MM-DD`), or `null` if it isn't a daily note. */
  visibleNoteDay: string | null;
  onChooseDay(chosenDay: Date): void;
}

/** First day of the month of `date`. */
const firstDayOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);

/**
 * Days drawn for the month of `firstDay`: full weeks from Monday to Sunday, with `null` in the
 * gaps before day 1 and after the last.
 */
function monthCells(firstDay: Date): (Date | null)[] {
  // getDay(): 0 = Sunday; here 0 = Monday.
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

  /** Moves forward (`step` = 1) or back (`step` = -1) one month. */
  const changeMonth = (step: 1 | -1) =>
    setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() + step, 1));

  // «November 2026» or «noviembre 2026» (without the «de» Spanish adds).
  const monthName = visibleMonth
    .toLocaleDateString(uiText.locale, { month: "long", year: "numeric" })
    .replace(" de ", " ");

  return (
    <section className="calendar">
      <div className="calendar-header">
        <button className="calendar-arrow" title={uiText.previousMonth} onClick={() => changeMonth(-1)}>‹</button>
        {/* Click on the month: back to today's month. */}
        <span className="calendar-month" title={uiText.goToToday} onClick={() => setVisibleMonth(firstDayOfMonth(new Date()))}>
          {monthName}
        </span>
        <button className="calendar-arrow" title={uiText.nextMonth} onClick={() => changeMonth(1)}>›</button>
      </div>
      <div className="calendar-grid">
        {/* Initials of the days, from Monday to Sunday. */}
        {uiText.weekDays.map((dayInitial, i) => (
          <span key={`initial-${i}`} className="calendar-week">{dayInitial}</span>
        ))}
        {monthCells(visibleMonth).map((day, i) => {
          if (!day) return <span key={i} />;
          const thisDayKey = dayKey(day);
          const classes = ["calendar-day"];
          if (thisDayKey === todayKey) classes.push("today");
          if (thisDayKey === visibleNoteDay) classes.push("active");
          if (daysWithNote.has(thisDayKey)) classes.push("with-note");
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
