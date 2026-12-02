import test from 'node:test';
import assert from 'node:assert/strict';
import { planOverviewProgress } from '../planner-model.js';
const dates=['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06'];
const today=dates[2];
const planned=dates.map((date,i)=>({date,load:[60,80,40,50,0,60,100][i]}));
const actual=[{id:'a',date:dates[0],trainingLoad:90},{id:'b',date:today,trainingLoad:65},{id:'c',date:today,trainingLoad:15}];
test('past missed training and completed today never count as remaining planned load',()=>{
 const r=planOverviewProgress({dates,today,planned,actual});
 assert.deepEqual(r.done,{total:170,missing:0});
 assert.deepEqual(r.remaining,{total:210,missing:0});
 assert.equal(r.projected,380);
});
test('today remains planned when not yet completed, duplicate activity counted once',()=>{
 const r=planOverviewProgress({dates,today,planned,actual:[actual[0],actual[0]]});
 assert.equal(r.done.total,90);assert.equal(r.remaining.total,250);assert.equal(r.projected,340);
});
test('failed retrieval or missing load does not imply zero TSS',()=>{
 assert.equal(planOverviewProgress({dates,today,planned,actual:null}).projected,null);
 assert.equal(planOverviewProgress({dates,today,planned,actual:[{id:'x',date:today,trainingLoad:null}]}).projected,null);
});
