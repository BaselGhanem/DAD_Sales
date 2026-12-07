import {cp,readdir,readFile,writeFile,mkdir} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";
const root=fileURLToPath(new URL("../",import.meta.url)),out=path.join(root,"admin-hosting","public"),center=path.join(out,"center");
await mkdir(center,{recursive:true});
const src=path.join(root,"firebase-admin");
for(const name of await readdir(src)){
 if(!/^[\w.-]+\.(html|js|mjs|css|svg)$/.test(name))continue;
 const input=path.join(src,name),target=path.join(center,name);
 if(!name.endsWith(".html")){await cp(input,target);continue;}
 let html=await readFile(input,"utf8"),i=0;
 const emit=(ext,value)=>{
  const file=name.replace(".html","")+"-inline-"+(++i)+"."+ext;
  generated.push([file,value]);return "./"+file;
 };
 const generated=[];
 html=html.replace(/<style\s*>([\s\S]*?)<\/style>/g,(_,css)=>'<link rel="stylesheet" href="'+emit("css",css)+'">')
  .replace(/<script(\s+type="module")?\s*>([\s\S]*?)<\/script>/g,(_,type,script)=>'<script'+(type||"")+" src=\""+emit("js",script)+'"></script>')
  .replace(/\sstyle="[^"]*"/g,"")
  .replace(/href="\.\.\/(firebase-(?:employee|preview)\/[^"]*)"/g,'href="https://baselghanem.github.io/DAD_Sales/$1" target="_blank" rel="noopener"')
  .replace(/href="https:\/\/dad-sales-50d3a\.web\.app\/management\.html" target="_self"/g,'href="../management.html" data-workspace-management')
  .replace("</head>",'<script src="../center-integration.js?v=1" defer></script></head>');
 for(const [file,content] of generated)await writeFile(path.join(center,file),content+"\n");
 await writeFile(target,html);
}
for(const name of ["premium-dialog.js","premium-dialog.css"]){await cp(path.join(root,name),path.join(out,name));}
await mkdir(path.join(out,"vendor"),{recursive:true});await cp(path.join(root,"vendor","xlsx.full.min.js"),path.join(out,"vendor","xlsx.full.min.js"));
console.log("Built allowlisted secure Admin Center assets; no workbooks or account records copied.");
