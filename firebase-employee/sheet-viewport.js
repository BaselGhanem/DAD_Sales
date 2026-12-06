export function attachSheetViewport(dialog){
 let viewportFrame=0;
 const viewport=window.visualViewport;
 // Mobile keyboards can shrink just the visible viewport, leaving fixed positioning below it.
 function fitVisibleViewport(){
  if(!viewport||!dialog.open)return;
  const layoutHeight=document.documentElement.clientHeight;
  const top=Math.max(0,viewport.offsetTop);
  const visibleHeight=Math.min(viewport.height,layoutHeight-top);
  const bottom=Math.max(0,layoutHeight-top-visibleHeight);
  if(!Number.isFinite(visibleHeight)||visibleHeight<=0)return;
  dialog.style.setProperty("--account-visible-height",Math.floor(visibleHeight)+"px");
  dialog.style.setProperty("--account-bottom",Math.ceil(bottom)+"px");
  dialog.classList.toggle("keyboard-visible",layoutHeight-visibleHeight>100&&viewport.scale<=1.05);
 }
 function queueViewport(){
  if(!dialog.open||viewportFrame)return;
  viewportFrame=requestAnimationFrame(()=>{viewportFrame=0;fitVisibleViewport();});
 }
 viewport?.addEventListener("resize",queueViewport);
 viewport?.addEventListener("scroll",queueViewport);
 window.addEventListener("resize",queueViewport);
 function reset(){
  if(viewportFrame){cancelAnimationFrame(viewportFrame);viewportFrame=0;}
  dialog.style.removeProperty("--account-visible-height");
  dialog.style.removeProperty("--account-bottom");
  dialog.classList.remove("keyboard-visible");
 }
 return {fit:fitVisibleViewport,reset};
}
