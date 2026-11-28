// Bundles entry.js into one script and writes it as a string module the API Worker serves
// at /admin/editor.js. Run after changing entry.js: npm install && npm run build
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';

const { outputFiles } = await build({
  entryPoints: ['entry.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  write: false,
});
const out = new URL('../api/src/editorjs.js', import.meta.url);
writeFileSync(out, `export default ${JSON.stringify(outputFiles[0].text)};\n`);
console.log(`wrote ${out.pathname} (${outputFiles[0].text.length} bytes)`);
