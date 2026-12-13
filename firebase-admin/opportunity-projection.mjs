import {COMMERCIAL_ROLE,commercialSource} from "./sales-attribution.mjs?v=1";
// Only existing supervisor sales are "own". Outside that portfolio, publish
// an area-level comparison at customer / item / day grain, never rep/team identities.
export const comparisonVersion = 1;
export const benchmarkTeams = Object.freeze({chronic: "__comparison_chronic__", other: "__comparison_other__"});
export function isChronicTeam(team) {
 return team === benchmarkTeams.chronic || /^cardio [1-4]$/.test(String(team).trim().toLowerCase().replace(/\s+/g, " "));
}
export function projectSalesDay(rows, {owns, areas, companyWide = false, chronicOnly = false, anonymousComparison = false, hideBonus = false, role = "", includeSalesman = false}) {
 const projected = [], benchmark = new Map();
 let ownCount = 0, compareCount = 0;
 for (const r of role===COMMERCIAL_ROLE?commercialSource(rows):rows) {
  const a = owns(r), b = (companyWide || areas.has(r[3])) && (!chronicOnly || isChronicTeam(r[4]));
  if (!a && !b) continue;
  if (a) ownCount++;
  if (anonymousComparison && b && !a) {
   const team = isChronicTeam(r[4]) ? benchmarkTeams.chronic : benchmarkTeams.other;
   const key = JSON.stringify([r[1], r[2], r[3], team, r[5], r[6], r[7], r[10]>0, r[9]>0]);
   let row = benchmark.get(key);
   if (!row) {
    row = ["",r[1],r[2],r[3],team,r[5],r[6],r[7],r[8],0,0,null];
    benchmark.set(key,row);
   }
   row[9] += r[9]; row[10] += r[10];
   continue;
  }
  if (b) compareCount++;
  const row = r.slice(0,12);
  if (role===COMMERCIAL_ROLE){row[0]="";row[4]="";}
  if (includeSalesman) row.push(typeof r[12]==="string"?r[12]:"");
  if (hideBonus) row[11] = null;
  projected.push([Number(a) + 2 * Number(b), ...row]);
 }
 for (const row of benchmark.values()) projected.push([2, ...row]);
 return {projected,ownCount,compareCount:compareCount + benchmark.size};
}
