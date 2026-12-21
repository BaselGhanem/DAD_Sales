import {cp,readdir,readFile,writeFile,mkdir,rm} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";
const root=fileURLToPath(new URL("../",import.meta.url)),out=path.join(root,"admin-hosting","public");
async function mirror(from,to,preview=false){
 const src=path.join(root,from),dest=path.join(out,to);
 await rm(dest,{recursive:true,force:true});await mkdir(dest,{recursive:true});
 for(const name of await readdir(src)){
  if(!/^[\w.-]+\.(html|js|mjs|css|svg)$/.test(name))continue;
  const input=path.join(src,name),target=path.join(dest,name);
  if(!name.endsWith(".html")){
   if(preview&&name.endsWith(".js"))await writeFile(target,(await readFile(input,"utf8")).replaceAll("../firebase-admin/","../center/"));
   else await cp(input,target);
   continue;
  }
  let html=await readFile(input,"utf8"),i=0;
  const generated=[];
  const emit=(ext,value)=>{
   const file=name.replace(".html","")+"-inline-"+(++i)+"."+ext;
   generated.push([file,value]);return "./"+file;
  };
  html=html.replace(/<style\s*>([\s\S]*?)<\/style>/g,(_,css)=>'<link rel="stylesheet" href="'+emit("css",css)+'">')
   .replace(/<script(\s+type="module")?\s*>([\s\S]*?)<\/script>/g,(_,type,script)=>'<script'+(type||"")+' src="'+emit("js",script)+'"></script>')
   .replace(/\sstyle="[^"]*"/g,"")
   .replace(/href="\.\.\/(firebase-employee\/[^"]*)"/g,'href="https://baselghanem.github.io/DAD_Sales/$1" target="_blank" rel="noopener"')
   .replace('href="../firebase-preview/"','href="../firebase-preview/" data-workspace-view="preview"')
   .replace(/href="https:\/\/dad-sales-50d3a\.web\.app\/management\.html" target="_self"/g,'href="../management.html" data-workspace-view="management"')
   .replace("</head>",'<script src="../center-integration.js?v=2" defer></script></head>');
  if(preview)html=html.replaceAll("../firebase-admin/","../center/").replace('href="../center/"','href="../center/" data-workspace-view="sales"');
  for(const [file,content] of generated)await writeFile(path.join(dest,file),content+"\n");
  await writeFile(target,html);
 }
}
await mirror("firebase-admin","center");
await mirror("forecast","forecast");
await mirror("firebase-preview","firebase-preview",true);
// The preview uses these reviewed UI libraries and icons. Never copy the repo
// root, data/, or any target values or account files into Hosting.
const assets=["premium-dialog.js","premium-dialog.css","analytics.js","bonus.css","bonus.js","chart-labels.js","customer-profile.css","customer-profile.js","dashboard-presentation.js","dashboard.css","interface.css","kpi-cards.css","kpi-counter.js","mobile.css","opportunities.js","opportunity-insights.css","premium-tooltip.css","premium-tooltip.js","sales-dashboard-premium.css","sales-period-fab.css","sales-period-fab.js","sales-years.js","selection.css","targets/page.css","vendor/chart.umd.min.js","vendor/xlsx.full.min.js","assets/app-icon-192.png","assets/dad-sales-icon-v2-192.png","announcement-card.js","announcement-card.css"];
for(const name of assets){const target=path.join(out,name);await mkdir(path.dirname(target),{recursive:true});await cp(path.join(root,name),target);}
console.log("Built allowlisted Admin Center and Dashboard Preview assets; no workbooks or account records copied.");
