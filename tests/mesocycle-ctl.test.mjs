import test from 'node:test';
import assert from 'node:assert/strict';
import {mesocycleStatus,expectedMesocycleCtl,compareMesocycleCtl,latestFitnessByDate} from '../src/core/mesocycle-ctl.js';
const plan={weeks:[
 {start:'2026-11-16',end:'2026-11-22',phase:'Base',targetLoad:560},
 {start:'2026-11-23',end:'2026-11-29',phase:'Build',targetLoad:630},
 {start:'2026-11-30',end:'2026-12-06',phase:'Recovery',targetLoad:280}
]};
const expectedOne=(value,daily,days)=>value+(daily-value)*(1-Math.exp(-days/42));
const anchor={date:'2026-11-15',ctl:48,atl:50};
const almost=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' '+b);
test('mesocycle week/anchor uses actual Monday–Sunday dates, not a calendar week number',()=>{
 assert.equal(mesocycleStatus(null,'2026-11-23').state,'none');
 assert.equal(mesocycleStatus(plan,'2026-11-15').state,'future');
 assert.equal(mesocycleStatus(plan,'2026-11-16').index,0);
 assert.equal(mesocycleStatus(plan,'2026-11-22').index,0);
 const current=mesocycleStatus(plan,'2026-11-23');
 assert.equal(current.index,1);assert.equal(current.anchorDate,'2026-11-15');
 assert.equal(mesocycleStatus(plan,'2026-12-07').state,'ended');
});
test('date-matched CTL reference builds from the anchor with planned targets, not the latest actual',()=>{
 const status=mesocycleStatus(plan,'2026-11-26'),ref=expectedOne(expectedOne(48,80,7),90,3);
 almost(expectedMesocycleCtl(plan.weeks,'2026-11-25',48),ref);
 const data=compareMesocycleCtl({status,anchor,latest:{date:'2026-11-25',ctl:48+(ref-48)*.75}});
 almost(data.expected,ref);assert.equal(data.pct,75);assert.ok(data.delta<0);
 const ahead=compareMesocycleCtl({status,anchor,latest:{date:'2026-11-25',ctl:70}});
 assert.ok(ahead.pct>100&&ahead.delta>0);
 const belowStart=compareMesocycleCtl({status,anchor,latest:{date:'2026-11-25',ctl:47}});
 assert.equal(belowStart.pct,0);assert.equal(belowStart.gained,-1);
});
test('flat/declining plan shows difference but does not divide by zero or a negative gain',()=>{
 for(const tss of [336,200]){
  const block={weeks:[{...plan.weeks[0],targetLoad:tss}]},status=mesocycleStatus(block,'2026-11-17');
  const compare=compareMesocycleCtl({status,anchor,latest:{date:'2026-11-17',ctl:45}});
  assert.equal(compare.pct,null);assert.ok(Number.isFinite(compare.delta));
 }
});
test('missing history or invalid week data never produces a guessed reference',()=>{
 const status=mesocycleStatus(plan,'2026-11-26'),latest={date:'2026-11-25',ctl:54};
 assert.equal(compareMesocycleCtl({status,latest,anchor:null}),null);
 assert.equal(compareMesocycleCtl({status,latest,anchor:{...anchor,date:'2026-11-14'}}),null);
 assert.equal(compareMesocycleCtl({status,latest:anchor,anchor}),null);
 assert.equal(expectedMesocycleCtl([plan.weeks[0],plan.weeks[2]],'2026-12-03',48),null);
 assert.equal(expectedMesocycleCtl([{...plan.weeks[0],targetLoad:null}],'2026-11-19',48),null);
});
test('latest valid CTL is dated, never uses future rows and need not have ATL',()=>{
 const recent={date:'2026-11-25',ctl:54};
 assert.deepEqual(latestFitnessByDate([{date:'2026-11-26',ctl:60},recent,anchor,{date:'2026-11-24',ctl:null}],'2026-11-25'),recent);
 assert.equal(latestFitnessByDate([{date:'2026-11-27',ctl:65}],'2026-11-25'),null);
});
test('a recovery week with a declining reference hides the ring even after earlier gains',()=>{
 const status=mesocycleStatus(plan,'2026-12-03'),latest={date:'2026-12-03',ctl:54};
 const comparison=compareMesocycleCtl({status,anchor,latest});
 assert.ok(comparison.expected>anchor.ctl);
 assert.equal(comparison.pct,null);assert.ok(Number.isFinite(comparison.delta));
});
