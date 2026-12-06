# Ant

Ant: a desktop app for taking notes, simple, fast and focused on the text.

## Reference

The starting point is **Left** (`/Applications/Left.app`, by Hundred Rabbits, code in
`Contents/Resources/app/`). From Left we take the idea, not the code:

- A single window with a full-screen text area and a navigation sidebar (open files and the
  document's `#`/`##` markers).
- Notes are plain text files on disk, with no database.
- A status bar with the count of words, lines and characters.
- Everything works with keyboard shortcuts (new, open, save, find, replace, go to line,
  next/previous file or marker, font size, reading mode).
- Color themes defined with a few variables.

Left is built with Electron 7 and weighs ~150 MB; this app must be much lighter and faster.

## Stack

- **Tauri 2**: the desktop window. It uses the system WebView instead of shipping Chromium, so
  the app weighs a few MB and not ~150 MB like Left. The Rust side (`src-tauri/`) handles the disk
  (open, save, watch the notes folder), the menus and global shortcuts.
- **CodeMirror 6**: the text editor. Notes are saved as Markdown/plain text, exactly as typed,
  without conversions.
- **React + TypeScript + Vite**: the interface around the editor. CodeMirror handles its own DOM:
  React must not re-render the text on every keystroke; the app talks to the editor through the
  `EditorControl` ref. Don't keep in React state what changes on every move either (like the
  cursor position while selecting with the mouse): it goes in a ref, and state is only updated
  when something visible changes. The editor doesn't copy the text on every keystroke either: it
  only says it changed, and what goes through the whole note (count, headings) is recomputed
  after a pause (`COUNT_DELAY`), with `useMemo` over that text. Nothing that happens on each
  keystroke may grow with the note's length (a whole novel can be in a single note).
- In Rust, what touches the disk and can take time (reading notes, listing the anthill) goes in
  `async` commands with `in_background` (`lib.rs`): commands without `async` run on the main
  thread and would freeze the window.
- Package manager: **pnpm**.

## Commands

- `pnpm install` — installs the interface dependencies (Cargo fetches the Rust ones by itself).
- `pnpm tauri dev` — opens the app in development, with hot reload of the interface.
- `pnpm build` — checks the types and builds only the interface (fast to verify changes).
- `cd src-tauri && cargo check` — checks that the Rust side compiles.
- `pnpm test` — automated tests of the interface logic (`test/unit/`, with `node --test`, without
  dependencies). `cd src-tauri && cargo test` — the Rust ones. Both run in the release workflow
  before building: if they fail, nothing is published. After renaming anything the Rust tests
  read (`src/shortcuts.ts`), run `cargo test` too.
- `.github/workflows/ci.yml` runs on every pull request (and on `main`) the tests, `pnpm build` and
  the website build; the `main` rule on GitHub requires it to merge a PR (the owner can bypass
  it). For contributors: `CONTRIBUTING.md`, `SECURITY.md` (private reports), `CODE_OF_CONDUCT.md`
  and the templates in `.github/ISSUE_TEMPLATE/` and `PULL_REQUEST_TEMPLATE.md`. If the commands
  or the conventions change, update them there.
- `pnpm tauri build` — builds the final app (`.app` and `.dmg`) in `src-tauri/target/release/bundle/`.
- Releasing a version: bump the version in `package.json`, `src-tauri/tauri.conf.json` and
  `src-tauri/Cargo.toml`, move what's under «Unreleased» to a new section in `CHANGELOG.md`, and
  push the `vX.Y.Z` tag. `.github/workflows/release.yml` builds on macOS (universal), Windows and
  Linux, creates the release as a draft with that CHANGELOG section as notes and publishes it if
  the three built. The app isn't signed (on macOS, ad-hoc signature `-`).
- Note in `CHANGELOG.md` («Unreleased») every change visible to app users, **always in English**:
  that section becomes the release notes on GitHub.
- When releasing, under the version heading there's also a `<!-- web … -->` block with the same
  in plain words, without technical details, in English and Spanish: one `en:` / `es:` pair per
  item, separated by a blank line. GitHub doesn't show it, `release.yml` removes it from the notes
  (and doesn't publish if it's missing) and the website shows it on its what's-new page: if a
  version lacks it, the website doesn't build.

## Project structure

- `src/main.tsx` — entry point: reads the settings and mounts `App` (the app has a single window;
  Settings, the welcome and the dialogs open inside it). It applies colors and language before
  mounting and every time the settings change.
- `src/App.tsx` — main window. It only puts the pieces together: sidebar, editor, status bar and,
  on top, the welcome (with no anthill or chamber, or with the `open-welcome` event), Settings,
  «New chamber» and «Compile and export» (events Rust sends from the menu, `RUST_EVENTS` in
  `src/useRustEvent.ts`). On start it reopens the last note (`Settings.ultima_nota_abierta`,
  updated when the note changes). The logic lives in hooks:
  - `src/settings/useSavedSettings.ts` — the current settings and `changeSettings` (applies and saves).
  - `src/anthill/useAnthillChambers.ts` — the anthill's chambers (for the welcome, Settings and
    knowing whether the open one still exists) and the hidden folders (`hideFolder`); reread when
    the anthill changes and when the window gets focus back. `App` offers only `visibleChambers`
    (without the hidden ones or the shared `Daily`, except the open one).
  - `src/anthill/useChamberTree.ts` — the open chamber's tree; reread when the chamber changes and
    when the window gets focus back.
  - `src/anthill/useChamberData.ts` — the open chamber's data in `.ant/` (pins, icons, compile
    options): read when it opens and when focus comes back, and saved when it changes.
  - `src/openNotes/useOpenNotes.ts` — the open notes (`OpenNote`, in `openNote.ts`): there may be
    none (that's how it starts and how it stays after changing chambers; a note is never created
    out of nothing, and in place of the editor goes `openNotes/NewNoteInvitation.tsx`, with a
    button that creates a note at the chamber's root), a single one with a file at a time
    (`keepAsOnlyOpenNote`) or, with `Settings.notas_en_pestanas`, several in tabs
    (`notesWithOpened`, `closeNote`; drawn by `openNotes/Tabs.tsx` inside the `.drag-strip`, over
    the editor column, so they don't move the text; Cmd+W closes the visible one and the sidebar
    highlights the open ones with `.in-tab`), autosave (`saveNoteToDiskNow`, after `SAVE_DELAY`,
    when changing note or chamber, when losing focus, when closing the window and when quitting:
    Rust notifies with `before-quit` and waits for `quit`), not overwriting changes made outside
    Ant (each note remembers `textOnDisk`; when focus comes back the changed ones are reloaded)
    and the last known text for counting (`lastKnownText`, updated after `COUNT_DELAY`). Notes
    with a file have a fixed id per path (`fileNoteId`), so the editor recognizes them when they
    open again.
  - `src/useKeyboardShortcuts.ts` — the window's shortcuts (new note, open, save, save as,
    next / previous note, panel), with the keys from `src/shortcuts.ts`.
