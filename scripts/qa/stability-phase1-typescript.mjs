// Comprobación dirigida de sintaxis/transpilación y enlaces léxicos (no sustituye tsc --noEmit).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { join,resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const prior=resolve(root,'../Duovra-1.0.11');
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
assert.equal(sha(join(root,'package-lock.json')),sha(join(prior,'package-lock.json')));
const ts=createRequire(join(prior,'package.json'))('typescript');
const files=[...new Set(execFileSync('git',['ls-files','-m','-o','--exclude-standard'],{cwd:root,encoding:'utf8'}).split(/\r?\n/))].filter(f=>/\.tsx?$/.test(f)&&existsSync(join(root,f)));
const failures=[];
for(const f of files){
 const source=readFileSync(join(root,f),'utf8');
 const parsed=ts.createSourceFile(f,source,ts.ScriptTarget.ES2022,true,f.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 const transpile=ts.transpileModule(source,{fileName:f,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,isolatedModules:true}});
 for(const d of [...parsed.parseDiagnostics,...(transpile.diagnostics??[])]) if(d.category===ts.DiagnosticCategory.Error)failures.push({file:f,code:d.code,message:ts.flattenDiagnosticMessageText(d.messageText,' ')});
}
assert.deepEqual(failures,[]);
console.log('TypeScript '+ts.version+': '+files.length+' archivos modificados/nuevos sin errores de sintaxis o transpilación');
// Un programa sin resolución de dependencias permite comprobar el error concreto 0089,
// sin afirmar que la comprobación semántica completa del proyecto haya pasado.
const filename=join(root,'src/components/settings/SettingsView.tsx');
const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,noLib:true,noResolve:true,noEmit:true};
const program=ts.createProgram([filename],options);
const scopeErrors=program.getSemanticDiagnostics().filter(d=>[2304,2552].includes(d.code)&&/\b(?:reload|setReload)\b/.test(ts.flattenDiagnosticMessageText(d.messageText,' ')));
assert.deepEqual(scopeErrors.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')),[]);
console.log('0089: sin diagnósticos TS2304/2552 de reload/setReload en AccountCard (programa sin resolución de módulos).');

