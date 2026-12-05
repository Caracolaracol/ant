<div align="center">

<img src="marca/ant-icono.svg" width="112" alt="Ant's icon: a yellow ant face on a dark background">

# Ant

**A simple, distraction-free place to write.**<br>
Markdown notes, saved as plain text files on your computer.

[![Latest version](https://img.shields.io/github/v/release/Caracolaracol/ant?label=version&color=e5ea15&labelColor=1d1d20)](https://github.com/Caracolaracol/ant/releases/latest)
[![Platforms](https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-1d1d20?logo=tauri&logoColor=e5ea15)](https://github.com/Caracolaracol/ant/releases/latest)
[![GPLv3 license](https://img.shields.io/badge/license-GPLv3-e5ea15?labelColor=1d1d20)](LICENSE)

[**Download**](https://github.com/Caracolaracol/ant/releases/latest) ·
[Website](https://caracolaracol.github.io/ant/) ·
[Documentation](https://caracolaracol.github.io/ant/documentation/) ·
[What's new](https://caracolaracol.github.io/ant/changelog/)

<br>

<img src=".github/screenshots/window.png" alt="Ant with a novel open: on the left, the Novel chamber with its calendar, its pins and its chapters; at the top, the open notes as tabs; in the middle, a chapter with headings, dialogue and a task list" width="900">

</div>

---

Ant is a desktop app for taking notes, made first for people who write (short stories, novels,
journals) and then for anyone who takes notes or writes code. One window, the text and a sidebar:
nothing else in sight while you write.

- **Your notes are yours.** They are plain `.md` files in a folder on your computer. No database,
  no accounts, no required cloud: open them with any editor and sync them however you like.
- **Light and fast.** Ant is built with [Tauri](https://tauri.app), which uses the system's web
  view instead of shipping its own browser: it weighs a few MB, and typing stays smooth even with
  a whole novel in a single note.
- **It adapts to what you write.** Each part of your life gets its own space, with its own editor:
  a book font and smart quotes for the novel, code blocks that close themselves for work.

## What it does

### 🐜 An anthill with chambers

All your notes live in an **anthill**: a folder on your computer, a new one or one you already have
(like your Obsidian vault). Inside it, each **chamber** is a folder for one context: your personal
notes, a novel, your work. The sidebar shows one chamber at a time, with its own pins, its own
diary, its own editor and even its own colors.

```text
Anthill/
├── Novel/                  ← a chamber
│   ├── Book I/
│   │   ├── 01 - The anthill.md
│   │   └── 02 - The rain.md
│   └── characters.md
├── Personal/
│   └── Daily/2026-12-02.md ← its diary
├── Vault/                  ← an encrypted chamber
└── .ant/                   ← pins and options of each chamber
```

### ✍️ Made for writing

- **Markdown view**: headings without `#`, bold without `**`, links showing only their text,
  bullets, separators, images, and task checkboxes you tick with a click. On the cursor's line the
  marks show again so you can edit them.
- **Writer mode**: smart quotes (“ ” or « » depending on the language), em dashes, ellipses and
  arrows as you type, with a book font and spell checking. Backspace right after undoes the change.
- **Automatic saving**, a moment after you stop typing. If a note changes in another app, Ant shows
  the new text and never overwrites your changes.
- **Images**: drag or paste them and they show below their line, with a plain Markdown link.
- **Notes in tabs** (optional), to keep several open at once.
- **Diary** with a calendar: one note per day, per chamber or for the whole anthill.

### ✅ Tasks, in plain text

Turn on a **task list** in Settings → Editor → Tasks, one per chamber or one for the whole
anthill: a `todo.txt` with priorities, due dates, recurring tasks, subtasks, projects and people,
in the format of [Tuxedo Task](https://github.com/Caracolaracol/tuxedo-task), so you can open it
with either app. The Tasks button next to the chamber selector (<kbd>⌘</kbd> <kbd>T</kbd>) shows it
where the text is, with Tuxedo's keyboard shortcuts. Add a task by writing it as you'd say it
("pay rent every month on the 5th, project home"), and, if you want, the list also gathers the
`- [ ]` checkboxes you write in your notes.

### 📚 From notes to a book

**Compile and Export** (<kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>E</kbd>) joins the notes of a folder as the
chapters of a book and exports it to **Word** or **PDF**, with no external programs: as a
**standard manuscript** (what publishers, agents and contests ask for) or as a **book** (A5,
justified). Ant remembers the options of each folder.

### 🔒 Encrypted chambers

A chamber can be protected with a password, for example to keep your passwords. Every note and
image in it is stored encrypted on disk with the standard [age](https://age-encryption.org) format,
so nobody who uses your computer or gets into your cloud can read them. If you forget the
password, there is no way to recover it, and Ant says so clearly before encrypting.

### 🎨 Make it yours

<table>
  <tr>
    <td width="50%"><img src=".github/screenshots/settings-editor.png" alt="Settings → Editor: the Novel chamber drawn as a chamber dug into the earth, with its presets and its options in tabs"></td>
    <td width="50%"><img src=".github/screenshots/settings-appearance.png" alt="Settings → Appearance: a tiny Ant that previews the colors, the themes and the background"></td>
  </tr>
  <tr>
    <td><b>An editor per chamber.</b> Three presets (Writer, Programmer, Simple) to start with, and every option can be changed on its own.</td>
    <td><b>Appearance.</b> Themes, a solid or gradient background, fonts and sizes, for the whole anthill or chamber by chamber.</td>
  </tr>
</table>

Also: pins as icons at the top of the sidebar, Ant's own right-click menu, find and replace,
keyboard shortcuts you can change, and the interface in **English** or **Spanish**.

## Download

Get the latest version from [**Releases**](https://github.com/Caracolaracol/ant/releases/latest):

| System | File |
|---|---|
| **macOS** (Apple Silicon and Intel) | `Ant_x.y.z_universal.dmg`: open it and drag Ant to Applications |
| **Windows** | `Ant_x.y.z_x64-setup.exe` or the `.msi` |
| **Linux** | `.AppImage`, `.deb` (Debian, Ubuntu) or `.rpm` (Fedora) |

> [!NOTE]
> Ant is not signed by Apple or Microsoft, so the first time the system warns you.
> **macOS**: try to open it, then go to System Settings → Privacy & Security → Open Anyway.
> **Windows**: More info → Run anyway.

What each version brought is in [**What's new**](https://caracolaracol.github.io/ant/changelog/), in
plain words, and with every technical detail in the [CHANGELOG](CHANGELOG.md).

## Shortcuts

These are the defaults: change them in Settings → Shortcuts. On Windows and Linux, use
<kbd>Ctrl</kbd> instead of <kbd>⌘</kbd>.

| Shortcut | Action | | Shortcut | Action |
|---|---|---|---|---|
| <kbd>⌘</kbd> <kbd>N</kbd> | New note | | <kbd>⌘</kbd> <kbd>\\</kbd> | Show or hide the sidebar |
| <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>N</kbd> | New chamber | | <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>]</kbd> / <kbd>[</kbd> | Next / previous note |
| <kbd>⌘</kbd> <kbd>O</kbd> | Open a note | | <kbd>⌘</kbd> <kbd>W</kbd> | Close the tab (with notes in tabs) |
| <kbd>⌘</kbd> <kbd>S</kbd> | Save now | | <kbd>⌘</kbd> <kbd>F</kbd> | Find and replace |
| <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>S</kbd> | Save as | | <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>E</kbd> | Compile and export |
| <kbd>⌘</kbd> <kbd>,</kbd> | Settings | | <kbd>⌘</kbd> <kbd>Z</kbd> / <kbd>⇧</kbd> <kbd>Z</kbd> | Undo / redo |
| <kbd>⌘</kbd> <kbd>T</kbd> | Show or hide the tasks | | | |

## Development

You need stable [Rust](https://www.rust-lang.org/tools/install), Node.js 22 or newer,
[pnpm](https://pnpm.io/installation) and the [system libraries Tauri needs](https://v2.tauri.app/start/prerequisites/).
Want to help? Read [CONTRIBUTING.md](CONTRIBUTING.md).

```sh
git clone https://github.com/Caracolaracol/ant.git
cd ant
pnpm install
npm ci --prefix website   # the app reuses some of the website's code
pnpm tauri dev      # opens the app with hot reload
```

| Command | What it does |
|---|---|
| `pnpm build` | Type-checks and builds only the interface (quick to check changes) |
| `pnpm test` | Tests for the interface logic (`test/unit/`) |
| `cd src-tauri && cargo test` | Tests for the Rust side |
| `pnpm tauri build` | Builds the installers in `src-tauri/target/release/bundle/` |
| `cd website && npm run dev` | The website (Astro), with its own `package-lock.json` |

### How it is built

| Part | With | Where |
|---|---|---|
| Window, disk, menus and encryption | [Tauri 2](https://tauri.app) (Rust) | `src-tauri/` |
| Interface | React 19 + TypeScript + Vite | `src/` |
| Editor | [CodeMirror 6](https://codemirror.net) | `src/editor/` |
| Website and documentation | [Astro](https://astro.build), on GitHub Pages | `website/` |
| Icon | Flat SVG | `marca/` |

[`AGENTS.md`](AGENTS.md) describes every file and the project's conventions. The code is written
in Spanish: descriptive names, and a comment at the top of every file and function. Visible
changes go in the CHANGELOG, in English, along with a plain-words version for the website.

To publish a version, bump the number in `package.json`, `src-tauri/tauri.conf.json` and
`src-tauri/Cargo.toml`, move "Unreleased" into its own section of the CHANGELOG and push the
`vX.Y.Z` tag: GitHub Actions builds for macOS, Windows and Linux and publishes the release.

## Thanks

The idea of one window, the text and a sidebar comes from
[Left](https://github.com/hundredrabbits/Left), by [Hundred Rabbits](https://100r.co). Ant is
written from scratch and shares no code with Left. The task list follows
[Tuxedo Task](https://github.com/Caracolaracol/tuxedo-task), a fork of
[Tuxedo](https://github.com/webstonehq/tuxedo) by Webstone Technologies Inc, and ports part of its
code (MIT; see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)). Icons are from
[Lucide](https://lucide.dev), and encryption uses the [age](https://age-encryption.org) format.

## License

Copyright © 2026 Agustín Rojas. The current source is licensed under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`). Releases through v0.5.5 remain available under their original MIT license. [Third-party notices](THIRD_PARTY_LICENSES.md) still apply.