- `src/shortcuts.ts` — keyboard shortcuts: actions with their default shortcut
  (`SHORTCUT_ACTIONS`), the ones the user changed (`Settings.atajos_de_teclado`, only those that
  differ), the reserved ones and the editor's fixed ones, reading a pressed key, showing them
  (`⇧⌘N` / `Ctrl+Shift+N`) and knowing whether one is free. Tauri's menu format with the physical
  key (`KeyboardEvent.code`): `CmdOrCtrl+Shift+KeyN`. The menu ones (settings, new chamber,
  compile) are applied by Rust (`menu.rs`, with the same ids and defaults: a Rust test checks it).
  The action ids (`nota_nueva`, `mostrar_tareas`…) are saved on disk and keep their names. To add
  a shortcut: the action in `SHORTCUT_ACTIONS`, its name in `shortcutActions` (`language.tsx`)
  and its effect in `useKeyboardShortcuts` (or in the menu). Tested in `test/unit/shortcuts.test.ts`.
- `src/anthill/NewNoteOrFolder.tsx` — «New note» or «New folder» dialog: asks for the name and
  creates the empty note (`create_new_note`) or the folder (`create_new_folder`), without
  overwriting anything. Cmd+N's note goes next to the visible note if it belongs to the chamber,
  or in the chamber; with a right click, where it was requested.
- `src/anthill/RenameChamber.tsx` — pencil in Settings → General → Chambers. Renames the folder
  and its `.ant/` file, updates the local paths and reopens the visible note if it moved. An
  encrypted chamber becomes locked again. The Entrance can't be renamed.
- `src/StatusBar.tsx` — name of the visible note and count of words, lines and characters (or the
  last error); the count is in `src/textCount.ts`.
- **Anthill and chambers**: the anthill is a single folder with all the user's notes (what in
  Obsidian is the vault), in `Settings.hormiguero`. Its top-level folders are the **chambers**:
  each one a context (personal notes, a novel, work and its projects). The sidebar, the pins, the
  diary (`Daily/`) and «Compile and export» work on the open chamber (`Settings.camara_abierta`,
  saved by name, not by path). The chamber is changed with the selector at the top of the sidebar
  (or in Settings → General, where the anthill is changed too) and one is dug from the selector,
  File → New Chamber… (Cmd+Shift+N) or from there. The loose notes at the anthill's root are the
  **Entrance** (`ENTRANCE_CHAMBER = "."`, first in the list): one more chamber that only appears
  while there are loose notes; its tree is only those notes, without a diary, and what's in the
  subfolders belongs to the other chambers (`isInChamber`). If the open chamber is missing or no
  longer exists, the welcome opens on its chambers page. The old settings (`carpeta`, or
  `hormiguero_abierto` with the `hormigueros` list) become the anthill.
  - **Encrypted chambers** (to keep passwords, for example): they protect against whoever uses the
    computer or gets into the cloud. Rust (`src-tauri/src/encrypted_chambers.rs`) encrypts each
    file with the standard age format (`Banco.md` → `Banco.md.age`) with the chamber's own X25519
    key, kept in `<chamber>/.ant-llave.age` and protected with the password (scrypt). For the rest
    of the app nothing changes name: `read_file` / `write_file` resolve the `.age` (notes, the new
    note, the diary and images go through them), so pins, the last note and links keep working.
    The unlocked key lives only in memory (`OpenKeys`); locked, reading or writing gives
    `chamber-locked`. Forgetting the password means losing the chamber (no recovery, at the
    user's request): the encrypt dialog (`src/anthill/EncryptChamber.tsx`) warns about it in large
    type and asks to check that it's understood. `useChamberEncryption.ts` follows the state and
    locks by itself the chamber that's left; locking closes its notes and the editor forgets their
    text (`forgetNotesInside`). Locked, the sidebar shows only the selector and in place of the
    editor goes `UnlockChamber.tsx`. Encrypted images are shown from memory
    (`read_encrypted_image`, `blob:`). Names stay visible on disk. Whatever is added that reads or
    writes a chamber's files has to go through `read_file` / `write_file`.
  - **`.ant/` folder** at the anthill's root (like `.obsidian/`): what belongs to the notes and not
    to this computer, so it travels with the anthill. One file per chamber,
    `.ant/camaras/<name>.json` (`.entrada.json` for the Entrance), with pins, icons and compile
    options, its editor options (`opciones_del_editor`), whether it has diary mode
    (`modo_diario`; if never chosen, `ajustes.json`'s applies, from when there was one for all),
    whether it has a task list and how it looks (`modo_tareas`, `opciones_de_tareas`, see
    `src/tasks/`), its own appearance (`apariencia`, see `src/appearance.ts`), and paths
    **relative to the chamber with `/`** (`.` is the chamber). In the app they're used in full:
    `src/anthill/chamberData.ts` converts both ways and moves into the file what each chamber had
    in `ajustes.json` the first time it opens (and removes it from there). `ajustes.json` keeps
    only what belongs to this computer. What belongs to the whole anthill goes in
    `.ant/hormiguero.json` (`src/anthill/anthillData.ts`): the folders the user hid because they
    aren't chambers (`carpetas_ignoradas`, Settings → General, crossed-out eye) and the options of
    the whole anthill's task list (`opciones_de_tareas`). Rust: `src-tauri/src/anthill_data.rs` (a
    damaged file is set aside as `….ilegible.json`). Anything new that belongs to a chamber (its
    password, for example) goes there, not in the settings.
  - `src/DugHollow.tsx` — a dug chamber like the website's (`digHollows` from
    `website/src/lib/dig.ts`): the chamber selector in the sidebar, the one in Settings →
    Appearance and, in Settings → Editor, the chamber being configured (over the soil of
    `soil.svg`). With `irregularity` (`data-irregularity` on the hollow, read by `dig.ts`)
    small ones have more dug edges.
  - `src/anthill/anthill.ts` — creating folders (`create_new_folder`), listing the chambers
    (`list_chambers`), choosing a folder, the «Entrance» (`isEntrance`, `chamberDisplayName`), a
    chamber's path and the open chamber's folder.
  - `src/anthill/ChooseAnthill.tsx` — form: create the anthill folder (name and where, «Anthill»
    in Documents by default) or use an existing one. The welcome uses it. When creating a new one,
    the «Fill it with an example» checkbox (unchecked) writes the example anthill:
    `src/anthill/exampleAnthill.ts` builds the content in English or Spanish (three chambers:
    Notes with diary and pins, Novel with chapters and a pinned chapter, Work with a task list)
    and `fillExampleAnthill` (`anthill.ts`) writes it without overwriting anything. If the format
    of the `.ant/` data or of `todo.txt` changes, check the example (it has its test).
  - `src/anthill/ChooseChamber.tsx` — form to dig a chamber (name with clickable examples) and, in
    the welcome, open an existing one. Used by the welcome and `NewChamber.tsx` («New chamber»
    dialog). Styles in `Anthill.css`.
