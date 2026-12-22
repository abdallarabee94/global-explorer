// The project archive keeps the map data once, in dist/web. A build from the archive copies it back first.
import { cpSync, existsSync } from 'node:fs';
for (const d of ['data', 'flags']) if (!existsSync(`src/web/public/${d}`) && existsSync(`dist/web/${d}`)) cpSync(`dist/web/${d}`, `src/web/public/${d}`, { recursive: true });
