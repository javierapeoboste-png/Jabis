import { build } from '/opt/npm-tools/node_modules/esbuild/lib/main.js';
import { compile } from '/opt/npm-tools/node_modules/tailwindcss/dist/lib.mjs';
import fs from 'fs'; import path from 'path';
const root='/home/claude/j';
const NM='/opt/npm-tools/node_modules';
const ver = (p)=>JSON.parse(fs.readFileSync(`${NM}/${p}/package.json`)).version;

const importMap = {
  imports: {
    'react': 'https://esm.sh/react@19.2.0',
    'react/jsx-runtime': 'https://esm.sh/react@19.2.0/jsx-runtime',
    'react-dom/client': 'https://esm.sh/react-dom@19.2.0/client?external=react',
    'lucide-react': 'https://esm.sh/lucide-react@0.546.0?external=react',
    'firebase/app': 'https://esm.sh/firebase@11.10.0/app',
    'firebase/auth': 'https://esm.sh/firebase@11.10.0/auth',
    'firebase/firestore': 'https://esm.sh/firebase@11.10.0/firestore',
  },
};
const externals = Object.keys(importMap.imports);

async function bundle(entry, cssFiles){
  const r = await build({
    entryPoints:[entry], bundle:true, write:false, format:'esm', minify:true,
    jsx:'automatic', external: externals, target:'es2020',
    loader:{'.json':'json','.css':'empty'}, legalComments:'none',
  });
  return r.outputFiles[0].text;
}
function walk(d,o=[]){for(const f of fs.readdirSync(d)){const p=path.join(d,f);if(fs.statSync(p).isDirectory()){if(!['node_modules','public','.aistudio','dist'].includes(f))walk(p,o)}else if(/\.(tsx?|html)$/.test(f))o.push(p)}return o}
async function tw(files, extraCss){
  const cand=new Set();
  for(const f of files){ for(const t of fs.readFileSync(f,'utf8').split(/[\s"'`{}()<>;,]+/)) if(t) cand.add(t); }
  // also split on ' ' inside class strings already covered
  const baseCss = fs.readFileSync(`${root}/src/index.css`,'utf8') + '\n' + extraCss;
  const c = await compile(baseCss, {
    base: root,
    loadStylesheet: async (id, base)=>{
      if(id==='tailwindcss') return {path:'tailwindcss/index.css', base, content: fs.readFileSync(`${NM}/tailwindcss/index.css`,'utf8')};
      throw new Error('no '+id);
    },
  });
  return c.build([...cand]);
}
function html({title, head, rootId, css, js}){
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${head}
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Outfit:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
    <style>
${css}
    </style>
    <script>
      (function () {
        function show(msg) {
          var r = document.getElementById('${rootId}');
          if (!r || r.childElementCount) return;
          r.innerHTML = '<div style="max-width:640px;margin:15vh auto;padding:24px;font:15px/1.5 system-ui,sans-serif;color:#F8FAFF"><h2 style="margin:0 0 12px">No se pudo iniciar la página</h2><p style="opacity:.8">' + msg + '</p></div>';
        }
        if (location.protocol !== 'http:' && location.protocol !== 'https:') {
          show('Este HTML no funciona abierto como archivo (' + location.protocol + '). Ábrelo desde tu servidor (npm start) o desde tu dominio publicado.');
        }
        window.addEventListener('error', function (e) { show('Error: ' + (e.message || 'desconocido')); });
        window.addEventListener('unhandledrejection', function (e) { show('Error: ' + ((e.reason && e.reason.message) || e.reason)); });
        setTimeout(function () { show('La app no cargó. Revisa tu conexión (se cargan librerías desde esm.sh) y que el servidor esté corriendo.'); }, 8000);
      })();
    </script>
    <script type="importmap">${JSON.stringify(importMap)}</script>
  </head>
  <body class="bg-[#111329] text-[#F8FAFF] antialiased selection:bg-[#6366F1]/40 selection:text-white">
    <div id="${rootId}"></div>
    <script type="module">
${js}
    </script>
  </body>
</html>
`;
}
// CLIENT
const clientFiles = walk(`${root}/src`).concat([`${root}/index.html`]);
const clientJs = await bundle(`${root}/src/main.tsx`);
const clientCss = await tw(clientFiles,'');
const idx = fs.readFileSync(`${root}/index.html`,'utf8');
const head = idx.match(/<title>[\s\S]*?(?=\s*<link rel="preconnect")/)[0].replace(/^/,'    ');
fs.writeFileSync(`${root}/index.html.new`, html({head, rootId:'root', css:clientCss, js:clientJs}));
// ADMIN
const adminFiles = walk(`${root}/admin`).concat(walk(`${root}/src`));
const adminJs = await bundle(`${root}/admin/admin.tsx`);
const adminCss = await tw(adminFiles, fs.readFileSync(`${root}/admin/admin.css`,'utf8').replace(/@import[^;]*;/g,''));
const ah = `    <title>Panel de Administración — Jingle Studio AI</title>\n    <meta name="robots" content="noindex, nofollow" />`;
fs.writeFileSync(`${root}/admin/admin.html.new`, html({head:ah, rootId:'admin-root', css:adminCss, js:adminJs}));
console.log('ok');
