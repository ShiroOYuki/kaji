// 把 MCP 伺服器打包成單一檔案 out/mcp/server.cjs，隨 Kaji 一起安裝。
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const at = p => fileURLToPath(new URL('../' + p, import.meta.url));
await build({ entryPoints: [at('src/mcp/server.ts')], outfile: at('out/mcp/server.cjs'), bundle: true, format: 'cjs', platform: 'node', target: 'node22', charset: 'utf8', loader: { '.md': 'text' }, define: { 'import.meta.url': '__filename' }, logLevel: 'warning' });
