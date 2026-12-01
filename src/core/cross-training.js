export const CROSS_TYPES=Object.freeze({run:'Rustig joggen',strength:'Kracht · bovenlichaam'});
export const crossLoad=(sport,minutes)=>sport==='run'?Math.round(minutes*.75):20;
export const crossWeight=sport=>sport==='strength'?.5:1;
export const crossSport=a=>['Run','TrailRun','VirtualRun','Treadmill'].includes(a?.sport)?'run':['WeightTraining','StrengthTraining','Weightlifting'].includes(a?.sport)?'strength':null;
export function validCrossSession(s,dates){
 return !!s&&typeof s.id==='string'&&s.id.length>0&&s.id.length<=100&&dates.includes(s.date)&&Object.hasOwn(CROSS_TYPES,s.sport)&&Number.isInteger(s.durationMinutes)&&s.durationMinutes>=5&&s.durationMinutes<=360&&Number.isFinite(s.load)&&s.load>=0&&s.load<=500;
}
export function crossStats(sessions){return {minutes:sessions.reduce((n,s)=>n+s.durationMinutes,0),load:sessions.reduce((n,s)=>n+s.load,0),fatigue:sessions.reduce((n,s)=>n+s.load*crossWeight(s.sport),0)};}
// Match same-day/sport one-to-one, closest duration first; never let one actual
// activity replace two plans. This is a planning association, not proof of identity.
export function matchCross(sessions,activities){
 const pairs=[];for(const s of sessions)for(const a of activities)if(s.date===a.date&&s.sport===crossSport(a))pairs.push({s,a,diff:Number.isFinite(a.durationMinutes)?Math.abs(s.durationMinutes-a.durationMinutes):Infinity});
 pairs.sort((a,b)=>a.diff-b.diff||a.s.id.localeCompare(b.s.id)||String(a.a.id).localeCompare(String(b.a.id)));
 const matched=new Map(),used=new Set();
 for(const {s,a} of pairs)if(!matched.has(s.id)&&!used.has(String(a.id))){matched.set(s.id,a);used.add(String(a.id));}
 return matched;
}
export function crossForecastRows(sessions,activities,today){
 const eligible=activities.filter(a=>a.date===today&&crossSport(a)),matches=matchCross(sessions,eligible),byActual=new Map([...matches].map(([id,a])=>[String(a.id),sessions.find(s=>s.id===id)])),rows=[];
 for(const a of eligible){const sport=crossSport(a),matched=byActual.get(String(a.id)),load=Number.isFinite(a.trainingLoad)&&a.trainingLoad>=0?a.trainingLoad:matched?.load??(Number.isFinite(a.durationMinutes)?crossLoad(sport,a.durationMinutes):null);
  rows.push({date:a.date,load:load===null?null:load*crossWeight(sport),fitnessLoad:0,supplemental:true});}
 for(const s of sessions)if(s.date>=today&&!matches.has(s.id))rows.push({date:s.date,load:s.load*crossWeight(s.sport),fitnessLoad:0,supplemental:true});
 return rows;
}
