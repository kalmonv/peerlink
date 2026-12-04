// Gera as cópias .d.cts dos tipos (para quem usa require()): o package.json tem
// "type": "module", então .d.ts é lido como ESM e o require precisa de .d.cts.
import { readFileSync, writeFileSync } from 'node:fs';

for (const name of ['index', 'node']) {
  const src = readFileSync(new URL(`../types/${name}.d.ts`, import.meta.url), 'utf8');
  const out = '// Gerado por scripts/build-types.js a partir de ' + name + '.d.ts — não edite.\n' +
    src.replace(/from '\.\/index\.js'/g, "from './index.cjs'");
  writeFileSync(new URL(`../types/${name}.d.cts`, import.meta.url), out);
}
console.log('types/*.d.cts gerados');
