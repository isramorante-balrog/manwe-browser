import { build } from 'esbuild';
import { copyFileSync, rmSync } from 'node:fs';
import { build as vite } from 'vite';

rmSync('dist', { recursive: true, force: true });
const common = { bundle: true, platform: 'node', target: 'node24', sourcemap: false, legalComments: 'none', logLevel: 'warning', external: ['electron'] };
await Promise.all([
  build({ ...common, entryPoints: ['src/main/main.ts'], outdir: 'dist/main', format: 'esm', banner: { js: "import { createRequire as manweRequire } from 'node:module'; const require = manweRequire(import.meta.url);" } }),
  build({ ...common, entryPoints: ['src/main/native/speech.ts'], outfile: 'dist/main/speech.cjs', format: 'cjs' }),
  // The one inside the pages runs in Chromium, not in Node.
  build({ ...common, platform: 'browser', target: 'chrome140', minify: true, entryPoints: ['src/preload/page.ts'], outfile: 'dist/preload/page.cjs', format: 'cjs' }),
  build({ ...common, entryPoints: ['src/preload/ui.ts'], outfile: 'dist/preload/ui.cjs', format: 'cjs' }),
  vite({ logLevel: 'warn' }),
]);
copyFileSync('node_modules/sherpa-onnx/sherpa-onnx-wasm-nodejs.wasm', 'dist/main/sherpa-onnx-wasm-nodejs.wasm');
