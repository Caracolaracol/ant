// Los botones de arriba de la barra lateral, en la fila del selector de cámaras: «Tareas» (si hay
// lista de tareas: la de la cámara o la de todo el hormiguero, Ajustes → Editor → Tareas), que
// cambia el editor por la lista y muestra cuántas quedan abiertas, y el engranaje, que abre los
// Ajustes. Son cajitas como los fijados, solo con su icono; el nombre va en el globo de ayuda.

import { useTooltip } from "../Tooltip";
import { Icon } from "../Icon";
import { useUiText } from "../language";

/** El engranaje de los Ajustes, junto al selector de cámaras. */
export function SettingsButton({ onOpenSettings }: { onOpenSettings(): void }) {
  const uiText = useUiText();
  const { showTooltip, hideTooltip, tooltipToRender } = useTooltip();
  return (
    <>
      <button
        type="button"
        className="sidebar-top-button sidebar-settings-button"
        aria-label={uiText.settings}
        onMouseEnter={(event) => showTooltip(event.currentTarget, uiText.settings)}
        onMouseLeave={hideTooltip}
        onClick={() => {
          hideTooltip();
          onOpenSettings();
        }}
      >
        <Icon iconName="settings" sizeInPixels={16} />
      </button>
      {tooltipToRender}
    </>
  );
}

/** Lo que el botón Tareas necesita saber: si la lista se ve ahora y cuántas tareas hay abiertas. */
export interface TasksState {
  areOpen: boolean;
  openCount: number | null;
  onPress(): void;
}

/** «Tareas», entre el selector de cámaras y el engranaje: su icono y la cuenta de las abiertas. */
export function TasksButton({ tasks }: { tasks: TasksState }) {
  const uiText = useUiText();
  const { showTooltip, hideTooltip, tooltipToRender } = useTooltip();
  const help = tasks.openCount !== null ? uiText.tasks.sidebarButtonHelp(tasks.openCount) : uiText.tasks.title;
  return (
    <>
      <button
        type="button"
        className={`sidebar-top-button sidebar-tasks-button${tasks.areOpen ? " active" : ""}`}
        aria-pressed={tasks.areOpen}
        aria-label={help}
        onMouseEnter={(event) => showTooltip(event.currentTarget, tasks.areOpen ? uiText.tasks.backToNotes : help)}
        onMouseLeave={hideTooltip}
        onClick={() => {
          hideTooltip();
          tasks.onPress();
        }}
      >
        <Icon iconName="list-todo" sizeInPixels={16} />
        {tasks.openCount !== null && tasks.openCount > 0 && <span className="sidebar-button-count">{tasks.openCount}</span>}
      </button>
      {tooltipToRender}
    </>
  );
}
