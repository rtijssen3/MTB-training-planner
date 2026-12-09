import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLibraryWorkout,getTemplate,libraryCandidates,minimumDuration,workoutFocus} from '../src/workouts/library.js';
import {workoutInfo} from '../src/workouts/workout-service.js';
import {optimizeWeek} from '../src/engine/week-optimizer.js';
import {isQuality} from '../src/workouts/progression.js';
import {weekDates} from '../planner-model.js';

const intervalIds=['sweetspot-waves','threshold-build-settle','threshold-surge-train','vo2-35-25',
 'vo2-finish-rise','vo2-tempo-transition','xco-surge-settle','torque-gear-change'].map(x=>x+'-v1');
const added=new Set([...intervalIds,'aerobic-ebb-flow-v1','centred-aerobic-v1']);
const session=(t,level,durationMinutes)=>({type:t.type,templateId:t.id,level,durationMinutes,protocol:'library'});
const additive=s=>s.label==='Rustig duurwerk vóór de kern'||s.label==='Rustig duurwerk na de kern';
const load=s=>workoutInfo(s).load;

test('vary time without varying the core, including recovery and the original power targets',()=>{
 for(const id of intervalIds){
  const t=getTemplate(id);
  for(const level of t.levels){
   const shortest=minimumDuration(t,level),plan=n=>buildLibraryWorkout(session(t,level,n));
   const a=plan(shortest),b=plan(shortest+30);
   assert.deepEqual(b.steps.filter(s=>!additive(s)),a.steps.filter(s=>!additive(s)),id);
   assert.equal(a.hardMinutes,b.hardMinutes,id);
   const addedSeconds=w=>w.steps.filter(additive).reduce((n,s)=>n+s.seconds,0);
   assert.equal(addedSeconds(b)-addedSeconds(a),1800,id);
   const padding=b.steps.filter(additive);
   assert.ok(padding.every(s=>s.kind==='endurance'&&s.percentFtp<=65),id);
   assert.ok(b.steps.indexOf(padding[0])<b.steps.findIndex(s=>s.kind==='work'),id);
   assert.ok(b.steps.indexOf(padding[1])>b.steps.findLastIndex(s=>s.kind==='work'),id);
   assert.ok(load(session(t,level,shortest+30))>load(session(t,level,shortest)),id);
  }
  const byLevel=t.levels.map(level=>buildLibraryWorkout(session(t,level,90)));
  assert.ok(byLevel[0].hardMinutes<byLevel[1].hardMinutes&&byLevel[1].hardMinutes<byLevel[2].hardMinutes,id);
  const targetSet=w=>[...new Set(w.steps.filter(s=>s.kind==='work').map(s=>s.percentFtp))];
  assert.deepEqual(targetSet(byLevel[0]),targetSet(byLevel[2]),id);
 }
});

test('each new workout is a built-in automatic candidate when its phase and time fit',()=>{
 for(const id of added){
  const t=getTemplate(id);
  const options={type:workoutFocus(t),phase:t.phases[0],discipline:t.disciplines[0],durationMinutes:minimumDuration(t)};
  assert.ok(libraryCandidates(options).some(s=>s.templateId===id),id);
  assert.ok(libraryCandidates({...options,durationMinutes:minimumDuration(t)-15}).every(s=>s.templateId!==id),id);
  assert.ok(libraryCandidates({...options,phase:'Recovery'}).every(s=>s.templateId!==id),id);
 }
});

test('weekly proposals actually select a mix of existing and new recipes within TSS and quality limits',()=>{
 const picked=new Set(),dates=weekDates('2026-12-07'),cache=new Map();
 const estimate=s=>{
  const key=[s.type,s.durationMinutes,s.templateId,s.level,s.group,s.groupIntensity,s.prescribedPhase].join(':');
  if(!cache.has(key))cache.set(key,load(s));
  return cache.get(key);
 };
 for(const [index,discipline,phase,target] of [[0,'xco','Build',320],[1,'xco','Build',350],[2,'road','Build',370],[3,'gravel','Base',310],[4,'xco','Recovery',160],[6,'gravel','Build',345],[7,'xco','Build',338]]){
  const availability=Object.fromEntries(dates.map((d,i)=>[d,{available_minutes:[0,75,150,75,0,60,150][i]}]));
  const qualityTypes=discipline==='xco'?['vo2max','anaerobic','threshold']:['threshold','vo2max'];
  const plan=optimizeWeek({dates,availability,target,phase,maxQuality:phase==='Recovery'?0:2,qualityTypes,fixed:[dates[6]],groupIntensity:'easy',
   sessionLoad:estimate,sessionCandidates:(type,durationMinutes,date)=>libraryCandidates({type,durationMinutes,date,discipline,phase,weekIndex:index})});
  assert.ok(plan.estimatedKnownLoad<=target+.01);
  assert.ok(plan.automaticQuality<=(phase==='Recovery'?0:2));
  for(const s of plan.sessions){
   assert.ok(s.durationMinutes<=availability[s.date].available_minutes);
   if(phase==='Recovery')assert.ok(!isQuality(s));
   if(s.templateId)picked.add(s.templateId);
  }
 }
 assert.ok([...picked].filter(id=>added.has(id)).length>=2,JSON.stringify([...picked]));
 assert.ok([...picked].some(id=>!added.has(id)));
});
