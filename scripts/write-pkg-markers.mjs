import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

writeFileSync(
  join('dist', 'esm', 'package.json'),
  JSON.stringify({ type: 'module' }, null, 2) + '\n',
  'utf8',
);

writeFileSync(
  join('dist', 'cjs', 'package.json'),
  JSON.stringify({ type: 'commonjs' }, null, 2) + '\n',
  'utf8',
);

console.log('Wrote ESM and CJS package markers.');
