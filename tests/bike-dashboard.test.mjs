import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bikeHistory,cyclingSummary,axisMax,historyStart} from '../src/core/bike-dashboard.js';
const ride=(id,date,trainingLoad,sport='Ride')=>({id,date,trainingLoad,sport,durationMinutes:60});
test('history across year boundary includes one bar per distinct cycling activity and explicit missing values',()=>{
 const rows=bikeHistory([ride('a','2026-12-31',25),ride('b','2026-12-31',50),ride('a','2026-12-31',25),ride('gym','2026-12-31',10,'WeightTraining'),ride('c','2027-01-01',null),ride('future','2027-01-02',100)], [{date:'2026-12-30',ctl:40,atl:50},{date:'2027-01-01',ctl:41,atl:null}], '2026-12-30','2027-01-01');
 assert.equal(rows.length,3);assert.deepEqual(rows[1].rides.map(a=>a.trainingLoad),[25,50]);assert.equal(rows[1].ctl,null);assert.equal(rows[2].atl,null);assert.equal(rows[2].rides[0].trainingLoad,null);
});
test('7-day cycling totals exclude other sports and duplicate ids; missing load not zero',()=>{
 const x=cyclingSummary([ride('a','2026-12-31',20),ride('a','2026-12-31',20),ride('b','2026-12-30',null),ride('run','2026-12-31',80,'Run'),ride('old','2026-12-20',100)],'2026-12-25','2026-12-31');
 assert.deepEqual(x,{rides:2,minutes:120,load:20,missingMinutes:false,missingLoad:true});assert.equal(historyStart('2027-01-01',30),'2026-12-03');
});
test('axis scales independently and always contain actual values',()=>{for(const n of [0,1,7,49,62,132,1000]){assert.ok(axisMax(n)>=n);assert.ok(axisMax(n)>0)}});
