import {forecastFitness} from './fitness-forecast.js';

// Coaching heuristics, not medical or physiological safety thresholds.
// Normal overload (-10 to -30 absolute Form) is not in itself a reason to cut TSS.
export function evaluateWeekFatigue({anchor,actual=new Map(),prior=[],sessions=[],protectedSessions=[],end,recent=[],recentHard=false}){
 if(!anchor||!actual)return {allowed:true,reason:'no-anchor'};
 const baseline=forecastFitness({anchor,actual,planned:[...prior,...protectedSessions],end});
 const points=forecastFitness({anchor,actual,planned:[...prior,...sessions],end});
 if(!baseline||!points)return {allowed:true,reason:'no-forecast'};
 const fixed=new Set(protectedSessions.map(s=>s.date));
 const automatic=new Map(sessions.filter(s=>!fixed.has(s.date)).map(s=>[s.date,s]));
 const history=recent.filter(r=>r.date<=anchor.date&&Number.isFinite(r.ctl)&&Number.isFinite(r.atl)).sort((a,b)=>a.date.localeCompare(b.date));
 // Count consecutive days, not unrelated observations across a data gap.
 let streak=0,last=null;for(const r of history){if(last&&Date.parse(r.date)-Date.parse(last)!==86400000)streak=0;streak=r.ctl-r.atl<-30?streak+1:0;last=r.date;}
 if(last!==anchor.date)streak=anchor.ctl-anchor.atl<-30?1:0;
 for(let i=1;i<points.length;i++){
   const p=points[i],pre=points[i-1].tsb,post=p.tsb,s=automatic.get(p.date),base=baseline[i].tsb;
   if(s){
     if(actual.has(p.date))return {allowed:false,reason:'already-completed'};
     if(s.quality&&(pre<-30||post<-35||streak>=3||recentHard&&pre<-20))return {allowed:false,reason:'quality-recovery'};
     if(pre<-35&&(!s.recovery||s.load>15))return {allowed:false,reason:'severe-fatigue'};
     if((pre<-30||streak>=3)&&s.load>30)return {allowed:false,reason:'sustained-fatigue'};
   }
   if(post<-35&&post<base-.01)return {allowed:false,reason:'severe-projected-fatigue'};
   if(streak>=3&&post<-30&&post<base-.01)return {allowed:false,reason:'sustained-projected-fatigue'};
   streak=post<-30?streak+1:0;
 }
 return {allowed:true,reason:'within-recovery-policy'};
}
