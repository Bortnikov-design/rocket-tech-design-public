import {build} from 'esbuild';
import {mkdir,cp,copyFile,readFile,writeFile,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareAssets} from './scripts/prepare-assets.mjs';
const root=dirname(fileURLToPath(import.meta.url)),require=createRequire(import.meta.url),out=join(root,'dist');
await prepareAssets();
await rm(out,{recursive:true,force:true});
await mkdir(join(out,'vendor'),{recursive:true});
await build({entryPoints:[join(root,'app.js')],outdir:out,bundle:true,splitting:true,format:'esm',target:'es2022',platform:'browser',minify:true,chunkNames:'chunk-[hash]',logLevel:'info'});
await Promise.all(['index.html','viewer.css'].map(f=>copyFile(join(root,f),join(out,f))));await cp(join(root,'assets'),join(out,'assets'),{recursive:true});
const pdfRoot=dirname(require.resolve('pdfjs-dist/package.json'));
await copyFile(join(pdfRoot,'build/pdf.min.mjs'),join(out,'vendor/pdf.mjs'));await copyFile(join(pdfRoot,'build/pdf.worker.min.mjs'),join(out,'vendor/pdf.worker.mjs'));
const names=['pdf-lib','@pdf-lib/fontkit','pptxgenjs','pdfjs-dist','jszip'];const notices=[];
for(const name of names){let dir=dirname(require.resolve(name));for(let i=0;i<4;i++){try{const p=JSON.parse(await readFile(join(dir,'package.json'),'utf8'));if(p.name===name){let license='';for(const f of ['LICENSE','LICENSE.md','LICENSE.txt']){try{license=await readFile(join(dir,f),'utf8');break;}catch{}}notices.push(`${name} ${p.version}\n${license||'License: '+p.license}`);break;}}catch{}dir=dirname(dir);}}
await writeFile(join(out,'THIRD-PARTY-NOTICES.txt'),notices.join('\n\n---\n\n'));
console.log('Built presentation viewer in '+out);
