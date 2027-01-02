// Static dependency audit; does not execute the map solvers.
import ts from 'typescript';
import {readdir,readFile,stat} from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd(),base=path.join(root,'src/features/worldMap');
async function walk(dir){const out=[];for(const e of await readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())out.push(...await walk(p));else if(/\.(?:mjs|ts|tsx|js)$/.test(p))out.push(p);}return out;}
const files=await walk(base),graph=new Map(),legacy=[],missing=[],generated=[];
const label=p=>path.relative(root,p);
async function exists(p){try{return (await stat(p)).isFile()}catch{return false}}
for(const file of files){const src=ts.createSourceFile(file,await readFile(file,'utf8'),ts.ScriptTarget.Latest,true);const specs=[];
function visit(n){if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)&&!n.importClause?.isTypeOnly&&!n.isTypeOnly)specs.push(n.moduleSpecifier.text);if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword&&n.arguments.length===1&&ts.isStringLiteral(n.arguments[0]))specs.push(n.arguments[0].text);ts.forEachChild(n,visit)}visit(src);
const edges=[];for(const spec of specs){if(!spec.startsWith('.'))continue;const p=path.resolve(path.dirname(file),spec);if(label(p).startsWith('experiments/'))legacy.push([label(file),spec]);let target;for(const candidate of [p,p+'.ts',p+'.tsx',p+'.mjs',p+'.js',path.join(p,'index.ts')])if(await exists(candidate)){target=candidate;break}if(!target){if(label(p)==='src/features/worldMap/natural/planet/generated/azgaar-command-tools.mjs')generated.push([label(file),spec]);else missing.push([label(file),spec]);continue}if(target.startsWith(base+path.sep))edges.push(target);}graph.set(file,edges);}
const active=new Set(),done=new Set(),stack=[],cycles=[];function dfs(p){if(active.has(p)){cycles.push([...stack.slice(stack.indexOf(p)),p].map(label));return}if(done.has(p))return;active.add(p);stack.push(p);for(const q of graph.get(p)??[])dfs(q);stack.pop();active.delete(p);done.add(p)}for(const p of files)dfs(p);
console.log(JSON.stringify({modules:files.length,legacy,missing,generated,cycles},null,2));if(legacy.length||missing.length||cycles.length)process.exitCode=1;
