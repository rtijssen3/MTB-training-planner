import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PRIVATE_PROTOCOL,importPrivateCatalog,readPrivateCatalog,parsePrivateCatalog,privateWorkoutMinutes,samePrivateWorkout} from '../src/workouts/private-library.js';
import {manualWorkoutValidation} from '../src/core/workout-display.js';
import {editorOptions,editorSelection,savedPrivateOption} from '../src/workouts/editor-selection.js';
import {createLocalPlannerStore} from '../src/data/local-planner-store.js';
import {readSnapshot,installSnapshot} from '../src/data/planner-snapshot.js';
import {workoutInfo} from '../src/workouts/workout-service.js';
import {workoutText} from '../src/workouts/export.js';
import {libraryCandidates,templateTitle} from '../src/workouts/library.js';
import {isQuality} from '../src/workouts/progression.js';

const warmup={seconds:600,percentFtp:60,percentFtpLow:55,percentFtpHigh:65,label:'Rustige start',kind:'warmup'};
const work={seconds:2415,percentFtp:67,label:'Duurwerk',kind:'endurance',cadence:92};
const ride={id:'fixture-ride',title:'Eigen duurvariant',type:'endurance',steps:[warmup,work]};
const ramp={id:'fixture-ramp',title:'Eigen test',type:'threshold',test:true,variable:true,instructions:'Vrije uitvoering.',steps:[warmup,{seconds:60,percentFtp:220,percentFtpLow:215,percentFtpHigh:225,label:'Teststap',kind:'work'}]};
const bundle={version:1,workouts:[ride,ramp]};
const date='2026-11-25',start='2026-11-23';
const session={date,type:ride.type,protocol:PRIVATE_PROTOCOL,durationMinutes:51,importedWorkout:ride,prescribedPhase:'Opbouw',manual:true};
function storage(){
 const m=new Map();return {get length(){return m.size;},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
}

test('catalog import is account-isolated, idempotent and all-or-nothing',()=>{
 const local=storage();
 assert.deepEqual(importPrivateCatalog(local,'one',JSON.stringify(bundle)),{added:2,skipped:0,total:2});
 assert.deepEqual(importPrivateCatalog(local,'one',bundle),{added:0,skipped:2,total:2});
 assert.equal(readPrivateCatalog(local,'two').length,0);
 assert.throws(()=>importPrivateCatalog(local,'one',{version:1,workouts:[{...ride,id:'new'},{...ramp,title:'changed'}]}),/al in gebruik/);
 assert.equal(readPrivateCatalog(local,'one').length,2);
 assert.throws(()=>parsePrivateCatalog({version:1,workouts:[ride,ride]}),/Dubbele/);
 assert.throws(()=>parsePrivateCatalog({version:1,workouts:[{...ride,steps:[{...warmup,percentFtpHigh:50}]}]}),/bandbreedte/);
 assert.throws(()=>parsePrivateCatalog({version:1,workouts:[{...ride,steps:[{...warmup,percentFtp:251}]}]}),/trainingsblok/);
 assert.throws(()=>parsePrivateCatalog({version:2,workouts:[ride]}),/versie 1/);
});

test('exact interval durations and power ranges are unchanged in preview and export',()=>{
 const info=workoutInfo(session);
 assert.equal(info.workout.steps.at(-1).seconds,2415);
 assert.equal(info.workout.durationMinutes,50.25);
 assert.equal(info.load>0,true);
 assert.equal(info.workout.steps[0].percentFtpLow,55);
 assert.equal(info.workout.steps[0].percentFtpHigh,65);
 assert.equal(info.workout.steps[0].watts,180);
 assert.equal(workoutText(info.workout),'- 10m 55-65%\n- 2415s 67% 92rpm');
 assert.equal(templateTitle(session),ride.title);
 assert.equal(manualWorkoutValidation({...session,capacity:45}).overCapacity,true);
 assert.equal(manualWorkoutValidation({...session,capacity:45}).valid,true);
 assert.equal(manualWorkoutValidation({durationMinutes:51,type:'endurance',capacity:45}).valid,false);
 assert.equal(workoutInfo({...session,durationMinutes:50}).workout,null);
});

test('snapshot carries selected private recipe without syncing browser catalog',()=>{
 const origin=storage(),destination=storage();
 importPrivateCatalog(origin,'one',bundle);
 createLocalPlannerStore(origin,'one').storeSessions(start,[session]);
 const snapshot=readSnapshot(origin,'one');
 assert.equal(JSON.stringify(snapshot).includes(ramp.title),false);
 const reordered=JSON.parse(JSON.stringify(snapshot,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).reverse()):v));
 installSnapshot(destination,'one',reordered);
 const restored=createLocalPlannerStore(destination,'one').getSession(date);
 assert.equal(readPrivateCatalog(destination,'one').length,0);
 assert.equal(samePrivateWorkout(session,restored),true);
 assert.equal(workoutInfo(restored).workout.durationMinutes,50.25);
 assert.equal(editorSelection('endurance',savedPrivateOption(restored),restored).exactDuration,'50m 15s');
});

test('imported variable tests are manually selectable only under Prestatietest, with indicative TSS and no export',()=>{
 const catalog=parsePrivateCatalog(bundle);
 const rows=editorOptions('test',null,catalog);
 assert.equal(rows.some(t=>t.id==='private:fixture-ramp'),true);
 assert.equal(editorOptions('threshold',null,catalog).some(t=>t.id==='private:fixture-ramp'),false);
 const rampSession={...session,type:ramp.type,importedWorkout:ramp,durationMinutes:privateWorkoutMinutes(ramp)};
 const info=workoutInfo(rampSession);
 assert.equal(info.workout.steps.at(-1).percentFtp,220);
 assert.equal(info.estimatedTest,true);
 assert.equal(isQuality(rampSession),true);
 assert.throws(()=>workoutText(info.workout),/Prestatietest/);
 assert.match(workoutInfo({...rampSession,prescribedPhase:'Herstel'}).reason,/herstelweek/);
 assert.equal(libraryCandidates({type:'threshold',phase:'Build',discipline:'xco',durationMinutes:75}).some(x=>x.protocol===PRIVATE_PROTOCOL),false);
});
