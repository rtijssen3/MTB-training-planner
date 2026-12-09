import test from 'node:test';
import assert from 'node:assert/strict';
import {libraryForCategory,libraryCandidates,getTemplate,workoutFocus,buildLibraryWorkout,minimumDuration,validTemplateSession} from '../src/workouts/library.js';
import {editorOptions,editorSelection} from '../src/workouts/editor-selection.js';
import {phaseWorkoutFocusOrder} from '../src/engine/discipline-policy.js';
import {classifyCompletedWorkout,evidenceForActivity} from '../training-decision-model.js';
const choices={tempo:'tempo-double-v1',sweetspot:'sprint-sweetspot-v1',threshold:'threshold-10-v1'};
test('separate workout focus preserves historical stored threshold family and recipe identity',()=>{
 for(const [focus,id] of Object.entries(choices)){
  assert.equal(workoutFocus({type:'threshold',templateId:id}),focus);
  const rows=editorOptions(focus,null);
  assert.ok(rows.some(x=>x.id===id));
  for(const [other,otherId] of Object.entries(choices))if(other!==focus)assert.ok(!rows.some(x=>x.id===otherId));
  const choice=editorSelection(focus,id,null);
  assert.equal(choice.type,'threshold');
  const durationMinutes=minimumDuration(getTemplate(id),1);
  assert.ok(validTemplateSession({type:'threshold',protocol:'library',templateId:id,level:1,durationMinutes}));
 }
});
test('automatic candidate categories cannot substitute tempo for true threshold',()=>{
 for(const focus of Object.keys(choices)){
  const rows=libraryCandidates({type:focus,phase:'Build',discipline:'xco',durationMinutes:90});
  assert.ok(rows.length>0,focus);
  assert.ok(rows.every(s=>workoutFocus(s)===focus));
 }
 for(const s of libraryCandidates({type:'threshold',phase:'Peak',discipline:'xco',durationMinutes:90})){
  const w=buildLibraryWorkout(s);assert.ok(w.steps.some(x=>x.kind==='work'&&x.percentFtp>=95));
 }
});
test('early base favors sweet spot, late base and build favor threshold over tempo, recovery excludes all',()=>{
 const early=phaseWorkoutFocusOrder('xco','Base','none',[],0);
 assert.ok(early.indexOf('sweetspot')<early.indexOf('threshold'));
 for(const [phase,pos] of [['Base',1],['Build',0],['Build',1]]){
  const order=phaseWorkoutFocusOrder('xco',phase,'none',[],pos);
  assert.ok(order.indexOf('threshold')>=0&&order.indexOf('threshold')<order.indexOf('sweetspot')&&order.indexOf('sweetspot')<order.indexOf('tempo'));
 }
 assert.deepEqual(phaseWorkoutFocusOrder('xco','Recovery'),[]);
});
test('completed sweet spot and tempo never count as completed threshold',()=>{
 for(const [intensity,focus] of [[82,'tempo'],[92,'sweetspot'],[100,'threshold']]){
  const a={zonesStatus:'complete',zMinutes:{Z1:10,Z2:10,Z3:20,Z4:20,Z5:0,Z6:0,Z7:0},intervalSummary:[{durationMin:10,intensity},{durationMin:10,intensity}]};
  assert.equal(classifyCompletedWorkout(a).type,focus);
  assert.equal(evidenceForActivity(a).indicators.includes('repeated-threshold-like-intervals-observed'),focus==='threshold');
 }
});
