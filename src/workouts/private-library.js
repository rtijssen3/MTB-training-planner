// The catalog stays in account-scoped browser storage. A saved session carries
// its own immutable recipe so that plan sync does not depend on the catalog.
const TYPES=new Set(['endurance','threshold','vo2max','force','skills','anaerobic','power']);
const KINDS=new Set(['warmup','work','recovery','endurance','cooldown']);
const QUALITY=new Set(['threshold','vo2max','force','anaerobic','power']);
const PREFIX='mtb-private-workouts:v1:';
export const PRIVATE_PROTOCOL='private-workout';
export const PRIVATE_FILE_LIMIT=2*1024*1024;
const MAX_WORKOUTS=500,MAX_STEPS=400,MAX_SECONDS=360*60;
const fail=message=>{throw Error(message);};
const string=(s,max)=>typeof s==='string'&&s.trim()&&s.trim().length<=max&&
 !/[\u0000-\u001f\u007f]/u.test(s.trim())?s.trim():null;
const power=n=>Number.isFinite(n)&&n>=0&&n<=250;
const record=x=>x&&typeof x==='object'&&!Array.isArray(x);

function normalizeStep(s){
 if(!record(s)||!Number.isInteger(s.seconds)||s.seconds<1||s.seconds>MAX_SECONDS||
  !power(s.percentFtp)||!KINDS.has(s.kind)||!string(s.label,120))fail('Ongeldig trainingsblok.');
 const step={seconds:s.seconds,percentFtp:s.percentFtp,kind:s.kind,label:string(s.label,120)};
 if(s.cadence!==undefined){
  if(!Number.isInteger(s.cadence)||s.cadence<1||s.cadence>250)fail('Ongeldige cadans.');
  step.cadence=s.cadence;
 }
 if(s.percentFtpLow!==undefined||s.percentFtpHigh!==undefined){
  if(!power(s.percentFtpLow)||!power(s.percentFtpHigh)||
   s.percentFtpLow>s.percentFtp||s.percentFtp>s.percentFtpHigh)fail('Ongeldige vermogensbandbreedte.');
  step.percentFtpLow=s.percentFtpLow;
  step.percentFtpHigh=s.percentFtpHigh;
 }
 return step;
}

export const privateWorkoutSeconds=recipe=>recipe.steps.reduce((n,s)=>n+s.seconds,0);
// The calendar allocates whole minutes; do not round the original steps.
export const privateWorkoutMinutes=recipe=>Math.max(15,Math.ceil(privateWorkoutSeconds(recipe)/60));
export const privateWorkoutQuality=recipe=>!!(recipe.test||QUALITY.has(recipe.type)||recipe.steps.some(s=>s.kind==='work'&&s.percentFtp>75));

export function normalizePrivateWorkout(recipe){
 if(!record(recipe)||typeof recipe.id!=='string'||!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(recipe.id)||
  !string(recipe.title,120)||!TYPES.has(recipe.type)||!Array.isArray(recipe.steps)||
  recipe.steps.length<1||recipe.steps.length>MAX_STEPS)fail('Ongeldige workout.');
 for(const key of ['test','variable']){
  if(recipe[key]!==undefined&&typeof recipe[key]!=='boolean')fail('Ongeldige workoutoptie.');
 }
 if(recipe.variable&&!recipe.test)fail('Variabele duur is alleen beschikbaar voor prestatietests.');
 if(recipe.instructions!==undefined&&!string(recipe.instructions,1000))fail('Ongeldige workoutinstructie.');
 const out={id:recipe.id,title:string(recipe.title,120),type:recipe.type,steps:recipe.steps.map(normalizeStep)};
 if(privateWorkoutSeconds(out)<30||privateWorkoutSeconds(out)>MAX_SECONDS)fail('Workoutduur moet tussen 30 seconden en 360 minuten liggen.');
 if(recipe.test)out.test=true;
 if(recipe.variable)out.variable=true;
 if(recipe.instructions!==undefined)out.instructions=string(recipe.instructions,1000);
 return out;
}

export function parsePrivateCatalog(input){
 const doc=typeof input==='string'?JSON.parse(input):input;
 if(!record(doc)||doc.version!==1||!Array.isArray(doc.workouts)||doc.workouts.length>MAX_WORKOUTS)fail('Ongeldig workoutbestand (versie 1 verwacht).');
 const seen=new Set();
 return doc.workouts.map(row=>{
  const recipe=normalizePrivateWorkout(row);
  if(seen.has(recipe.id))fail('Dubbele workout-ID: '+recipe.id+'.');
  seen.add(recipe.id);
  return recipe;
 });
}

const keyFor=user=>{
 if(typeof user!=='string'||!user)fail('Log in om je workoutbibliotheek te gebruiken.');
 return PREFIX+user;
};
export function readPrivateCatalog(storage,user){
 const raw=storage.getItem(keyFor(user));
 return raw===null?[]:parsePrivateCatalog(raw);
}
export function importPrivateCatalog(storage,user,raw){
 const incoming=parsePrivateCatalog(raw),existing=readPrivateCatalog(storage,user);
 if(!incoming.length)fail('Het bestand bevat geen workouts.');
 const merged=new Map(existing.map(workout=>[workout.id,workout]));
 let added=0;
 for(const recipe of incoming){
  if(merged.has(recipe.id)){
   if(JSON.stringify(merged.get(recipe.id))!==JSON.stringify(recipe))fail('Deze workout-ID is al in gebruik: '+recipe.id+'.');
  }else{
   merged.set(recipe.id,recipe);
   added++;
  }
 }
 if(merged.size>MAX_WORKOUTS)fail('Je bibliotheek kan maximaal 500 eigen workouts bevatten.');
 if(added)storage.setItem(keyFor(user),JSON.stringify({version:1,workouts:[...merged.values()]}));
 return {added,skipped:incoming.length-added,total:merged.size};
}

export function validPrivateSession(session){
 try{
  if(session.protocol!==PRIVATE_PROTOCOL||session.templateId||session.group)return false;
  const recipe=normalizePrivateWorkout(session.importedWorkout);
  return recipe.type===session.type&&session.durationMinutes===privateWorkoutMinutes(recipe);
 }catch{return false;}
}
export function samePrivateWorkout(a,b){
 const key=s=>s?.importedWorkout?JSON.stringify(normalizePrivateWorkout(s.importedWorkout)):null;
 return key(a)===key(b);
}
export function buildPrivateWorkout(session,ftp=300){
 if(!validPrivateSession(session)||!Number.isFinite(ftp)||ftp<100||ftp>600)fail('Ongeldige geïmporteerde training.');
 const recipe=normalizePrivateWorkout(session.importedWorkout),quality=privateWorkoutQuality(recipe);
 if(session.prescribedPhase==='Herstel'&&quality)fail('Geen zware training of prestatietest in herstelweek.');
 const steps=recipe.steps.map(step=>({...step,watts:Math.round(ftp*step.percentFtp/100)}));
 return {type:recipe.type,title:recipe.title,durationMinutes:privateWorkoutSeconds(recipe)/60,ftp,
  protocol:PRIVATE_PROTOCOL,phase:session.prescribedPhase,steps,quality,test:!!recipe.test,variable:!!recipe.variable,
  instructions:recipe.instructions??'',hardMinutes:steps.filter(s=>s.kind==='work').reduce((n,s)=>n+s.seconds,0)/60};
}
