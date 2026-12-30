const muscles=new Set(['abductors','abs','adductors','biceps','brachialis','calves','chest','forearms','glutes','hamstrings','hip-flexors','lats','lower-back','neck','obliques','quads','serratus','shoulders','soleus','tibialis','traps','triceps']);
const n=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const str=x=>typeof x==='string'?x.slice(0,160):null;
const names=x=>Array.isArray(x)?[...new Set(x.filter(m=>muscles.has(m)))]:[];
export function normalizeStrengthActivity(a){
 const strength=a.strength;
 return {id:a.id,start_date_local:str(a.start_date_local),name:str(a.name),type:str(a.type),
  moving_time:n(a.moving_time),elapsed_time:n(a.elapsed_time),kg_lifted:n(a.kg_lifted),
  strength:strength&&typeof strength==='object'&&Array.isArray(strength.exercises)?{
   source:str(strength.source),external_id:str(strength.external_id),
   exercises:strength.exercises.filter(e=>e&&typeof e==='object').slice(0,100).map(e=>({
    name:str(e.name),measure:str(e.measure),muscles:names(e.muscles),secondary:names(e.secondary),
    sets:Array.isArray(e.sets)?e.sets.filter(s=>s&&typeof s==='object').slice(0,200).map(s=>({type:str(s.type),reps:n(s.reps),seconds:n(s.seconds),meters:n(s.meters),kg:n(s.kg),rpe:n(s.rpe)})):[]
   }))
  }:null};
}

// Bounded fallback for strength sessions without nested list data. Individual
// failures preserve the session as "details unknown"; no fictitious zero sets.
export async function enrichStrengthActivities(rows,fetchDetail){
 const output=[...rows];
 const pending=rows.map((row,index)=>({row,index})).filter(({row})=>!Array.isArray(row.strength?.exercises)||!row.strength.exercises.length).slice(0,20);
 for(let i=0;i<pending.length;i+=4){
  await Promise.all(pending.slice(i,i+4).map(async({row,index})=>{
   try{
    const detail=await fetchDetail(String(row.id));
    if(detail&&String(detail.id)===String(row.id)&&Array.isArray(detail.strength?.exercises)&&detail.strength.exercises.length)output[index]={...row,strength:detail.strength,kg_lifted:detail.kg_lifted??row.kg_lifted,elapsed_time:detail.elapsed_time??row.elapsed_time};
   }catch{/* preserve row with unknown details */}
  }));
 }
 return output;
}
