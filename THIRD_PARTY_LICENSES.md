# Third-party licenses

Ant's current source is licensed under [GPLv3 only](LICENSE). Third-party material retains its
own licenses. Notices for code copied or adapted directly in this repository appear below.

## MIT-licensed material

Ant's task list (`src/tasks/`) follows the `todo.txt` format, extensions and keyboard of
[Tuxedo Task](https://github.com/Caracolaracol/tuxedo-task), a fork of
[Tuxedo](https://github.com/webstonehq/tuxedo) by Webstone Technologies Inc. Some of its logic
(natural-language task entry, recurrence and threshold dates, filters and sorting) is ported from
Tuxedo's Rust source to TypeScript.

The patch under `patches/` adapts part of [CodeMirror View](https://github.com/codemirror/view).
Some of the Lucide icons copied in `src/icons.ts` derive from [Feather](https://feathericons.com/).
The following notices apply to their respective works:

```
MIT License

Tuxedo: Copyright (c) 2026 Webstone Technologies Inc
CodeMirror: Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others
Feather: Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Lucide

`src/icons.ts` contains icons from [Lucide](https://lucide.dev/). The Feather-derived icons are
covered by the MIT notice above; the other Lucide icons use this notice:

```
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```
