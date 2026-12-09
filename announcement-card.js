// Build both the employee card and the administrator's preview with identical markup.
const copy={
 sales:["SALES UPDATE","تحديث المبيعات"],
 notice:["TEAM ANNOUNCEMENT","اعلان للفريق"],
 important:["IMPORTANT NOTICE","تنويه مهم"]
};
const wording=[
 {button:"Got it",footer:"DAD Sales • Internal communication",saving:"Saving your confirmation…",retry:"Couldn’t save your confirmation. Check your connection and try again."},
 {button:"تاكيد",footer:"DAD Sales • تواصل داخلي",saving:"جاري حفظ التاكيد…",retry:"تعذر حفظ التاكيد. تحقق من الاتصال وحاول مرة ثانية."}
];
function node(tag,cls,value){
 const n=document.createElement(tag);
 if(cls)n.className=cls;
 if(value!=null)n.textContent=value;
 return n;
}
function graphic(tone){
 const xmlns="http://www.w3.org/2000/svg",svg=document.createElementNS(xmlns,"svg");
 svg.setAttribute("viewBox","0 0 160 130");svg.setAttribute("aria-hidden","true");
 const add=(tag,attrs)=>{
  const el=document.createElementNS(xmlns,tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
  svg.append(el);
 };
 for(const r of [31,47,64])add("circle",{cx:89,cy:64,r,fill:"none",stroke:"currentColor",opacity:0.17});
 for(const [cx,cy,r] of [[58,34,3],[137,65,3],[109,107,2],[35,75,2]])add("circle",{cx,cy,r,fill:"currentColor",opacity:0.7});
 add("rect",{x:60,y:35,width:58,height:58,rx:18,fill:"#fff",opacity:0.12});
 add("rect",{x:60.5,y:35.5,width:57,height:57,rx:17.5,fill:"none",stroke:"#fff",opacity:0.28});
 const d=tone==="sales"?"M75 75h28M78 69v-7m10 7V55m10 14V49M74 57l11-8 7 1 10-8":tone==="important"?"M89 50v17m0 7v1":"M75 59h8l15-8v26l-15-8h-8zM82 69l4 10m17-20 4-3m-4 12 4 3";
 add("path",{d,fill:"none",stroke:"#fff","stroke-width":2.8,"stroke-linecap":"round","stroke-linejoin":"round"});
 return svg;
}
export function createAnnouncementCard(data){
 const tone=Object.hasOwn(copy,data.tone)?data.tone:"notice";
 const rtl=/\p{Script=Arabic}/u.test((data.title||"").match(/\p{L}/u)?.[0]||(data.body||"").match(/\p{L}/u)?.[0]||"");
 const lang=Number(rtl),labels=wording[lang];
 const card=node("article","dad-ann-card");card.dataset.tone=tone;card.dir=rtl?"rtl":"ltr";card.lang=rtl?"ar":"en";
 const hero=node("div","dad-ann-hero");
 const brand=node("span","dad-ann-brand");
 const logo=node("img","dad-ann-logo");logo.alt="";logo.width=40;logo.height=40;logo.src=new URL("./assets/dad-sales-icon-v2-192.png",import.meta.url).href;
 brand.append(logo,node("span",null,"DAD SALES"));brand.dir="ltr";
 const artwork=node("span","dad-ann-art");artwork.append(graphic(tone));
 hero.append(brand,node("span","dad-ann-kicker",copy[tone][lang]),artwork);
 const content=node("section","dad-ann-content");
 const title=node("h2","dad-ann-title",data.title);title.dir="auto";
 const body=node("p","dad-ann-copy",data.body);body.dir="auto";
 const status=node("p","dad-ann-status");status.hidden=true;status.setAttribute("role","status");
 const button=node("button","dad-ann-button",labels.button);button.type="button";
 const tick=node("span","dad-ann-check","✓");tick.setAttribute("aria-hidden","true");button.prepend(tick);
 const footer=node("footer","dad-ann-footer");footer.append(button,node("small",null,labels.footer));
 content.append(title,body,status,footer);card.append(hero,content);
 return {card,title,body,button,status,labels};
}
