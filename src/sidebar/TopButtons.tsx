// The buttons at the top of the sidebar, in the chamber selector's row: «Tasks» (if there's a
// task list: the chamber's or the whole anthill's, Settings → Editor → Tasks), which swaps the
// editor for the list and shows how many remain open, and the gear, which opens Settings. They're
// little boxes like the pins, only with their icon; the name goes in the tooltip.

import { useTooltip } from "../Tooltip";
import { Icon } from "../Icon";
import { useUiText } from "../language";

/** The Settings gear, next to the chamber selector. */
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

/** What the Tasks button needs to know: whether the list shows now and how many tasks are open. */
export interface TasksState {
  areOpen: boolean;
  openCount: number | null;
  onPress(): void;
}

/** «Tasks», between the chamber selector and the gear: its icon and the count of open ones. */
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
