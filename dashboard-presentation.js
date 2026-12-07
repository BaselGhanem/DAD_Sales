/* Presentation helpers for the sales dashboard bar charts. */
(() => {
 function wrapLabel(value,limit){
  const text=String(value??``).trim();
  if(!text)return [``];
  const lines=[]; let line=``;
  for(const word of text.split(/\s+/u)){
   const chars=Array.from(word);
   if(chars.length>limit){
    if(line){lines.push(line);line=``;}
    while(chars.length>limit)lines.push(chars.splice(0,limit).join(``));
    line=chars.join(``);
   }else if(!line)line=word;
   else if(Array.from(line).length+1+chars.length<=limit)line+=` ${word}`;
   else{lines.push(line);line=word;}
  }
  if(line)lines.push(line);
  return lines;
 }
 function rankedBars(id,labels,mobile){
  if(id===`clients`)return {height:Math.max(310,labels.length*(mobile?39:42)+55),ticks:labels.map(label=>{const text=String(label);return text.length>28?`${text.slice(0,27)}…`:text;})};
  const ticks=labels.map(label=>wrapLabel(label,mobile?15:27));
  const lines=Math.max(1,...ticks.map(a=>a.length));
  const rowHeight=Math.max(mobile?40:42,lines*(mobile?17:19)+11);
  return {height:Math.max(310,labels.length*rowHeight+55),ticks};
 }
 window.SalesPresentation=Object.freeze({wrapLabel,rankedBars});
})();
