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
// app.js s číslem verze v adrese: prohlížeč ani náhled artefaktu nepodají starý soubor z mezipaměti
const VER = (fs.readFileSync('src/core/const.js', 'utf8').match(/VERSION = '([^']+)'/) || [])[1] || Date.now();
fs.writeFileSync('dist/index.html', fs.readFileSync('src/index.html', 'utf8').replace('<script src="app.js"></script>', `<script src="app.js?v=${VER}"></script>`));
// offline: jeden HTML soubor se vším (otevře se dvojklikem z disku)
const js = fs.readFileSync('dist/app.js', 'utf8').replace(/<\/script/gi, '<\\/script');
const html = fs.readFileSync('src/index.html', 'utf8').replace('<script src="app.js"></script>', () => '<script>' + js + '</script>');
fs.writeFileSync('dist/voxelizer-offline.html', html);
const kb = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' kB';
console.log('dist/app.js', kb('dist/app.js'), '· offline', kb('dist/voxelizer-offline.html'), '· worker', (workerSrc.length / 1024).toFixed(0) + ' kB');
