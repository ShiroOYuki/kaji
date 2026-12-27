// 用法：node validate.mjs 配方.json
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const K = createRequire(import.meta.url)('./recipe.cjs');
const pools = JSON.parse(readFileSync(new URL('../references/mods.json', import.meta.url), 'utf8'));
const file = process.argv[2];
if (!file) { console.error('用法：node validate.mjs 配方.json'); process.exit(2); }
const o = K.validate(readFileSync(file, 'utf8'), pools);
for (const r of o.recipes) o.warnings.push(...K.advise(r, pools.find(p => p.id === r.pool)));
o.errors.forEach(e => console.log('錯誤：' + e));
o.warnings.forEach(e => console.log('注意：' + e));
console.log(`可匯入 ${o.recipes.length} 份，錯誤 ${o.errors.length}，注意 ${o.warnings.length}`);
process.exit(o.errors.length || !o.recipes.length ? 1 : 0);
