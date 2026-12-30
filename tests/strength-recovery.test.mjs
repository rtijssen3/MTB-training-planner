import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarizeStrength} from '../src/core/strength-recovery.js';
import {normalizeStrengthActivity} from '../supabase/functions/intervals-read/strength-data.js';
const s=(type='normal',rpe=8)=>({type,reps:10,kg:50,rpe});
const act=(over={})=>({id:'i1',type:'WeightTraining',start_date_local:'2026-12-29T10:00:00',moving_time:3600,name:'Push',strength:{source:'HEVY',external_id:'x',exercises:[{name:'Bench',measure:'weight_reps',muscles:['chest'],secondary:['triceps','chest'],sets:[s('warmup'),s(),s()]}]},...over});
const calc=(a,now='2026-12-30T10:00:00')=>summarizeStrength(a,{now:new Date(now),startDate:'2026-12-24'});
const muscle=(a,key)=>a.muscles.find(m=>m.key===key);
test('warmup excluded, primary and secondary muscle weighted sets, no double count',()=>{let x=calc([act(),act({id:'i2'})]);assert.equal(x.sessions.length,1);assert.equal(x.workingSets,2);assert.equal(x.volumeKg,1000);assert.equal(muscle(x,'chest').sets,2);assert.equal(muscle(x,'triceps').sets,1);assert.equal(muscle(x,'quads').recovery,null)});
test('recovery indication increases with elapsed time and failure increases fatigue',()=>{const early=calc([act()],'2026-12-29T12:00:00'),later=calc([act()]);assert.ok(muscle(later,'chest').recovery>muscle(early,'chest').recovery);const fail=act();fail.strength.exercises[0].sets=[s('failure',10),s('failure',10)];assert.ok(muscle(calc([fail]),'chest').recovery<muscle(later,'chest').recovery)});
test('no recorded data does not silently imply recovered muscles',()=>{const x=calc([]);assert.equal(x.sessions.length,0);assert.ok(x.muscles.every(m=>m.recovery===null));const y=calc([act(),act({id:'other',strength:null})]);assert.equal(y.recentUnknown,true);assert.equal(muscle(y,'chest').recovery,null)});
test('strength from merged Garmin activity works; cycling without strength ignored',()=>{const x=calc([act({id:'i2',type:'Workout'}),{id:'bike',type:'Ride',start_date_local:'2026-12-30T08:00:00'}]);assert.equal(x.sessions.length,1);assert.equal(x.workingSets,2)});
test('new unrelated exercise with no muscle assignment flags incomplete data',()=>{const a=act();a.strength.exercises.push({name:'Custom',muscles:[],sets:[s()]});const x=calc([a]);assert.deepEqual(x.unknownExercises,['Custom']);assert.equal(muscle(x,'chest').recovery,null)});
test('edge contract keeps sets, primary & secondary muscle groups, drops private notes and streams',()=>{const a=act({description:'private',streams:[1],latlng:[1,2]});a.strength.exercises[0].note='private';const x=normalizeStrengthActivity(a);assert.deepEqual(x.strength.exercises[0].muscles,['chest']);assert.deepEqual(x.strength.exercises[0].secondary,['triceps','chest']);assert.equal(x.strength.exercises[0].sets[1].kg,50);assert.equal(x.description,undefined);assert.equal(x.streams,undefined);assert.equal(x.strength.exercises[0].note,undefined)});

test('strength list detail fallback fills matching rows only, preserving unknown on failure',async()=>{
 const {enrichStrengthActivities}=await import('../supabase/functions/intervals-read/strength-data.js');
 const rows=[act(),act({id:'i2',strength:null}),act({id:'i3',strength:null})];
 const seen=[];const out=await enrichStrengthActivities(rows,async id=>{seen.push(id);if(id==='i3')throw Error('offline');return act({id});});
 assert.deepEqual(seen,['i2','i3']);assert.equal(out[1].strength.exercises.length,1);assert.equal(out[2].strength,null);assert.equal(rows[1].strength,null);
});
test('session detail keeps actual working repetitions, weights and RPE',()=>{const x=calc([act()]);assert.deepEqual(x.sessions[0].exercises[0].work[0],{reps:10,kg:50,rpe:8,seconds:null,meters:null,type:'normal'});});