- `src/welcome/` — welcome (onboarding) with the website's design: chambers joined by a tunnel
  traveled horizontally (one per page: Ant, files, the anthill and the first chamber), the ant
  and the holes at the bottom, and EN / ES at the top. It reuses from the website
  `website/src/lib/dig.ts` (dug edges) and `website/src/assets/soil.svg`: if they change
  there, check the welcome too. That's why building the app needs the website's dependencies
  (`website/tsconfig.json` extends Astro's); the release workflow installs them.
  `test/welcome.html` shows it outside Tauri.
- `src/sidebar/` — the sidebar (the «panel»), minimalist on purpose and without separator lines.
  From top to bottom: in one row, the chamber selector and, to its right, «Tasks» with the count
  of open ones if there's a list and the Settings gear (`TopButtons.tsx`); the chamber selector
  (`ChamberSelector.tsx`, the open one's name inside a dug chamber, `DugHollow`; when touched, the
  list to switch and «New chamber…», with `ContextMenu`), the calendar if there's diary mode, the
  pins and the chamber's tree. Only the open chamber's content shows, without an «Open» list or
  close buttons. The visible note carries at its end a little button that expands or collapses
  its headings below (they start collapsed; `notesWithExpandedHeadings`). Right click on a note or
  folder: new note and new folder (next to it or inside), pin and show in its folder; on the empty
  space, create in the chamber (in the Entrance there's no new folder).
  - `Sidebar.tsx` — puts the sections together and provides `SidebarContext`
    (`sidebarContext.ts`): visible note, expanded folders, what's pinned, right-click menu… which
    the rows read with `useSidebar()`.
  - `TreeRows.tsx` — `NoteRow` (with its headings if it's the visible one), the folders and
    `TreeEntries` (recursive, skips what's pinned).
  - `Pinned.tsx` — grid of icons without text, Zen/Arc style, with the name in a tooltip
    (`src/Tooltip.tsx`); right click → Change icon… (`ChoosePinIcon.tsx`). A pinned folder expands
    under the grid (by itself, if it contains the visible note). They're saved with their icon in
    the chamber's data (`.ant/`; keys: path, or `path#heading` for a chapter, see `pinKeys.ts`),
    and only the open chamber's show.
  - `Calendar.tsx` — diary mode calendar: a month, week starting on Monday, a dot on days with a
    note. The diary is one per chamber (each turns it on, Settings → Editor) or one for the whole
    anthill (`Settings.diario_para_todo_el_hormiguero`): then the calendar is always there and the
    notes go in `Daily` at the anthill's root, which `App` reads separately (`useChamberTree` over
    that folder) and removes from the chambers shown (`visibleChambers`; «New chamber» does count
    it). With it, `Daily/` doesn't show in the tree and the open daily note shows as its day marked
    in the calendar. When switching to a chamber without a diary, the calendar collapses with an
    animation (`CollapsibleSection.tsx`: a grid going from `0fr` to `1fr`) and what's below moves
    up smoothly; `App` keeps the previous mode while the new chamber's data is read
    (`areFromOpenChamber` of `useChamberData`).
  - `useEdgeDrag.ts` — the width changes by dragging the right edge (`.sidebar-handle`,
    invisible, `col-resize` pointer); saved in `Settings.ancho_de_la_barra_lateral` on release.
  `test/sidebar.html` shows it with example pins (with `?diario`, the calendar; the D key
  collapses and expands it; and Settings, `?ajustes`; with `&captura`, only Settings at full
  height: the website screenshot comes from there).
- `src/tasks/` — each chamber's **task list**, built from Tuxedo Task (`~/Code/tuxedo`, the
  user's task app, TUI and web): the same format and the same keys, so `todo.txt` can be opened
  with both. In Settings → Editor → Tasks one chooses, as with the diary, one per chamber (each
  turns it on: `modo_tareas` in its `.ant/` data; the Entrance can't) or one for the whole anthill
  (`Settings.tareas_para_todo_el_hormiguero`, its options in `.ant/hormiguero.json`,
  `useAnthillChambers`). The `todo.txt`, the `done.txt` and the tasks' notes go in a `Tasks`
  folder inside the chamber or the «Queen's chamber» (one more chamber, visible); Rust creates it
  when the list is turned on (`prepare_tasks_folder`: it uses an existing `Tasks`, never
  overwrites its files, moves the `todo.txt` from where it used to go) and it doesn't show in the
  tree. The Tasks tab's Off option (`Settings.tareas_desactivadas`) hides all lists without
  changing their scope, options, folders or files. New installations start Off; older settings
  without the field retain their existing scope. The sidebar's Tasks button or Cmd+T
  (`mostrar_tareas`) put it in place of the editor, at its full width; opening a note (changes
  `visibleNote.id`) or `q` go back to the notes. With `tareas_de_las_notas`, the list adds the
  notes' `- [ ]` checkboxes (of the chamber or the anthill): `noteTasks.ts` turns them into tasks
  (they go after those of `todo.txt`) and Rust finds and toggles them
  (`src-tauri/src/note_checkboxes.rs`, checking that the line didn't change); from the list they're
  only toggled or opened at their line (`openNoteAtLine` of `useOpenNotes`), saving the notes with
  changes first and reloading them afterwards.
  - `todoTxt.ts` — reading and writing todo.txt lines with Tuxedo's extensions (`::persona`,
    `rec:`, `t:`, `note:`, subtasks with two spaces of indent), dates in UTC and the changes to the
    list (complete with its family and the next occurrence of a recurring one, delete, indent and
    outdent, replace a family, archive). Pure logic.
  - `listView.ts` — filters (the family's root decides; the persona can be on a subtask), the four
    sort orders with their groups and the tags with their count.
  - `naturalLanguage.ts` — «write it as you'd say it», ported from Tuxedo's `nl.rs` and extended
    to Spanish (hoy, mañana, el viernes, el 20, cada mes, todos los días, mostrar 3 días antes,
    proyecto X, prioridad alta…).
  - `useTaskList.ts` — the disk: reads with `read_text_if_exists` and saves with
    `save_note_to_disk` (both understand encrypted chambers); before writing it reads again and,
    if it changed outside, doesn't write (`changedOutside`). Undo keeps 50 texts. It receives a
    `TaskStore` so the test page can use memory.
  - `TasksView.tsx` (+ `.css`) — the view: header, three dug chambers (filters, list, details),
    the footer with the mode, and Tuxedo's keyboard (two-key shortcuts with 600 ms). `TaskDraft.tsx`
    is a family's draft (Insert and Normal modes, suggestions for `+ @ ::`, `/` menu, natural
    language preview) and `TaskDialogs.tsx` the dialogs (date with the diary's `Calendar`,
    recurrence, priority, tag, filters, palette, help, options). How the list looks (sort order,
    filters, panels, saved searches) is saved in the chamber's `opciones_de_tareas`
    (`taskOptions.ts`). The tag kinds (`proyecto`, `contexto`, `persona`) are also keys of those
    saved options, so they keep their names; `TAG_CLASS` gives each its CSS class.
  - `useOpenTaskCount.ts` — the count on the sidebar button.
  - Linked notes (`O`) are created in the chamber's `Tasks/` with `create_file_if_missing`.
  - Tested in `test/unit/tasks.test.ts`; `test/sidebar.html?tareas` shows it with an example
    `todo.txt` in memory (`?tareas=borrador`, `?tareas=ayuda`). If Tuxedo changes its format or
    its keys, check here.
- `src/icons.ts` — icons that can be chosen for pins: a selection of Lucide (ISC) copied here, by
  groups (`ICON_GROUPS`), plus the menus' ones (outside the groups); `src/Icon.tsx` draws them.
- `src/diary.ts` — `YYYY-MM-DD` dates, each daily note's initial title, days with a note (from the
  tree) and the call to `open_or_create_daily_note`. Daily notes go in the open chamber's `Daily/`.
- `src/language.tsx` — interface texts in English (default) and Spanish. Components read them
  with `useUiText()`; `main.tsx` provides `UiTextsContext` according to `Settings.idioma`. Every
  new visible text goes here, in both languages.
- `src/appearance.ts` — the appearance (colors, background and typography) of the whole anthill
  (`ajustes.json`: `colores_elegidos`, `fondo_propio`, `colores_fijos`, `tipografia`) or of a
  chamber (`apariencia` in its `.ant/` data, if `Settings.apariencia_por_camara`). `App` applies
  the visible one (`visibleAppearance` → `applyAppearance`; `main.tsx` only the anthill's on
  start). The background is solid (`fondo` and `fondo-bajo`) or a gradient (`fondo_propio`), never
  both; text colors follow the background except those in `colores_fijos`. Typography is CSS
  variables per part (`--editor-font`, `--sidebar-size`…) read by `App.css`, `editor/theme.ts`
  and `editor/writer.ts`. Tested in `test/unit/appearance.test.ts`. The panel is
  `src/settings/AppearancePanel.tsx` (Claude Design's design: whose it is, in a dug chamber, a
  preview and the Colors and Typography tabs); another chamber's is read and saved with
  `useChosenChamberOptions`.
- `src/colors.ts` — color variables that can be changed (`COLOR_VARIABLES`, by their saved name:
  `fondo`, `texto`, `acento`…, and `CSS_VARIABLE_OF_COLOR` gives each one's CSS variable:
  `--background`, `--text`, `--accent`…), ready-made themes (`THEMES`; the first, «Ant», is the
  default and the one in `App.css`) and `applyColors` (called by `applyAppearance` in
  `appearance.ts`). Also the custom background (`Settings.fondo_propio`: one to three wheel colors
  and the gradient's direction, in `--window-background` on `body`; the editor is transparent
  over it) and `paletteForBackground`, which adjusts text, dim, heading, accent and code by
  contrast (WCAG) when the background changes. The wheel is `src/settings/ColorWheel.tsx`
  (Settings → Appearance); it applies instantly and saves after a pause.
- `src/ContextMenu.tsx` — Ant's own right-click menu: options with an icon or ✓, separated in
  groups, ↑ ↓ and Enter, never leaving the window; it closes with a click outside, scroll or
  Escape. It's also the chamber selector's list. `App` blocks the system menu except in the editor
  and text fields (there it brings cut, copy, paste and the spellchecker).
- `src/noteHeadings.ts` — extracts a note's `#`…`######` headings (ignoring code blocks) and tells
  which heading the cursor is in.
- `src/folderTree.ts` — `TreeEntry` type and the call to `read_folder_tree`; path and tree
  utilities (`isInside`, `foldersContaining`, `findEntryByPath`, `markAsLeftToRight` to show paths
  cut at the start).
- `src/settings.ts` — the `Settings` type (the same as Rust's), reading, saving and listening for
  changes.
- `src/settings/SettingsModal.tsx` and `.css` — Settings as a dialog over the main window (not
  another window), with a full-width header (title and × to close) and below it two columns:
  areas on the left (`SETTINGS_AREAS`: General —language, anthill and chambers—, Editor
  —`EditorPanel.tsx`: what belongs to each chamber, see below—, Appearance —`AppearancePanel.tsx`,
  see `appearance.ts`—, Shortcuts —`ShortcutsPanel.tsx`: click a shortcut and press the new
  keys—) and the chosen area's panel on the right. If the window is narrow, the areas go on top.
  The Editor area (`EditorPanel.tsx`) draws the chamber being configured as a chamber dug in the
  soil (`DugHollow`) with everything of its own inside: its big name (the open one, or any other
  without opening it: `useChosenChamberOptions.ts` reads and saves its `.ant/` file directly), the
  presets as chips and tabs (Diary, Tasks, Writing, Page, Markdown, Code) with rows of switches
  (`role="switch"`) and their example; at the top, a search that filters across all of them. A new
  editor option is one more row in `rows`, with its tab. Outside the chamber, «On this computer»:
  the text width (`TextWidth.tsx`, `Settings.ancho_del_texto`, CSS `--text-width`), a line that's
  dragged in pixels and applies live (Settings turns transparent meanwhile, `.looking-at-text`);
  `null` is automatic by font and `0`, the full width. And «Notes in tabs»
  (`Settings.notas_en_pestanas`). The box measures at most 920 × 680 (Claude Design's design).
  Changes are saved instantly; Escape, Cmd+W or a click outside close it. The dialogs' frame
  (`.modal-backdrop`, `.modal`) is in `App.css`. To add a setting: a field in `Settings` (TS and
  Rust, with `#[serde(default)]` and its Spanish disk name in `#[serde(rename = "…")]`) and its
  control in the panel.
- `src/App.css` — the theme's color variables (`--background`, `--text`, `--accent`, …) and the
  layout. To change colors, touch the variables, not the components. The colors the user chooses
  (`Settings.colores_elegidos`) override these variables; a new theme goes in `THEMES`.
- `src/editor/Editor.tsx` — mounts CodeMirror 6 with history, search (Cmd+F), Markdown and code
  block highlighting. A single view for all notes: each note keeps its `EditorState` (text, cursor,
  history) and it's swapped when changing notes; up to `REMEMBERED_NOTES_LIMIT` notes are
  remembered even if closed. It exposes (`EditorControl`) `showNote`, `forgetNote`,
  `getNoteText`, `replaceTextFromDisk` (minimal change, outside the history and without notifying
  as if typed), `moveCursorTo` and `focus`.
- `src/editor/writer.ts` — writer mode (Settings → Editor, on by default): typographic
  replacements while typing (`typographicReplacement`, tested separately), Backspace undoing them,
  book font and spellchecker.
- `src/editor/markdownView.ts` — the Markdown view: hides the marks (headings `#`, `**`, `*`,
  `~~`, backticks, `[…](…)`, `>`) and draws bullets, task checkboxes (toggled with a click) and
  separators; on the cursor's line the marks show again, except the checkbox, which stays while
  the cursor doesn't touch `- [ ]` (it appears as soon as it's typed). It comes from the syntax
  tree and only from the visible lines. Each part is an option of the chamber's editor. It goes in
  a `Compartment` of `Editor.tsx` (`editorConfiguration` prop); it never touches already written
  text nor code, HTML, URLs or the YAML front matter.
- `src/editor/programmer.ts` — code helpers: typing ``` and Enter closes the code block by itself
  (if it wasn't closed, according to the syntax tree; tested in `test/unit/programmer.test.ts`),
  closes brackets (and quotes if the typographic ones aren't on; `@codemirror/autocomplete`),
  highlights the matching pair and gives the visible code blocks a background. Each one separately.
- **Editor options per chamber** (`EditorOptions` in `settings.ts`): the writer's typography and
  page plus the code helpers, all independent and combinable; saved in the chamber's data
  (`opciones_del_editor`; without them, those of the settings' `modo_escritor`; the old shape,
  `editor: { modo }`, is converted with `chamberEditorOptions`). The presets (`EDITOR_PRESETS`:
  writer, programmer, simple) only check them at once; `matchingPreset` says which one is chosen
  (tested in `test/unit/editorOptions.test.ts`). Settings → Editor shows the presets at the top
  and all the options below. `Editor.tsx` mounts them in a `Compartment` (`modeExtensions`: the
  writer's and the programmer's that are on).
- `src/editor/theme.ts` — CodeMirror theme and Markdown colors, reading the CSS variables. The
  editor decoration classes are `cm-…` (`cm-task-checkbox`, `cm-inline-code`, `cm-image`…).
- **Images in notes**: they're dragged into the window or pasted, and show below their line
  without hiding the Markdown.
  - `src/editor/imagesInText.ts` — finding images in a line (`![…](…)`, with `< >` or `%20`, and
    Obsidian's `![[…]]`), resolving their path from the note's folder and writing the link of a
    new one (tested in `test/unit/images.test.ts`).
  - `src/editor/images.ts` — CodeMirror extension: one block widget per image. Only the lines
    that change are checked. The editor knows where the visible note is (`changeNoteLocation`,
    `visibleNotePath` prop). It reads the files with Tauri's `asset:` protocol, allowing each
    image's folder first.
  - `src/editor/useNoteImages.ts` — what's dragged (Tauri `onDragDropEvent`, with paths) and
    what's pasted: copies or saves into `Images/` next to the note (an image already in the
    anthill is linked where it is) and inserts the link with `insertOnOwnLine`. Dropping a note
    opens it.
  - `src-tauri/src/images.rs` — copying, saving what's pasted (raw bytes, like
    `save_binary_file`), allowing folders for the `asset:` protocol and finding Obsidian's by
    name. It never overwrites an image (`-2`, `-3`…). It requires the `protocol-asset` feature of
    `tauri` and `assetProtocol.enable` in `tauri.conf.json` (with an empty scope: folders are
    allowed one by one).
  - «Compile and export» doesn't include images in the Word or PDF yet.
- `src/compile/` — «Compile and export» (File menu, Cmd+Shift+E; Rust emits `open-compile` and
  `App` opens the dialog). Without external dependencies or programs:
  - `Compile.tsx` and `.css` — the dialog: folder, chapters (include, order), title, author,
    format, style and options; it remembers everything per folder in the chamber's data (`.ant/`).
  - `model.ts` — Markdown → book (chapters, paragraphs with styles, headings, scenes) with the
    Lezer parser; each line is a paragraph, `%% %%` and YAML are left out, optional typography.
  - `docx.ts` — Word written by hand (WordprocessingML), with Word styles (Title, Heading 1…).
  - `pdf.ts` — PDF written by hand with PDF's Times fonts (not embedded): layout, justification,
    orphans, header or folio. `metrics.ts` has the widths (Adobe AFM).
  - `format.ts` — «manuscript» and «book» styles, page sizes and cover texts.
  - `zip.ts` — minimal ZIP (CRC-32, `CompressionStream`) for the .docx.
  To try without the app: `node --experimental-strip-types` can import these modules (they use
  explicit `.ts`), and `test/compile.html` shows the dialog with example data.
- `src/noteFiles.ts` — open/save dialogs and calls to `read_note_from_disk`, `save_note_to_disk`,
  `save_binary_file` and `show_file_in_folder`.
- `src-tauri/src/lib.rs` — builds the app: dialog plugin, menu (each custom item emits its event
  to the main window), commands `read_note_from_disk`, `read_text_if_exists` (`None` if missing;
  the `todo.txt`), `create_file_if_missing` (with its folders; the tasks' notes),
  `save_note_to_disk` (atomic save with a temporary file + rename), `save_binary_file` (raw bytes
  in the body and the path in the `path` header), `show_file_in_folder` and `quit`. Command
  arguments are snake_case in Rust and camelCase from the interface (`file_path` ↔ `filePath`), as
  Tauri converts them. When quitting is requested (Cmd+Q, Dock) it doesn't quit right away: it
  emits `before-quit` so the interface saves, and quits when it calls `quit` (or after 3 s).
- `src-tauri/src/menu.rs` — custom menu in English or Spanish according to `Settings.idioma` (Ant
  with «Welcome to Ant…» and «Settings…» Cmd+, · File with «New Chamber…» Cmd+Shift+N and
  «Compile and Export…» Cmd+Shift+E · Edit · Window); `EVENTS` says which event each item emits
  and `rebuild` builds it again when another language or other shortcuts are saved (its own, from
  `Settings.atajos_de_teclado`). It doesn't include «Close window»: Cmd+W doesn't close the main window.
- `src-tauri/src/settings.rs` — settings in `ajustes.json` in the app's config folder, written with
  `write_atomic`; saving emits `settings-changed`. If the file is damaged, it keeps a copy
  (`ajustes-ilegibles.json`) before using the defaults. Fields are English in the code and keep
  their Spanish names on disk (`#[serde(rename)]`; a test checks them). Fields that were renamed
  on disk are still read under their previous name (`#[serde(alias)]`: `carpeta` and
  `hormiguero_abierto` → `hormiguero`, `iconos` → `iconos_de_fijados`, `autor` →
  `nombre_del_autor`, `compilaciones` → `opciones_de_compilacion_por_carpeta`…; the old
  `hormigueros` list is ignored), with tests. `pinned`, `pin_icons` and
  `compile_options_by_folder` remain only to move them into each chamber's `.ant/`.
- `src-tauri/src/diary.rs` — `open_or_create_daily_note`: uses the existing `Daily` folder
  (ignoring case) or creates it, and creates `YYYY-MM-DD.md` if missing (it never overwrites a
  note) and returns the path. It only accepts `YYYY-MM-DD` dates. It has tests (`cargo test`).
- `src-tauri/src/anthill_data.rs` — `read_chamber_data` and `save_chamber_data`: each chamber's
  file in the anthill's `.ant/camaras/` (see «`.ant/` folder» above), with tests.
- `src-tauri/src/folders.rs` — `read_folder_tree`: tree of notes (.md, .markdown, .txt), without
  hidden ones, `node_modules` or `target`, leaving out folders without notes except completely
  empty ones (a just-created one has to show) (`TreeEntry`, in camelCase to the interface), or only
  the loose notes (`only_loose_notes`, the «Entrance»). `list_chambers`: the anthill's top-level
  folders, even if empty, and before them «.» if there are loose notes at the root.
  `create_new_folder`: creates the anthill's or a chamber's folder (it never uses an existing one).
  `rename_chamber`: renames the folder and its data in `.ant/`, without overwriting an existing
  chamber or data. `create_new_note`: creates an empty note without overwriting another
  (`create_new`). With tests.
- `src-tauri/tauri.conf.json` — name, identifier and main window. The native title bar is hidden
  (`titleBarStyle: "Overlay"`, `hiddenTitle`): the window buttons float over the `.drag-strip`,
  which is used to drag the window.
- `src-tauri/capabilities/default.json` — permissions of the `main` window (the only one). When
  adding a plugin or a window, add them here.

- `patches/` — dependency patches (`pnpm patch`, registered in `pnpm-workspace.yaml`).
  `@codemirror/view`: when selecting by dragging to the edge, CodeMirror scrolls in jumps every
  50 ms (`setInterval`, ~20 fps, it looks choppy); the patch does it every frame with
  `requestAnimationFrame`, and 2.5 times faster (`VELOCIDAD_ARRASTRE`). When updating
  `@codemirror/view` the patch has to be redone (`pnpm patch @codemirror/view@<version>`, look for
  `Parche de Ant` in `dist/index.js` and `.cjs`).
- `test/editor.html` — test page outside Tauri (`pnpm dev`, then
  `http://localhost:1420/test/editor.html`): the same editor with a long note, an fps meter and
  checkboxes to turn extensions off. Useful to compare engines (Safari/Chrome/Firefox).
- `test/unit/*.test.ts` — automated tests (`pnpm test`) of the logic that doesn't depend on the
  window: a note's headings and count, pin keys, open notes, anthill and chambers, folder tree,
  diary, colors, writer mode and «Compile and export» (from Markdown to the book, ZIP, PDF and
  Word). When that logic changes, add or adjust its test. Node runs them without compiling
  (`--experimental-strip-types`), so the modules they test must import types with `import type` /
  `type …` and the other `src/` modules with their explicit `.ts`; logic that should be tested
  goes in a `.ts`, not inside a `.tsx` component (that's why `src/textCount.ts` exists).
- `test/compile.html` — the «Compile and export» dialog with an example folder (`?es` in Spanish,
  `?libro` with saved options). To review its design; exporting doesn't work outside Tauri.
- `test/images.html` — the editor with a note with images: one inline (shows) and two that can't
  be read outside Tauri (they stay with their dim name).

- `website/` — website on GitHub Pages (https://caracolaracol.github.io/ant/), built with Astro
  and npm (not pnpm; it has its own `package-lock.json`). `npm run dev` / `npm run build` inside
  `website/`. It's published by itself with `.github/workflows/website.yml` when changes are
  pushed to `main`. The website's code is in English too; its pages and texts are in both languages, and the Spanish pages keep their Spanish URLs (`/ant/es/documentacion/`, `/ant/es/novedades/`).
  - **Languages**: English by default (`/ant/`, `/ant/documentation/`) and Spanish under
    `/ant/es/`, with an EN / ES selector. Both languages' texts go together in each component with
    `t('english', 'español')` (`lib/site.ts`); the pages in `pages/` only choose the language.
  - **Message**: Ant is a simple, smart and distraction-free place to write: first for writers
    (stories, novels), then for anyone who takes notes and for developers. Left can be mentioned
    as inspiration (with credit to Hundred Rabbits), but never as competition or in comparisons.
  - **Home** (`components/Home.astro`): anthill theme. Each `<section class="chamber">` is a
    chamber joined by a tunnel. On wide screens `lib/anthill.ts` arranges them in floors of
    three in a zigzag (right, down, left, down…) and the wheel, the trackpad and the arrows move
    the view along a path that follows the tunnel (`lib/trail.ts`) and turns smoothly down at the
    end of each floor; there's no manual scroll. A chamber with `data-branch` («Encrypted
    chambers») sits in a dead-end branch next to the previous one: it's reached with a chevron
    (`.detour`, in `layouts/Nest.astro`) and without its own hole. On narrow screens (≤ 720 px)
    everything goes in a column with normal vertical scroll; without JavaScript, a horizontal row.
    The tunnel is drawn by `drawTunnel` (`lib/dig.ts`) along the lines the path gives it.
  - **What's new** (`components/Changelog.astro`, `/ant/changelog/` and `/ant/es/novedades/`): what
    each version brought, in plain words, shaped like the documentation (index of versions on the
    left). `lib/changelog.ts` reads it at build time from each version's `<!-- web -->` block in
    `CHANGELOG.md` (that's why `website.yml` also publishes when the CHANGELOG changes).
  - **Documentation** (`components/Documentation.astro`): vertical, a single giant chamber
    (`.hollow.giant`) touching the window's edges, with a fixed index and one topic after
    another. When something in the app changes (shortcuts, settings, commands), update it in both
    languages.
  - The chambers' and the tunnel's edges are imperfect, as if dug: drawn by `lib/dig.ts` in SVG
    (with a fixed seed per chamber); without JavaScript the CSS rounded edges remain.
  - The «The anthill» chamber on the home page shows a screenshot of the anthill and the chambers
    of Settings → General (`src/assets/settings-chambers-en.png` and `-es.png`, at 2x). If those
    Settings change, take it again with headless Chrome: `--headless=new
    --force-device-scale-factor=2 --window-size=540,600 --default-background-color=00000000
    --screenshot=…` on `http://localhost:1420/test/sidebar.html?ajustes&captura` (and `&es`), with
    `pnpm dev` running.
  - **Outside** (`components/Outside.astro`): the home page starts on the surface, with «Enter the
    nest» and a button to go down over the mound, without the upper surface or the path. The
    outside is a dot screen (`lib/outsideDots.ts`): an even grid of equal, still dots on a dark
    background, with a subtle edge of their same color; only each one's color changes, and WebGL
    computes it. The view is at ground level, as through a wide-angle lens (`toLens` and
    `WIDE_ANGLE`, also in the shader: the lens center is on the ground next to the mound, so
    the HTML still lines up; the horizon curves into a dome; the sun and the moon are measured
    almost on screen, `fromLens` and `DISC_DISTORTION`, so they don't look oval):
    giant grass swaying in front, the mound, a meadow to the horizon (the anthill's mouth is also
    made of dots: `inMouth`, as wide as the tunnel, with an edge of dug soil and ants going in
    and out, `hasAnAnt`; the `.outside-hole` SVG remains only without WebGL) and the snowy
    mountain range far away (with some low clouds stuck to the hills), with light and hue noise in
    each zone (none of a single color); the sun with an almost white core, an orange edge and a
    corona, the moon with a faint halo, directional light from the sun or the moon
    (`uLightSource`, `lightFrom`: each thing lights up on the side facing the source) and a
    trail of light under it in the meadow (`lightTrail`; at night, silvery moonlight), and only
    once, on arrival, a green mantis that crosses walking in jerks through the grass in front
    (some blades stay in front of it; its size keeps it under the title); a day passes in two
    minutes (with its colors; it starts at the visitor's time) and the title changes color with
    the sky. Without WebGL a plain sky remains. Below the ground goes a strip of soil with the
    tunnel and the colony sits right below, out of view; the colony's tunnel starts at the top
    center (`lib/anthill.ts`) to follow the outside one. The state is the `outside` class on
    `<html>` (set by an inline script in `Nest.astro`, except with #anchor), `entering` during the
    descent and `leaving` during the ascent (on going down, the path goes back to the first
    chamber with the `enter-colony` event and the wheel stays blocked while the gesture
    that triggered the descent lasts, so the trackpad's inertia doesn't move along the tunnel): a
    chevron in the tunnel that goes down to the first chamber (`.up-to-surface`, placed
    by `lib/anthill.ts`) goes back outside. The states' styles are in `global.css`. Without
    JavaScript it starts inside.
  - **Big screens**: past about 1500 × 940 everything grows. An inline script in `Nest.astro` sets
    `--scale` (1 to 2) and `--home-scale` (the first chamber, a bit more) on `<html>`;
    each chamber's content, the surface and the path grow with `zoom` (on the hollow's children,
    not on the hollow: that way the path still measures in real pixels with `offsetWidth`), and
    the tunnel (`dig.ts`), the mound and the outside hole grow with the same scale. A new `zoom`
    on an element the path measures throws it off.
  - On the home page, the chambers' outlines are drawn in the same SVG as the tunnel, under a
    single shadow (`drawTunnel` with `withChambers`, with `<use>`): that way the tunnel enters
    each chamber without the edge's shadow line. The app's welcome doesn't use it.
  - The first chamber of the home page shows the icon's head made of text dots (`•` and `·`),
    animated: `lib/dotHead.ts` computes it with the same shapes as `marca/ant-icono.svg`
    (if the icon changes, change them there too); the still frame comes out at build time and
    `Home.astro`'s script animates it at 12 frames per second while it's visible.
  - The background soil is `src/assets/soil.svg`: random grains and pebbles (fixed seed)
    generated by `website/scripts/soil.mjs`; to change it, edit the script and run it with node.

- `marca/` — the app's icon (a flat ant face in SVG, a 1024 PNG and a script); see
  `marca/README.md` to regenerate `src-tauri/icons/`. It follows Mantis's visual system
  (`~/Code/meeting-recorder`).

Keep this section up to date when folders or modules are added.

## Interface

- Simple and minimal: the main window is for writing. What isn't writing (changing anthill,
  options, modes) goes in Settings or the menu, not as buttons in the sidebar, the editor or the
  status bar. Don't add toolbars.
- An exception asked for on purpose: the chamber selector at the top of the sidebar, with the
  Tasks button (only if there's a task list) and the Settings gear to its right, in the same row.
  The buttons that were tried in the top strip were removed on request: creating notes and folders
  goes through Cmd+N and the right click. Don't add buttons without being asked. The task list
  does have its button bar (like Tuxedo), inside its view.

## Code language

- The code is in English: names, comments, CSS classes and variables, test names. The interface
  texts are in English and Spanish (`src/language.tsx`). `docs/glossary.md` has the vocabulary
  (anthill, chamber, entrance, pinned, diary…) and what keeps its Spanish name.
- What's saved on disk keeps its Spanish names: the fields of `ajustes.json` and `.ant/`, and the
  values saved inside them (color names, shortcut and theme ids, options, the tag kinds of the
  task options). In Rust those fields carry `#[serde(rename = "…")]`; in TypeScript the types
  that mirror them keep the Spanish keys. Renaming one needs a migration that keeps reading the
  old name (`#[serde(alias = "old_name")]`) and a plan for older versions. Beware of
  `as Record<string, …>`: it hides keys that no longer match from the compiler.
- The website (`website/`) is in English too. Its public URLs don't change: the Spanish pages
  and their anchors keep their Spanish names (`/ant/es/novedades/`, `#instalar`).

## Names in the code

- Variables, constants, functions, components, types and files with **descriptive** names, even if
  long: it should be clear what something is or does without reading the code that uses it.
  Better `saveNoteToDiskNow` than `saveNow`, `uiText` than `tx`, `openNote` than `n`, `event`
  than `e`, `hasUnsavedChanges` than `dirty`.
- No abbreviations or single letters, not even in short arrow functions (`(note) => note.path`,
  not `(n) => n.path`). The only exceptions: `i` / `j` as the index of a loop of a few lines and
  `x` / `y` for coordinates.
- Booleans read as a question (`isOpen`, `hasFile`, `hasChambers`) and functions start with a
  verb (`openDailyNote`, `removeAnthillFromList`).
- When touching code that still has short names, rename them right then.

## Comments in the code

- At the top of each file, a comment saying what the file does and what role it plays in the app.
- Above each function, component and non-trivial block, a comment explaining what it does and,
  when it isn't obvious, why it does it that way.
- Write comments in English.
- When you change code, update its comments so they keep describing what the code really does.

## License

- GNU General Public License version 3 only (`LICENSE`), © 2026 Agustin Rojas. Use the SPDX ID
  `GPL-3.0-only` in `package.json`, `website/package.json` and `src-tauri/Cargo.toml`. Releases
  through v0.5.5 retain their original MIT license; don't rewrite or move their tags.
- Preserve third-party license notices in `THIRD_PARTY_LICENSES.md`. In particular, `src/tasks/`
  ports Tuxedo (MIT) and identifies it in `/*! … */` notices. `tauri.conf.json` copies `LICENSE`
  and `THIRD_PARTY_LICENSES.md` into the app (`bundle.resources`). Make the corresponding source
  available with each GPLv3 binary release.

## Git

- Don't add AI assistants' `Co-Authored-By` lines to commits or PRs.
- `.git-blame-ignore-revs` lists the commits of the move to English (renames only): run
  `git config blame.ignoreRevsFile .git-blame-ignore-revs` so `git blame` skips them.
