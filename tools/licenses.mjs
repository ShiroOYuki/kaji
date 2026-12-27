// 把隨 Kaji 散布的套件授權全文收成 THIRD-PARTY-LICENSES.txt。用法：node tools/licenses.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const PACKAGES = ['react', 'react-dom', 'scheduler', 'koffi', '@modelcontextprotocol/server', '@modelcontextprotocol/core', '@opentelemetry/api', 'zod', '@fontsource-variable/noto-sans-tc'];
// Path of Building 只取用資料，不是 npm 套件
const POB = `Copyright (c) 2016 David Gowor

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
SOFTWARE.`;
const parts = PACKAGES.map(name => {
  const dir = new URL(`node_modules/${name}/`, root), { version, license } = JSON.parse(readFileSync(new URL('package.json', dir), 'utf8'));
  const file = readdirSync(dir).find(f => /^licen[sc]e/i.test(f));
  if (!file) throw new Error(name + ' 沒有授權檔');
  return [`${name} ${version}（${license}）`, readFileSync(new URL(file, dir), 'utf8').trim()];
});
const line = '='.repeat(78);
writeFileSync(new URL('THIRD-PARTY-LICENSES.txt', root), [['Path of Building PoE2（MIT，詞綴資料）', POB], ...parts].map(([t, s]) => `${line}\n${t}\n${line}\n\n${s.replace(/\r\n/g, '\n')}\n`).join('\n'));
