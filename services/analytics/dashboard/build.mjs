// Assemble only the explicit runtime allowlist for Cloudflare Assets.
import {mkdir,readdir,copyFile,writeFile,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {Resvg} from '@resvg/resvg-js';
const source=fileURLToPath(new URL('.',import.meta.url)),dist=join(source,'dist');
const files=['index.html','styles.css','app.mjs','model.mjs','i18n.mjs','manifest.webmanifest','icon.svg','sw.js'];
const icons=[192,512];
const expected=new Set([...files,...icons.map(size=>'icon-'+size+'.png')]);
await mkdir(dist,{recursive:true});
for(const entry of await readdir(dist,{withFileTypes:true})){
  if(!entry.isFile()||!expected.has(entry.name))throw new Error('Unexpected entry in dashboard dist: '+entry.name);
}
for(const name of files)await copyFile(join(source,name),join(dist,name));
// Rasteriza el icono oficial utilizando la dependencia de marca existente.
const brand=await readFile(new URL('../../../assets/brand/duovra-icon.svg',import.meta.url),'utf8');
await writeFile(join(dist,'icon.svg'),brand);
for(const size of icons)await writeFile(join(dist,'icon-'+size+'.png'),new Resvg(brand,{fitTo:{mode:'width',value:size}}).render().asPng());
console.log('Dashboard runtime: '+expected.size+' files in dist');

