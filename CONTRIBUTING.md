# Contributing to Ant

Thanks for wanting to help. Ant is a small, quiet app for writing: contributions that keep it
simple, fast and focused on the text are the most welcome.

Issues and pull requests can be written in **English or Spanish**.

## Before you start

- **Bugs:** open an issue with the bug template, or send a pull request directly if the fix is small.
- **New features or interface changes:** open an issue first to talk about it. Ant is minimal on
  purpose: the main window is for writing, and options live in Settings or the menu, not as new
  buttons. It's better to agree on the idea before you spend time on the code.
- Look for issues labelled `good first issue` or `help wanted` if you want a place to start.
- **Security problems** (especially anything about encrypted chambers): don't open a public issue,
  see [SECURITY.md](SECURITY.md).

## Setting up

You need:

- stable [Rust](https://www.rust-lang.org/tools/install);
- Node.js 22 or newer and [pnpm](https://pnpm.io/installation);
- the system libraries Tauri needs: see the
  [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (on macOS, the Xcode command
  line tools; on Linux, WebKitGTK and friends; on Windows, WebView2 and the C++ build tools).

```sh
git clone https://github.com/<you>/ant.git   # your fork
cd ant
pnpm install
npm ci --prefix website   # the app reuses some of the website's code
pnpm tauri dev            # opens the app with hot reload
```

Some parts can be checked in a normal browser without Tauri: run `pnpm dev` and open
`http://localhost:1420/test/sidebar.html` (sidebar, Settings, task list), `test/welcome.html`
(welcome screens), `test/editor.html` or `test/compile.html`.

## Before sending a pull request

Run the same checks as the CI:

```sh
pnpm test                          # interface logic tests
pnpm build                         # type check and build
cd src-tauri && cargo test         # Rust tests
npm run build --prefix website     # only if you changed the website
```

And:

- **Tests:** if you change logic, add or update its test in `test/unit/` (or the Rust
  tests next to the code).
- **Changelog:** if the change is visible to people who use the app, add a line under
  `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md), in English.
- **Screenshots:** if you change the interface, add a screenshot or a short video to the pull
  request.
- **Size:** keep pull requests focused, one change each.

## Code conventions

[AGENTS.md](AGENTS.md) describes every file and folder and the project's conventions in detail.
The essentials:

- **Language:** the code is in English: names, comments, CSS and test names
  ([docs/glossary.md](docs/glossary.md) has the vocabulary: anthill, chamber, pinned…). Fields
  saved on disk (`ajustes.json`, `.ant/`) and the values inside them keep their Spanish names, so
  every version of Ant reads the same files. The website's Spanish pages keep their Spanish URLs.
  `git config blame.ignoreRevsFile .git-blame-ignore-revs` makes `git blame` skip the rename commits.
- **Names:** descriptive names, even if long: `saveNoteToDiskNow`, not `saveNow`. No
  abbreviations or single letters, except `i`/`j` for short loops and `x`/`y` for coordinates.
  Booleans read as questions (`isOpen`, `hasChambers`) and functions start with a verb.
- **Comments:** in English. A comment at the top of each file says what it does; each function and
  non-trivial block explains what it does and, when it isn't obvious, why.
- **Text in the interface:** every visible text goes in `src/language.tsx`, in English and Spanish.
- **Encrypted chambers:** anything that reads or writes files in a chamber must go through
  `read_file` / `write_file` on the Rust side, or encrypted chambers break.
- **Performance:** nothing that runs on each keystroke may grow with the length of the note, and
  Rust commands that touch the disk run off the main thread (`in_background`).
- **Data on disk:** fields saved in `ajustes.json` or `.ant/` are not renamed without migrating
  existing files (`#[serde(alias = "…")]` in Rust).

## Releases

Releases are published by the maintainer: bump the version, move "Unreleased" into its own section
of the changelog and push a `vX.Y.Z` tag. You don't need to do anything about versions in your pull
request.

## License

By contributing, you agree to license your contributions under the
[GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`), like Ant's current source.
Preserve notices for any third-party code you include.
