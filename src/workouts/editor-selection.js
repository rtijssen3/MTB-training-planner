// Single editor selection model. Legacy prescriptions are only offered for a
// previously saved session; new sessions always select a named library recipe.
import {getTemplate,libraryForCategory,minimumDuration,buildLibraryWorkout} from './library.js';
import {PRIVATE_PROTOCOL,privateWorkoutMinutes,privateWorkoutSeconds} from './private-library.js';
import {minimumProgressiveDuration} from './progression.js';
export const LEGACY_SELECTION='saved-legacy';
const privateOption=recipe=>'private:'+recipe.id;
export const savedPrivateOption=session=>session?.protocol===PRIVATE_PROTOCOL?privateOption(session.importedWorkout):null;
function editablePrivate(type,saved,catalog){
 const byId=new Map(catalog.map(recipe=>[recipe.id,recipe]));
 if(saved?.protocol===PRIVATE_PROTOCOL)byId.set(saved.importedWorkout.id,saved.importedWorkout);
 return [...byId.values()].filter(recipe=>type==='test'?recipe.test:!recipe.test&&recipe.type===type);
}
const exactDuration=recipe=>{
 const seconds=privateWorkoutSeconds(recipe),min=Math.floor(seconds/60),sec=seconds%60;
 return sec?min+'m '+sec+'s':min+'m';
};
export function editorOptions(type,saved,catalog=[]){
 if(type==='group'||type==='rest')return [];
 const rows=libraryForCategory(type).map(t=>({id:t.id,title:t.title}));
 rows.push(...editablePrivate(type,saved,catalog).map(recipe=>({id:privateOption(recipe),title:'Eigen · '+recipe.title+' · '+exactDuration(recipe)})));
 if(saved&&!saved.group&&saved.type===type&&!['library',PRIVATE_PROTOCOL].includes(saved.protocol)){
  const label={classic:'standaard',long:'lange intervallen',progressive:'progressief'}[saved.protocol||'classic']||'bestaand';
  rows.unshift({id:LEGACY_SELECTION,title:'Huidige workout · '+label});
 }
 return rows;
}
// Do not offer duplicate interval profiles as different levels. Preserve the
// saved level when it is one of two equivalent levels, so opening/saving an
// existing prescription does not change its stored identity or feedback.
export function distinctLevels(template,savedLevel=null){
 if(!template)return [];
 const byProfile=new Map();
 for(const n of template.levels){
  const w=buildLibraryWorkout({templateId:template.id,type:template.type,level:n,durationMinutes:minimumDuration(template,n)});
  const key=JSON.stringify(w.steps.map(s=>[s.seconds,s.percentFtp,s.kind,s.cadence??null,s.effort??null]));
  if(!byProfile.has(key)||n===savedLevel)byProfile.set(key,n);
 }
 return [...byProfile.values()].sort((a,b)=>a-b);
}
export function editorSelection(type,id,saved,catalog=[]){
 if(type==='group'||type==='rest')return {type,protocol:'classic',levels:[],min:15,max:360};
 const recipe=editablePrivate(type,saved,catalog).find(row=>privateOption(row)===id);
 if(recipe){const minutes=privateWorkoutMinutes(recipe);return {type:recipe.type,protocol:PRIVATE_PROTOCOL,recipe,exactDuration:exactDuration(recipe),levels:[],min:minutes,max:minutes,test:!!recipe.test};}
 if(id===LEGACY_SELECTION&&saved&&!saved.group&&saved.type===type&&!['library',PRIVATE_PROTOCOL].includes(saved.protocol)){
  const protocol=saved.protocol||'classic',levels=protocol==='progressive'?[1,2,3]:[];
  return {type,protocol,levels,min:15,max:360,legacy:true};
 }
 const t=getTemplate(id);
 if(!t||!editorOptions(type,null).some(o=>o.id===id))throw Error('Kies een workout.');
 return {type:t.type,protocol:'library',templateId:t.id,levels:distinctLevels(t,saved?.templateId===id?saved.level:null),min:t.min,max:t.max,test:!!t.test,template:t};
}
export function editorMinimum(choice,level){
 if(choice.template)return minimumDuration(choice.template,level);
 if(choice.protocol==='progressive')return minimumProgressiveDuration(choice.type,level)??45;
 return choice.min;
}
