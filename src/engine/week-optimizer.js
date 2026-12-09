import {getTemplate,validTemplateSession,workoutFocus} from '../workouts/library.js';
import {isQuality} from '../workouts/progression.js';

// Bounded, deterministic beam search. Keep different load/quality/placement states,
// then evaluate complete weeks, including future protected sessions, against recovery.
const EPS=.01, WIDTH=360, LONG=90, SHORT=75;
const finite=x=>Number.isFinite(x)&&x>=0;
const signature=s=>[s.type,s.durationMinutes,s.protocol||'classic',s.templateId||'',s.level||0,s.groupIntensity||''].join(':');
const sortSessions=xs=>[...xs].sort((a,b)=>a.date.localeCompare(b.date));
const near=(a,b)=>Math.abs(a-b)<EPS;
export function optimizeWeek(options){
 const regular=searchWeek(options);
 if(regular.unknownFixed||regular.estimatedKnownLoad>=options.target*.97-EPS||['protected-budget','no-space'].includes(regular.reason))return regular;
 const rescue=searchWeek({...options,expanded:true});
 // Only choose a rescue plan if it actually recovers load. Never replace a
 // better first-pass result or relax recovery / quality constraints.
 const best=rescue.estimatedKnownLoad>regular.estimatedKnownLoad+EPS?rescue:regular;
 const upper=rescue.capacityUpperBound;
 const gap=Math.max(0,options.target-best.estimatedKnownLoad);
 return {...best,firstPassLoad:regular.estimatedKnownLoad,capacityUpperBound:upper,rescueComparedWeeks:rescue.comparedWeeks??0,
   recoveryRejected:(regular.fatigueRejected??0)+(rescue.fatigueRejected??0),
   shortfallReason:gap<=options.target*.03+EPS?'target-band':Number.isFinite(upper)&&upper<options.target*.97-EPS?'capacity':(regular.fatigueRejected||rescue.fatigueRejected)?'recovery-or-search':'search-or-discrete-load'};
}
function searchWeek({dates,availability,target,phase='Build',maxQuality=2,desiredQuality=maxQuality,qualityTypes=[],blocked=[],fixed=[],groupIntensity='mixed',reserved=[],restDates=[],sessionCandidates,sessionLoad,groupLoadFor,reservedLoadFor,previous=[],evaluateSchedule=null,preferLong=false,expanded=false}){
 if(dates.length!==7||!finite(target)||!Number.isInteger(maxQuality)||maxQuality<0||maxQuality>2||typeof sessionCandidates!=='function'||typeof sessionLoad!=='function')throw Error('Ongeldige optimalisatieparameters.');
 const cap=d=>Math.max(0,Math.min(360,Math.floor((availability[d]?.available_minutes||0)/15)*15));
 const rest=new Set(restDates),old=new Map(previous.map(s=>[s.date,s])),locked=new Map(),busy=new Set(blocked);
 let protectedLoad=0,unknownFixed=0,protectedQuality=0;
 const protect=(s,load)=>{locked.set(s.date,s);if(finite(load))protectedLoad+=load;else unknownFixed++;if(isQuality(s)){protectedQuality++;const i=dates.indexOf(s.date);for(const j of [i-1,i,i+1])if(dates[j])busy.add(dates[j]);}};
 for(const s of reserved)if(dates.includes(s.date)&&!rest.has(s.date)&&!locked.has(s.date))protect({...s},reservedLoadFor?reservedLoadFor(s):sessionLoad(s));
 for(const d of new Set(fixed))if(dates.includes(d)&&!rest.has(d)&&!locked.has(d)&&cap(d)>=15){
  const s={date:d,type:'endurance',group:true,groupIntensity,durationMinutes:cap(d),protocol:'classic'};
  protect(s,groupLoadFor?groupLoadFor(s.durationMinutes,groupIntensity):sessionLoad(s));
 }
 const limit=phase==='Recovery'?0:Math.max(0,maxQuality-protectedQuality);
 const wanted=Math.max(0,Math.min(limit,desiredQuality-protectedQuality));
 const baseline={sessions:sortSessions([...locked.values()]),estimatedKnownLoad:protectedLoad,unknownFixed,automaticQuality:0,protectedQuality,desiredAutomaticQuality:wanted};
 const finish=(state,extra={})=>({...baseline,...extra,sessions:sortSessions(state.sessions.map(s=>{
   if(s.manual===true)return s;
   const d=s.date,n=cap(d),q=isQuality(s),rank=qualityTypes.indexOf(workoutFocus(s));
   const motive=s.group?'Vaste groepsrit · '+(s.groupIntensity==='easy'?'rustig duurwerk':'telt mee als kwaliteit en belasting'):q?
    'Kerntraining '+phase+(rank===0?' · eerste faseprioriteit':' · passende faseprikkel')+(n<=SHORT?' · kort trainingsmoment':' · langere dag als alternatief'):
    getTemplate(s.templateId)?.category==='recovery'?'Rustige belasting passend bij herstel':s.type==='skills'?'Cadansprikkel met rustig duurwerk':n>=LONG?'Ruime beschikbaarheid benut voor duurvermogen':'Duurbelasting passend in het resterende TSS-doel';
   return {...s,planningReason:motive};
 })),estimatedKnownLoad:state.load,automaticQuality:state.q});
 const initial={sessions:[...locked.values()],load:protectedLoad,q:0,days:locked.size,mask:0,types:0,placement:0,priority:0,stable:0,rank:0,moment:0};
 if(unknownFixed||protectedLoad>=target-EPS||locked.size>=6)return finish(initial,{searchStates:0,reason:unknownFixed?'unknown-load':protectedLoad>=target-EPS?'protected-budget':'no-space'});
 const options=dates.map((d,i)=>{
   if(locked.has(d)||rest.has(d)||cap(d)<15)return [];
   const out=[],seen=new Set(),n=cap(d);
   const add=(type,min)=>{
    const rows=sessionCandidates(type,min,d)||[];
    const valid=rows.map((s,rank)=>({s:{...s,date:d},rank,load:sessionLoad({...s,date:d})})).filter(x=>finite(x.load)&&x.load>0&&(expanded||x.load+protectedLoad<=target+EPS)&&validTemplateSession(x.s)&&!getTemplate(x.s.templateId)?.test);
    if(!valid.length)return;
    const low=valid.reduce((a,b)=>b.load<a.load?b:a),high=valid.reduce((a,b)=>b.load>a.load?b:a),keep=expanded?valid:[valid[0],low,high];
    const existing=old.get(d);if(existing){const match=valid.find(x=>signature(x.s)===signature(existing));if(match)keep.push(match);}
    for(const x of keep){const s=x.s,key=signature(s),q=isQuality(s);
     if(seen.has(key)||q&&(!limit||busy.has(d))||s.durationMinutes>n||s.durationMinutes<15)continue;
     seen.add(key);
     const typeIndex=qualityTypes.indexOf(workoutFocus(s)),typeBit=typeIndex>=0?1<<typeIndex:0;
     const placement=q?(n<=SHORT?24:n<=105?2:-20)-Math.max(0,s.durationMinutes-75)*.22:
      n>=LONG?(s.durationMinutes/15)*(preferLong?4:3):s.durationMinutes/90;
     const priority=q?(typeIndex<0?0:Math.max(0,8-2*typeIndex)):s.type==='skills'&&phase==='Base'?1.5:0;
     out.push({s,load:x.load,q:Number(q),typeBit,placement,priority:priority-x.rank*.18,stable:existing&&signature(existing)===key?1:0});
    }
   };
   for(let min=15;min<=n;min+=15){
    // Long quality sessions are an exception; prefer a compact core stimulus.
    if(min>=45&&limit&&!busy.has(d)&&min<=(expanded?180:90))for(const type of qualityTypes)add(type,min);
    if(min>=45){add('endurance',min);if(phase==='Base'&&min<=(expanded?180:75))add('skills',min);}
    if(min<=60||phase==='Recovery')add('recovery',min);
   }
   return out;
 });
 // Exact maximum over the generated library options, ignoring the target and
 // fitness only. Quality quota, date spacing, protected sessions and rest day
 // remain enforced. This is a capacity bound, not a recommended weekly load.
 let capacityUpperBound;
 if(expanded){
   let states=new Map([[0+':'+locked.size+':0',{q:0,days:locked.size,last:0,load:protectedLoad}]]);
   for(let i=0;i<7;i++){
     const next=new Map(),best=[0,1].map(q=>Math.max(0,...options[i].filter(o=>o.q===q).map(o=>o.load)));
     const put=s=>{const key=[s.q,s.days,s.last].join(':');if(!next.has(key)||next.get(key).load<s.load)next.set(key,s);};
     for(const s of states.values()){
       put({...s,last:0});
       for(const q of [0,1])if(best[q]>0&&s.days<6&&s.q+q<=limit&&(!q||!s.last))put({q:s.q+q,days:s.days+1,last:q,load:s.load+best[q]});
     }
     states=next;
   }
   capacityUpperBound=Math.max(protectedLoad,...[...states.values()].map(s=>s.load));
 }
 const tailLoad=Array(8).fill(0),tailQuality=Array(8).fill(0);
 for(let i=6;i>=0;i--){tailLoad[i]=tailLoad[i+1]+Math.max(0,...options[i].map(o=>o.load));tailQuality[i]=tailQuality[i+1]+Number(options[i].some(o=>o.q));}
 const gap=x=>Math.max(0,target*.97-x);
 const scorePartial=(s,i)=>-gap(s.load+tailLoad[i])*10-Math.max(0,wanted-s.q-tailQuality[i])*60+s.placement+s.priority+s.stable*2;
 const compareFinal=(a,b)=>{
   const ga=gap(a.load),gb=gap(b.load);if(!near(ga,gb))return ga-gb;
   const qa=Math.abs(wanted-a.q),qb=Math.abs(wanted-b.q);if(qa!==qb)return qa-qb;
   const sa=a.placement+a.priority+a.stable*2,sb=b.placement+b.priority+b.stable*2;
   if(!near(sa,sb))return sb-sa;
   if(!near(a.load,b.load))return b.load-a.load;
   return a.rank-b.rank;
 };
 let beam=[initial],visited=0,sequence=0,partialRejected=0;
 for(let i=0;i<7;i++){
  if(!options[i].length)continue;
  const buckets=new Map();
  const insert=s=>{
    s.rank=++sequence;const key=[s.q,s.mask,s.days,Math.floor(s.load/(expanded?2:4)),...(expanded?[Math.floor(s.moment/40),s.types]:[])].join(':');
    const before=buckets.get(key);
    if(!before||scorePartial(s,i+1)>scorePartial(before,i+1)+EPS||near(scorePartial(s,i+1),scorePartial(before,i+1))&&s.load>before.load)buckets.set(key,s);
  };
  for(const s of beam){insert({...s});for(const o of options[i]){
    if(s.days>=6||s.load+o.load>target+EPS||s.q+o.q>limit||o.q&&(s.mask&(1<<(i-1))))continue;
    visited++;
    insert({sessions:[...s.sessions,o.s],load:s.load+o.load,q:s.q+o.q,days:s.days+1,mask:s.mask|(o.q?1<<i:0),types:s.types|o.typeBit,
      placement:s.placement+o.placement,priority:s.priority+o.priority-(o.q&&o.typeBit&&(s.types&o.typeBit)?3:0),stable:s.stable+o.stable,moment:s.moment+(i+1)*o.load});
  }}
  // Preserve low-load alternatives for severe fatigue, and alternative hard-day patterns.
  const bands=new Map();
  for(const s of buckets.values()){const key=s.q+':'+Math.floor(s.load/8);const a=bands.get(key)||[];a.push(s);bands.set(key,a);}
  const cmp=(a,b)=>scorePartial(b,i+1)-scorePartial(a,i+1)||b.load-a.load||a.rank-b.rank;
  const width=expanded?720:WIDTH, layers=expanded?8:4;
  const groups=[...bands.values()].map(a=>a.sort(cmp).slice(0,layers));let selected=[];
  for(let n=0;n<layers&&selected.length<width;n++){
    const layer=groups.map(a=>a[n]).filter(Boolean).sort(cmp);
    for(const candidate of layer){
      if(selected.length>=width)break;
      if(expanded&&evaluateSchedule){
        const check=evaluateSchedule(candidate.sessions,initial.sessions);
        if(check===false||check?.allowed===false){partialRejected++;continue;}
      }
      selected.push(candidate);
    }
  }
  beam=selected.length?selected:[initial];
 }
 // Baseline must remain available even if beam pruning removes the empty branch.
 const ordered=[...beam,initial].sort(compareFinal);let fatigueRejected=partialRejected;
 for(const state of ordered){
  const result=evaluateSchedule?evaluateSchedule(state.sessions,initial.sessions):{allowed:true};
  if(result===false||result?.allowed===false){fatigueRejected++;continue;}
  return finish(state,{searchStates:visited,comparedWeeks:ordered.length,fatigueRejected,capacityUpperBound,reason:gap(state.load)>EPS?(fatigueRejected?'fatigue-or-capacity':'capacity-or-constraints'):'target-band'});
 }
 return finish(initial,{searchStates:visited,comparedWeeks:ordered.length,fatigueRejected,capacityUpperBound,reason:'protected-only'});
}
