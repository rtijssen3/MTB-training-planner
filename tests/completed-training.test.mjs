import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyCompletedRide,planWeekProgress} from '../src/core/completed-training.js';
const zones={Z1:10,Z2:30,Z3:0,Z4:0,Z5:15,Z6:0,Z7:0};
const activity={zonesStatus:'complete',zMinutes:zones,class:'HIIT',intervalSummary:[{durationMin:5,intensity:115},{durationMin:5,intensity:115}]};
test('specific interval evidence refines native HIIT class',()=>{
  const result=classifyCompletedRide(activity);
  assert.equal(result.type,'vo2max');assert.equal(result.sourceClass,'HIIT');
});
test('native classification is retained when power is unavailable',()=>{
  assert.equal(classifyCompletedRide({class:'Base'}).label,'Base');
  assert.equal(classifyCompletedRide({class:'VO2 Max'}).type,'vo2max');
  assert.equal(classifyCompletedRide({}).type,'unknown');
});
test('completed TSS replaces past and occupied today plans',()=>{
  const dates=['2026-11-30','2026-12-01','2026-12-02','2026-12-03'];
  const options={dates,today:dates[2],target:200,actual:[{date:dates[0],trainingLoad:65},{date:dates[2],trainingLoad:25}],planned:[{date:dates[0],load:50},{date:dates[1],load:70},{date:dates[2],load:80},{date:dates[3],load:100}]};
  const p=planWeekProgress(options);
  assert.equal(p.done.total,90);assert.equal(p.future.total,100);assert.equal(p.expected,190);assert.equal(p.delta,10);
  assert.equal(planWeekProgress({...options,failed:true}).expected,null);
  assert.equal(planWeekProgress({...options,actual:[{date:dates[0],trainingLoad:null}]}).expected,null);
});
