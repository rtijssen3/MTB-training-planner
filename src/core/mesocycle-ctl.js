import {stepFitness} from '../engine/fitness-forecast.js';

const DAY=86400000;
const day=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;
 const t=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value?t:NaN;
};
const key=t=>new Date(t).toISOString().slice(0,10);
const known=x=>Number.isFinite(x)&&x>=0;

export function mesocycleStatus(plan,today){
 const weeks=Array.isArray(plan?.weeks)?plan.weeks:[];
 const first=day(weeks[0]?.start),end=day(weeks.at(-1)?.end),now=day(today);
 if(![first,end,now].every(Number.isFinite))return {state:'none',weeks:[],index:-1,anchorDate:null};
 const index=weeks.findIndex(w=>day(w.start)<=now&&now<=day(w.end));
 const state=now<first?'future':now>end?'ended':index!==-1?'active':'unavailable';
 return {state,weeks,index,start:key(first),anchorDate:state==='active'?key(first-DAY):null};
}

// The comparison uses the CTL from the evening before the block and its weekly
// targets, not the current, moving fitness forecast or reshuffled workouts.
// Distribute each saved weekly target evenly over its seven days. The result
// is a planning reference, not a physiological measurement or daily workout.
export function expectedMesocycleCtl(weeks,asOf,startCtl){
 const end=day(asOf),first=day(weeks?.[0]?.start);
 if(!known(startCtl)||!Number.isFinite(end)||!Number.isFinite(first)||end<first)return null;
 let state={ctl:startCtl,atl:0},cursor=first;
 for(const w of weeks){
  const from=day(w.start),through=day(w.end);
  if(from!==cursor||through!==from+6*DAY||!known(w.targetLoad))return null;
  const daily=w.targetLoad/7;
  while(cursor<=through&&cursor<=end){state=stepFitness(state,daily);cursor+=DAY;}
  if(cursor>end)return state.ctl;
 }
 return null;
}

export function latestFitnessByDate(records,today){
 const end=day(today);
 return (Array.isArray(records)?records:[]).filter(r=>r&&known(r.ctl)&&day(r.date)<=end)
  .sort((a,b)=>a.date.localeCompare(b.date)).at(-1)??null;
}

export function compareMesocycleCtl({status,latest,anchor}){
 if(status.state!=='active'||!latest||!known(latest.ctl)||!known(anchor?.ctl)||anchor.date!==status.anchorDate)return null;
 const expected=expectedMesocycleCtl(status.weeks,latest.date,anchor.ctl);
 if(expected===null)return null;
 const gained=latest.ctl-anchor.ctl,desired=expected-anchor.ctl;
 const delta=latest.ctl-expected;
 // A fractional difference smaller than the displayed CTL precision is not a
 // meaningful denominator. On a flat/downward planned CTL use the delta only.
 const referenceDay=day(latest.date);
 const sampleWeek=status.weeks.find(w=>day(w.start)<=referenceDay&&referenceDay<=day(w.end));
 let recoveryWithoutGain=false;
 if(sampleWeek?.phase==='Recovery'){
  const priorDay=key(day(sampleWeek.start)-DAY);
  const weekStartCtl=priorDay===anchor.date?anchor.ctl:expectedMesocycleCtl(status.weeks,priorDay,anchor.ctl);
  recoveryWithoutGain=weekStartCtl!==null&&sampleWeek.targetLoad/7<=weekStartCtl;
 }
 const pct=desired>=.1&&!recoveryWithoutGain?Math.max(0,Math.round(100*gained/desired)):null;
 return {expected,gained,delta,pct};
}
