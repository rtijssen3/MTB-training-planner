import {crossSport,matchCross} from './cross-training.js';
import {isCyclingActivity} from '../engine/workout-feedback.js';
export const SPORT_LABELS=Object.freeze({bike:'Fietsen',run:'Joggen',strength:'Krachttraining',other:'Overig'});
export const activitySport=a=>isCyclingActivity(a)?'bike':crossSport(a)||'other';
export function sportTimeStats(bike,cross,actual){
 return ['bike','run','strength'].map(sport=>{
  const planned=sport==='bike'?bike:cross.filter(s=>s.sport===sport),done=actual.filter(a=>activitySport(a)===sport);
  const minutes=items=>items.reduce((n,s)=>n+(Number.isFinite(s.durationMinutes)?s.durationMinutes:0),0);
  return {sport,planned:minutes(planned),done:minutes(done),plannedCount:planned.length,doneCount:done.length,missingMinutes:done.some(a=>!Number.isFinite(a.durationMinutes)),plannedLoad:sport==='bike'?null:planned.reduce((n,s)=>n+s.load,0),actualLoad:done.reduce((n,s)=>n+(Number.isFinite(s.trainingLoad)?s.trainingLoad:0),0),missingLoad:done.some(a=>!Number.isFinite(a.trainingLoad))};
 });
}
// A single cycling activity can be associated with the single planned cycling
// session on that day. If there are multiple actual rides keep the plan visible.
// Cross associations are one-to-one and already used in the fatigue forecast.
export function calendarDayEntries({date,bike,cross,actual,today}){
 const done=actual.filter(a=>a.date===date&&date<=today),extras=cross.filter(s=>s.date===date),matched=matchCross(extras,done),linked=new Map([...matched].map(([id,a])=>[String(a.id),extras.find(s=>s.id===id)])),rides=done.filter(isCyclingActivity);
 const entries=done.map(a=>({sport:activitySport(a),actual:a,planned:linked.get(String(a.id))||(bike&&rides.length===1&&rides[0].id===a.id?bike:null),status:'done'}));
 if(bike&&rides.length!==1)entries.push({sport:'bike',planned:bike,status:'planned'});
 for(const s of extras)if(!matched.has(s.id))entries.push({sport:s.sport,planned:s,status:'planned'});
 return entries;
}
export function calendarDots(entries){return [...new Set(entries.map(e=>e.sport+':'+e.status))].map(k=>{const [sport,status]=k.split(':');return {sport,status};});}
