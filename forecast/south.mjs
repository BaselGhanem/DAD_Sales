// Derive South item ownership from the private, published master. Do not put
// employee names or product ownership in the publicly readable source code.
import {specialForecastBucket} from "./model.mjs";
const text=v=>String(v??"").normalize("NFKC").trim().replace(/\s+/gu," ");
const norm=v=>text(v).toLowerCase();
const arabic=v=>norm(v).replace(/[أإآ]/gu,"ا").replace(/ة/gu,"ه").replace(/[\u064B-\u065F]/gu,"");
const areas=new Map([["الحسا",["الحسا","الحساء"]],["الطفيلة",["الطفيلة","طفيلة"]],["العقبة",["العقبة","عقبة"]],["معان",["معان"]]]);
const alias=new Map([...areas].flatMap(([canonical,all])=>all.map(a=>[arabic(a),canonical])));
export const southArea=v=>alias.get(arabic(v).replace(/^الاردن\s*[-–—]\s*/u,""))??null;
export const forecastArea=v=>southArea(v)??text(v);
const sku=v=>norm(v).replace(/[–—]/gu,"-").replace(/\s*-\s*/gu,"-");
export function southProfileIndex(profiles){
 const out=new Map();
 for(const p of profiles)if(p.active===true&&p.role==="rep"&&text(p.name)){
  const key=arabic(p.name);
  out.set(key,out.has(key)?null:p);
 }
 return out;
}
export const southSellerProfile=(name,index)=>index.get(arabic(name))??null;
export function southOwnership({profiles,rows,coverageYear,profileIndex=southProfileIndex(profiles)}){
 const sellers=new Set(), items=new Map(),unknown=new Set();
 for(const r of rows){
  if(!r.date.startsWith(coverageYear+"-")||r.units<=0||!southArea(r.area)||!text(r.team)||!text(r.item))continue;
  const owner=southSellerProfile(r.rep,profileIndex), k=sku(r.item);
  if(!owner){if(text(r.rep)&&!specialForecastBucket(r.rep))unknown.add(k);continue;}
  sellers.add(owner.uid);
  const info=items.get(k)??{ownerIds:new Set(),products:new Map()};
  info.ownerIds.add(owner.uid);
  const product={team:text(r.team),item:text(r.item)};
  info.products.set(JSON.stringify([norm(product.team),norm(product.item)]),product);
  items.set(k,info);
 }
 const itemAssignments=[];
 if(sellers.size===2)for(const [k,info] of items){
  if(info.ownerIds.size!==1||unknown.has(k))continue;
  const [repUid]=info.ownerIds;
  for(const product of info.products.values())for(const area of areas.keys())itemAssignments.push({area,...product,repUid});
 }
 return {itemAssignments,registeredReps:sellers.size,unresolvedItems:[...items].filter(([k,i])=>i.ownerIds.size!==1||unknown.has(k)).length};
}
