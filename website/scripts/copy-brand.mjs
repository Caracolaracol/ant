// Copies the app icon (`marca/ant-icono.svg`, the single source) to `public/` before `dev` and
// `build`, so the website always uses the same icon as the app.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
mkdirSync(join(here, '..', 'public'), { recursive: true });
copyFileSync(join(here, '..', '..', 'marca', 'ant-icono.svg'), join(here, '..', 'public', 'ant-icono.svg'));
