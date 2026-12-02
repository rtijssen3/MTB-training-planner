import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCompletedWorkout,evidenceForActivity } from '../training-decision-model.js';
const activity=(extra={})=>({date:'2026-12-02',zonesStatus:'complete',zMinutes:{Z1:10,Z2:30,Z3:0,Z4:0,Z5:0,Z6:0,Z7:0},...extra});
test('VO2 label follows shared planning evidence rather than provider distribution',()=>{
 const a=activity({class:'Polarized',zMinutes:{Z1:25,Z2:15,Z3:0,Z4:0,Z5:15,Z6:0,Z7:0},intervalSummary:[{durationMin:5,intensity:115},{durationMin:5,intensity:112}]});
 const r=classifyCompletedWorkout(a);
 assert.equal(r.type,'vo2max');assert.equal(r.providerClass,'Polarized');assert.deepEqual(r.indicators,evidenceForActivity(a).indicators);
});
test('threshold, sweet spot, endurance and recovery remain distinct estimates',()=>{
 assert.equal(classifyCompletedWorkout(activity({intervalSummary:[{durationMin:8,intensity:99},{durationMin:8,intensity:100}]})).type,'threshold');
 assert.equal(classifyCompletedWorkout(activity({sweetSpotMinutes:25,intervalSummary:[{durationMin:12,intensity:92},{durationMin:13,intensity:93}]})).type,'sweetspot');
 assert.equal(classifyCompletedWorkout(activity()).type,'endurance');
 assert.equal(classifyCompletedWorkout(activity({zMinutes:{Z1:30,Z2:2,Z3:0,Z4:0,Z5:0,Z6:0,Z7:0}})).type,'recovery');
});
test('no fabricated workout class from HR or missing measurements',()=>{
 assert.equal(classifyCompletedWorkout(null).type,'unknown');
 const r=classifyCompletedWorkout({class:'HIIT',hrZoneMinutes:[1,20,10]});
 assert.equal(r.type,'unknown');assert.equal(r.providerClass,'HIIT');
});
test('isolated sprint does not imply VO2 workout',()=>{
 assert.equal(classifyCompletedWorkout(activity({intervalSummary:[{durationMin:.3,intensity:180}]})).type,'mixed');
});

const hr=(z,extra={})=>({hrZonesStatus:'complete',hrZoneSchemeValid:true,hrCoverage:1,hrZoneMinutes:z,...extra});
test('HR fallback estimates recovery, endurance, tempo, threshold and high intensity',()=>{
 for(const [z,type] of [
  [[50,5,0,0,0,0,0],'recovery'],[[10,70,5,0,0,0,0],'endurance'],
  [[5,20,35,3,0,0,0],'tempo'],[[10,15,10,25,0,0,0],'threshold-like'],
  [[10,15,0,5,12,0,0],'mixed'],[[5,60,5,0,0],'endurance']
 ]){const r=classifyCompletedWorkout(hr(z));assert.equal(r.type,type);assert.equal(r.source,'heart-rate');assert.match(r.label,/\(HR\)/);}
});
test('poor coverage, unknown scheme and zero duration remain unknown',()=>{
 for(const a of [hr([10,60,0,0,0],{hrCoverage:.4}),hr([10,60,0,0,0],{hrZoneSchemeValid:false}),hr([0,0,0,0,0]),hr([10,60,0,0,0],{hrCoverage:null})])assert.equal(classifyCompletedWorkout(a).type,'unknown');
});
test('valid power takes precedence; empty or explicit non-meter power uses HR',()=>{
 const h=hr([5,60,0,0,0,0,0]);
 assert.equal(classifyCompletedWorkout(activity(h)).source,'power');
 assert.equal(classifyCompletedWorkout(activity({...h,powerMeter:false})).source,'heart-rate');
 assert.equal(classifyCompletedWorkout(activity({...h,zMinutes:{Z1:0,Z2:0,Z3:0,Z4:0,Z5:0,Z6:0,Z7:0}})).source,'heart-rate');
});
