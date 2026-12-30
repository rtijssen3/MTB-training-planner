// Local muscle-load heuristic, not a medical or physiological measurement.
// All measured inputs come from completed Intervals.icu strength sets.
export const MUSCLES=Object.freeze({
 abductors:'Heupabductoren',abs:'Buikspieren',adductors:'Adductoren',biceps:'Biceps',brachialis:'Brachialis',
 calves:'Kuiten',chest:'Borst',forearms:'Onderarmen',glutes:'Billen',hamstrings:'Hamstrings','hip-flexors':'Heupflexoren',
 lats:'Brede rug','lower-back':'Onderrug',neck:'Nek',obliques:'Schuine buikspieren',quads:'Quadriceps',
 serratus:'Zaagspier',shoulders:'Schouders',soleus:'Diepe kuit',tibialis:'Scheenbeenspier',traps:'Trapezius',triceps:'Triceps'
});
const validSet=s=>s && s.type!=='warmup' && (Number.isFinite(s.reps)&&s.reps>0 || Number.isFinite(s.seconds)&&s.seconds>0 || Number.isFinite(s.meters)&&s.meters>0);
const validMuscles=arr=>[...new Set((Array.isArray(arr)?arr:[]).filter(m=>Object.hasOwn(MUSCLES,m)))];
const round=(v,p=1)=>Math.round(v*10**p)/10**p;
export function summarizeStrength(activities,{now=new Date(),startDate}={}){
 const current=new Date(now).getTime(), windowStart=new Date(startDate+'T00:00:00').getTime();
 if(!Number.isFinite(current)||!Number.isFinite(windowStart))throw Error('Ongeldige periode');
 const muscle=Object.fromEntries(Object.keys(MUSCLES).map(key=>[key,{key,sets:0,stimulus:0,fatigue:0,lastAt:null,exercises:new Set()}]));
 const unique=new Map(),sessionList=[],missing=[],unknownExercises=[];let recentUnknown=false;
 for(const a of activities??[]){
  if(!a?.id||!a.start_date_local)continue;
  const start=Date.parse(a.start_date_local),elapsed=Number.isFinite(a.elapsed_time)?a.elapsed_time:Number.isFinite(a.moving_time)?a.moving_time:0,at=start+Math.max(0,elapsed)*1000;
  if(!Number.isFinite(start)||start>current||at>current)continue;
  const ex=a.strength?.exercises, isStrength=a.type==='WeightTraining'||a.strength!=null;
  if(!isStrength)continue;
  // A merged activity can carry a different activity ID but the same source strength ID.
  const key=a.strength?.external_id?'strength:'+String(a.strength.source||'')+':'+String(a.strength.external_id):'activity:'+String(a.id);
  const old=unique.get(key);
  if(!old||(!old.a.strength?.exercises?.length&&ex?.length))unique.set(key,{a,start,at});
 }
 for(const {a,start,at} of unique.values()){
  const durationMinutes=Number.isFinite(a.moving_time)&&a.moving_time>=0?Math.round(a.moving_time/60):Number.isFinite(a.elapsed_time)&&a.elapsed_time>=0?Math.round(a.elapsed_time/60):null;
  const inWindow=start>=windowStart, ex=a.strength?.exercises, age=Math.max(0,(current-at)/3600000);
  if(!Array.isArray(ex)||!ex.length){missing.push(a.id);if(age<96)recentUnknown=true;if(inWindow)sessionList.push({id:a.id,name:a.name,date:a.start_date_local,durationMinutes,sets:null,kg:null,exercises:[]});continue;}
  let sets=0,totalKg=0,hasKg=false;const details=[],loads=new Map();
  for(const e of ex){
   const work=(Array.isArray(e.sets)?e.sets:[]).filter(validSet);if(!work.length){if(!Array.isArray(e.sets)||!e.sets.length){if(age<96)recentUnknown=true;unknownExercises.push(e.name||'Onbekende oefening');}continue;}
   const primary=validMuscles(e.muscles),secondary=validMuscles(e.secondary).filter(m=>!primary.includes(m));
   if(!primary.length&&!secondary.length){unknownExercises.push(e.name||'Onbekende oefening');if(age<96)recentUnknown=true;}
   sets+=work.length; let kg=0, hasWeight=false;
   for(const set of work){
    if(Number.isFinite(set.kg)&&set.kg>=0&&Number.isFinite(set.reps)&&set.reps>0&&e.measure!=='assisted_reps'){
      kg+=set.kg*set.reps;hasWeight=true;
    }
    const intensity=set.type==='failure'?1.25:Number.isFinite(set.rpe)?Math.min(1.25,Math.max(.5,set.rpe/8)):1;
    for(const [list,weight] of [[primary,1],[secondary,.5]])for(const key of list){
      const m=muscle[key];if(inWindow){m.sets+=weight;m.stimulus+=weight*intensity;m.exercises.add(e.name||'Oefening');}
      const q=loads.get(key)||0;loads.set(key,q+weight*intensity);
    }
   }
   if(hasWeight){totalKg+=kg;hasKg=true;}
   details.push({name:e.name||'Oefening',sets:work.length,kg:hasWeight?round(kg):null,work:work.map(s=>({reps:s.reps??null,kg:s.kg??null,rpe:s.rpe??null,seconds:s.seconds??null,meters:s.meters??null,type:s.type??null}))});
  }
  for(const [key,stim] of loads){
   const m=muscle[key];m.lastAt=Math.max(m.lastAt??0,at);
   // Initial modeled fatigue rises with effective sets; recovery window lengthens with effort/volume.
   // Constants are versioned heuristics, not validated biological thresholds.
   const window=Math.min(96,24+6*stim+(key==='quads'||key==='glutes'||key==='hamstrings'?12:0));
   m.fatigue+=Math.min(100,stim*14)*Math.max(0,1-age/window);
  }
  if(inWindow)sessionList.push({id:a.id,name:a.name,date:a.start_date_local,durationMinutes,sets,kg:hasKg?round(totalKg):null,exercises:details});
 }
 const incomplete=missing.length>0||unknownExercises.length>0;
 const muscles=Object.values(muscle).map(m=>({key:m.key,label:MUSCLES[m.key],sets:round(m.sets),lastAt:m.lastAt,
  recovery:m.lastAt==null||recentUnknown?null:Math.round(100-Math.min(100,m.fatigue)),exercises:[...m.exercises]}));
 const known=sessionList.filter(s=>s.sets!=null);
 return {muscles,sessions:sessionList.sort((a,b)=>b.date.localeCompare(a.date)),workingSets:known.reduce((n,s)=>n+s.sets,0),
  volumeKg:known.some(s=>s.kg!=null)?round(known.reduce((n,s)=>n+(s.kg??0),0)):null,missing:missing.length,recentUnknown,unknownExercises:[...new Set(unknownExercises)],incomplete};
}
