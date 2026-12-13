// Build: worker jako samostatný bundle (vložený do app.js jako text) → app.js + index.html do dist/.
import * as esbuild from 'esbuild';
import fs from 'fs';
const prod = !process.argv.includes('--dev');
fs.mkdirSync('dist', { recursive: true });
const w = await esbuild.build({ entryPoints: ['src/workers/worker.js'], bundle: true, format: 'iife', minify: prod, write: false, target: 'es2020' });
const workerSrc = w.outputFiles[0].text;
await esbuild.build({
  entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify: prod, outfile: 'dist/app.js', target: 'es2020',
  define: { __WORKER_SRC__: JSON.stringify(workerSrc) },
  loader: { '.b64': 'text' }, legalComments: 'none',
});
fs.copyFileSync('src/index.html', 'dist/index.html');
const kb = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' kB';
console.log('dist/app.js', kb('dist/app.js'), '· worker', (workerSrc.length / 1024).toFixed(0) + ' kB');
