import {isCyclingActivity} from '../engine/workout-feedback.js';
const DAY=86400000;
export const HISTORY_RANGES=[30,90,183,365];
const day=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)?Date.parse(d+'T00:00:00Z'):NaN;
const date=t=>new Date(t).toISOString().slice(0,10);
export const historyStart=(end,days)=>date(day(end)-(days-1)*DAY);
export const knownLoad=n=>Number.isFinite(n)&&n>=0;
export function bikeHistory(activities,wellness,start,end){
 const from=day(start),to=day(end);
 const rows=Array.from({length:Math.max(0,Math.round((to-from)/DAY)+1)},(_,i)=>({date:date(from+i*DAY),ctl:null,atl:null,rides:[]}));
 const map=new Map(rows.map(r=>[r.date,r]));
 for(const r of wellness??[]){const d=map.get(r.date);if(d){d.ctl=knownLoad(r.ctl)?r.ctl:null;d.atl=knownLoad(r.atl)?r.atl:null;}}
 const seen=new Set();
 for(const a of activities??[]){const d=map.get(a.date);if(!d||!isCyclingActivity(a)||seen.has(a.id))continue;seen.add(a.id);d.rides.push(a);}
 return rows;
}
export function cyclingSummary(activities,start,end){
 const rides=[...new Map((activities??[]).filter(a=>isCyclingActivity(a)&&a.date>=start&&a.date<=end).map(a=>[a.id,a])).values()];
 const sum=key=>rides.reduce((n,r)=>n+(knownLoad(r[key])?r[key]:0),0);
 return {rides:rides.length,minutes:sum('durationMinutes'),load:sum('trainingLoad'),missingMinutes:rides.some(r=>!knownLoad(r.durationMinutes)),missingLoad:rides.some(r=>!knownLoad(r.trainingLoad))};
}
// Four labelled ticks; independent scales for the daily fitness curves and rides.
export function axisMax(max){if(!knownLoad(max)||max===0)return 20;const step=max/4,power=10**Math.floor(Math.log10(step)),scaled=step/power;return 4*([1,2,2.5,5,10].find(n=>n>=scaled)??10)*power;}
