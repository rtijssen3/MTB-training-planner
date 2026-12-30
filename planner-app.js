import {bikeHistory,cyclingSummary,historyStart,HISTORY_RANGES} from './src/core/bike-dashboard.js';
import {renderBikeHistoryChart,clearBikeHistoryChart} from './src/ui/bike-history-chart.js';
import {summarizeStrength} from './src/core/strength-recovery.js';
import {renderStrengthDashboard} from './src/ui/strength-dashboard.js';
import {mesocycleStatus} from './src/core/mesocycle-ctl.js';
import {renderDashboardMesocycle} from './src/ui/dashboard-mesocycle.js';
import {createLocalPlannerStore} from './src/data/local-planner-store.js';
import {SPORT_LABELS,activitySport,sportTimeStats,calendarDayEntries,calendarDots} from './src/core/sport-presentation.js';
import {CROSS_TYPES,crossLoad,crossSport,matchCross,crossForecastRows,validCrossSession} from './src/core/cross-training.js';
import {TYPES as FEEDBACK_TYPES,RATINGS,activityMatches,isCyclingActivity,evaluateExecution,recommendLevel,selectRecentSessions} from './src/engine/workout-feedback.js';
import {formatIntensityMinutes,summarizePlannedLoads,manualWorkoutValidation} from './src/core/workout-display.js';
import {workoutText} from './src/workouts/export.js';
import {createCloudSync} from './src/data/cloud-sync.js';
import {readSnapshot} from './src/data/planner-snapshot.js';
import {normalizePlannerAvailability,isGroupRide,fixedGroupDates} from './src/core/planner-adapters.js';
import {optimizeWeek} from './src/engine/week-optimizer.js';
import {evaluateWeekFatigue} from './src/engine/week-fatigue.js';
import {disciplineTargets,disciplineQualityOrder,phasePosition,phaseAbilityTargets,phaseWorkoutFocusOrder,normalizeDiscipline,normalizeLimiter,aerobicFocus} from './src/engine/discipline-policy.js';
import {buildSkillProfile,describeMetric,skillLevel} from './src/engine/skill-profile.js';
import { raceWeekCount } from './src/engine/event-plan.js';
// Les 39 – geïntegreerde gebruikersinterface voor bestaande Supabase- en workoutmodellen.
// Trainingsplannen en workoutconcepten blijven lokaal; uitgevoerde activiteiten komen uit Intervals.icu.
import { supabase } from './supabase-client.js';
import { initializeAvailability } from './availability-service.js';
import { saveCalendarChecked } from './availability-api.js';
import { fetchIntervalsActivities, fetchIntervalsWellness, testIntervalsConnection, exportIntervalsWorkout, fetchSkillHistory, fetchStrengthActivities } from './intervals-api.js';
import { normalizeActivity } from './intervals-model.js';
import {workoutInfo} from './src/workouts/workout-service.js';
import {getTemplate,templateTitle,libraryForCategory,libraryCandidates,minimumDuration,workoutFocus} from './src/workouts/library.js';
import {observedTestResult} from './src/workouts/test-results.js';
import {LEGACY_SELECTION,editorOptions,editorSelection,editorMinimum} from './src/workouts/editor-selection.js';
import {progressionLevel,candidateSession,boundaryBlocks} from './src/workouts/progression.js';
import { buildPrivacySafeReport } from './training-analysis-model.js';
import { deriveAdaptiveWeekPolicy } from './adaptive-week-policy.js';
import { classifyCompletedWorkout } from './training-decision-model.js';
import {selectFitnessAnchor,actualLoads,forecastFitness} from './src/engine/fitness-forecast.js';
import {renderFitnessForecast} from './src/ui/fitness-forecast.js';
import {isQuality} from './src/workouts/progression.js';
import { derivePhaseWorkoutPolicy } from './phase-focus-policy.js';
import {
  WEEKDAYS,dateKey,parseDate,addDays,monday,weekDates,weekStartOf,weekNumber,
  monthWeeks,intervalChunks,createMesocycle,weekFor,effectivePlanWeek,typeLabel,sumKnownLoads,proposalAvailability,mergeFutureSessions,remainingWeekLoad,planOverviewProgress
} from './planner-model.js';

const $=id=>document.getElementById(id);
const today=()=>new Date();
const fmtMinutes=n=>n==null?'—':n>=60?`${Math.floor(n/60)}u ${String(n%60).padStart(2,'0')}m`:`${n}m`;
const num=n=>Number.isFinite(n)?Math.round(n).toLocaleString('nl-NL'):'—';
const prettyDate=key=>new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'short'}).format(parseDate(key));
const monthLabel=(y,m)=>new Intl.DateTimeFormat('nl-NL',{month:'long',year:'numeric'}).format(new Date(y,m,1));
const nowKey=()=>dateKey(today());
const sessionTitle=s=>s?.group?'Groepsrit':templateTitle(s)||typeLabel(s?.type);
const fixedLabel=value=>{const t=String(value||'').trim();return isGroupRide(t)?'Groepsrit':t;};

const app={savingWorkout:false,evaluationToken:0,dashboardRecords:[],feedbackRows:[],feedbackStatus:'',feedbackBusy:false,cloud:null,cloudBusy:false,cloudQueued:false,startupIssue:'',selectedCalendarDate:null,userId:null,plan:null,month:new Date(today().getFullYear(),today().getMonth(),1),focusedWeek:null,
  availability:new Map(),activityCache:new Map(),wellnessCache:new Map(),bikeRange:90,bikeHistoryBusy:false,wellness:null,activeTab:'dashboard',
  weekModal:null,workoutModal:null,renderNumber:0,authGeneration:0,activityError:null,planDirty:false,proposing:false,detailCache:new Map()};

function status(id,message,kind='') {const el=$(id);if(!el)return;if(el.dataset)delete el.dataset.proposal;el.textContent=message;el.classList.toggle('is-error',kind==='error');el.classList.toggle('is-good',kind==='good');}
function htmlNode(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;}
function add(parent,tag,cls,text){const node=htmlNode(tag,cls,text);parent.appendChild(node);return node;}
function cleanUser(){ $('l39-strength-body').replaceChildren();status('l39-strength-status','');renderedWeeks=null;lastReplan=null;status('l39-replan-status','');$('l39-propose').disabled=false;app.planEditor=null;app.savingWorkout=false;app.evaluationToken++;$('l39-analyze-limiters').disabled=false;app.dashboardRecords=[];clearBikeHistoryChart($('l39-bike-history'));$('l39-week-progress').hidden=true;$('l39-bike-skills').replaceChildren();$('l39-calendar-week-list').replaceChildren();$('l39-calendar-week-summary').replaceChildren();app.wellnessCache.clear();for(const id of ['l39-bike-ftp','l39-ctl','l39-atl','l39-tsb','l39-week-done','l39-week-bike-time','l39-week-bike-count','l39-bike-quality-count'])$(id).textContent='—';app.bikeRange=90;app.bikeHistoryBusy=false;app.weekModal=null;app.workoutModal=null;app.proposing=false;app.focusedWeek=null;app.feedbackRows=[];app.feedbackStatus='';app.feedbackBusy=false;app.cloud=null;app.cloudBusy=false;app.cloudQueued=false;app.startupIssue='';app.selectedCalendarDate=null;for(const id of ['l39-cloud-sync','l39-cloud-local','l39-cloud-remote'])$(id).disabled=false;app.userId=null;app.plan=null;app.planDirty=false;app.activityCache.clear();app.detailCache.clear();app.availability.clear();app.wellness=null;app.activityError=null;app.authGeneration++;$('l39-dashboard-body').hidden=true;$('l39-calendar-grid').replaceChildren();$('l39-mobile-calendar').replaceChildren();$('l39-two-weeks').replaceChildren();$('l39-fitness-forecast').replaceChildren();$('l39-timeline').replaceChildren();$('l39-feedback-list').replaceChildren();$('l39-skill-priorities').replaceChildren();$('l39-feedback-status').textContent='';for(const d of document.querySelectorAll('dialog[open]'))d.close();}
const store=()=>createLocalPlannerStore(localStorage,app.userId,today);
function localAvailability(){return store().localAvailability();}
function setLocalAvailability(data){store().setLocalAvailability(data);}
function readPlan(){return store().readPlan();}
function sessions(start){return store().sessions(start);}
function storeSessions(start,items,options){store().storeSessions(start,items,options);}
function getSession(date){return store().getSession(date);}
function crossSessions(start){return store().crossSessions(start);}
function crossOn(date){return crossSessions(weekStartOf(parseDate(date))).filter(s=>s.date===date);}
const SPORT_PATHS={bike:['M5.5 17.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7','M18.5 17.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7','m5.5 14 4-7 4 7h-8','m14 14 4.5-3.5-3-5H13','M8 7h3'],run:['M14 4a2 2 0 1 0 0 .01','m10 21 3-6-4-3 3-5 3 4 4 1','m4 16 5 1 2-3','m5 10 4-4 3 1'],strength:['M3 9v6M7 6v12M17 6v12M21 9v6M7 12h10M3 12h4M17 12h4'],other:['M3 12h4l3-7 4 14 3-7h4']};
function sportIcon(parent,sport){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.classList.add('l39-sport-icon','sport-'+sport);for(const d of SPORT_PATHS[sport]||SPORT_PATHS.other){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);svg.append(path);}parent.append(svg);return svg;}
function sportMark(parent,sport){parent.classList.add('l39-sport-card','sport-'+sport);parent.dataset.sport=sport;}
function titleWithIcon(parent,sport,title,done=false){const row=add(parent,'div','l39-sport-title');sportIcon(row,sport);add(row,'b','',title);if(done){const mark=add(row,'span','l39-sport-check','✓');mark.setAttribute('aria-label','Uitgevoerd');}return row;}

function crossButton(parent,s,matched=null){const b=add(parent,'button','l39-cross-chip '+s.sport);b.type='button';b.dataset.action='cross-edit';b.dataset.crossDate=s.date;b.dataset.crossId=s.id;sportMark(b,s.sport);titleWithIcon(b,s.sport,CROSS_TYPES[s.sport],!!matched);add(b,'span','',fmtMinutes(s.durationMinutes)+' · '+num(s.load)+' load');return b;}
function crossAdd(parent,date){const b=add(parent,'button','l39-cross-add','+ Overige training');b.type='button';b.dataset.action='cross-add';b.dataset.crossDate=date;return b;}
function trainingAdd(parent,date,compact=false){const b=add(parent,'button',compact?'l39-training-add compact':'l39-training-add',compact?'+':'+ Training toevoegen');b.type='button';b.dataset.action='training-add';b.dataset.addDate=date;b.setAttribute('aria-label','Training toevoegen · '+prettyDate(date));return b;}
function openTrainingPicker(date){if(!app.userId||date<nowKey()||app.proposing||app.savingWorkout)return;$('l39-add-date').min=nowKey();$('l39-add-date').value=date;$('l39-add-dialog').showModal();}
function chooseTraining(sport){const dialog=$('l39-add-dialog'),field=$('l39-add-date'),date=field.value;if(!dialog.open||!app.userId||!field.checkValidity()||date<nowKey()){field.reportValidity();return;}dialog.close();if(sport==='bike')openWorkout(date);else openCross(date,null,sport);}
function renderSportStats(parent,bike,cross,actual,{compact=false,failed=false}={}){
 const stats=sportTimeStats(bike,cross,actual),total=stats.reduce((v,s)=>({done:v.done+s.done,planned:v.planned+s.planned,missing:v.missing||s.missingMinutes}),{done:0,planned:0,missing:false});
 const host=add(parent,'div','l39-sport-stats'+(compact?' compact':''));
 if(!compact){const header=add(host,'div','l39-sport-stat-head');add(header,'strong','','Trainingstijd');add(header,'small','','Uitgevoerd / gepland');}
 for(const s of stats){const item=add(host,'div','l39-sport-stat sport-'+s.sport);item.dataset.sport=s.sport;const line=add(item,'div','l39-sport-stat-line');sportIcon(line,s.sport);if(!compact)add(line,'span','',SPORT_LABELS[s.sport]);add(line,'strong','',(failed?'—':fmtMinutes(s.done)+(s.missingMinutes?' + ?':''))+' / '+fmtMinutes(s.planned));if(!compact){const track=add(item,'div','l39-sport-track'),fill=add(track,'div','l39-sport-fill');fill.style.width=(failed?0:s.planned?Math.min(100,100*s.done/s.planned):s.done?100:0)+'%';if(s.sport!=='bike')add(item,'small','l39-sport-load',`${failed?'—':num(s.actualLoad)+(s.missingLoad?' + ?':'')} / ${num(s.plannedLoad)} load`);}}
 const foot=add(host,'div','l39-sport-stat-total');add(foot,'span','','Totale tijd');add(foot,'strong','',(failed?'—':fmtMinutes(total.done)+(total.missing?' + ?':''))+' / '+fmtMinutes(total.planned));
 return host;
}
let crossEditor=null;
function openCross(date,id=null,sport='run'){if(!app.userId||app.proposing||app.savingWorkout)return;const start=weekStartOf(parseDate(date)),old=id?crossSessions(start).find(s=>s.id===id):null;if(id&&!old)return;crossEditor={date,start,id,generation:app.authGeneration};$('l39-cross-title').textContent=prettyDate(date)+' · Overige training';$('l39-cross-sport').value=old?.sport||sport;$('l39-cross-duration').value=old?.durationMinutes??(sport==='strength'?45:30);$('l39-cross-load').value=old?.load??crossLoad(sport,Number($('l39-cross-duration').value));$('l39-cross-delete').hidden=!old;status('l39-cross-status','');$('l39-cross-dialog').showModal();}
function crossDefaults(resetDuration=false){const sport=$('l39-cross-sport').value;if(resetDuration)$('l39-cross-duration').value=sport==='run'?30:45;$('l39-cross-load').value=crossLoad(sport,Number($('l39-cross-duration').value));}
function refreshCrossView(){if(app.activeTab==='calendar')loadCalendar();else if(app.activeTab==='dashboard')loadDashboard();else renderTwoWeeks();syncPlanner({automatic:true});}
function saveCross(event){event.preventDefault();const e=crossEditor;if(!e||!app.userId||e.generation!==app.authGeneration||app.proposing)return;const item={id:e.id||crypto.randomUUID(),date:e.date,sport:$('l39-cross-sport').value,durationMinutes:Number($('l39-cross-duration').value),load:Number($('l39-cross-load').value)};if(!validCrossSession(item,weekDates(e.start))){status('l39-cross-status','Kies een geldige duur en load.','error');return;}store().storeCrossSessions(e.start,[...crossSessions(e.start).filter(s=>s.id!==item.id),item]);$('l39-cross-dialog').close();refreshCrossView();}
function deleteCross(){const e=crossEditor;if(!e?.id||!app.userId||e.generation!==app.authGeneration||app.proposing)return;store().storeCrossSessions(e.start,crossSessions(e.start).filter(s=>s.id!==e.id));$('l39-cross-dialog').close();refreshCrossView();}
function weekSessionStats(start){const week=effectivePlanWeek(app.plan,start,weekStartOf(today())).week;const items=sessions(start);
  const loads=new Map(items.map(s=>[s.date,workoutInfo(s,week).load]));
  return {...summarizePlannedLoads([...loads.values()],week?.targetLoad),items,loads};
}
function setTab(tab){
  if(!['dashboard','calendar','plan','strength','settings'].includes(tab))tab='dashboard';
  if(tab==='calendar'&&app.activeTab!=='calendar'){app.month=new Date(today().getFullYear(),today().getMonth(),1);app.selectedCalendarDate=nowKey();}
  app.activeTab=tab;
  for(const [name,id] of Object.entries({dashboard:'l39-dashboard',calendar:'l39-calendar-page',plan:'l39-plan-page',strength:'l39-strength-page',settings:'l39-settings-page'})){
    $(id).hidden=name!==tab;
  }
  for(const b of document.querySelectorAll('[data-tab]')){
    const active=b.dataset.tab===tab;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));
  }
  if(tab==='dashboard')loadDashboard();
  if(tab==='calendar')loadCalendar();
  if(tab==='plan')loadPlan();
  if(tab==='strength')loadStrength();
  if(tab==='settings')status('l39-connection-status','');
  if(tab!=='settings')history.replaceState(null,'',`#${tab}`);
}

async function availabilityForWeek(start,{force=false}={}){
  if(!app.userId)throw new Error('Je bent niet ingelogd.');
  if(!force&&app.availability.has(start))return app.availability.get(start);
  const generation=app.authGeneration,user=app.userId;
  const {state}=await initializeAvailability(user,parseDate(start));
  if(generation!==app.authGeneration)throw Error('Account gewijzigd.');
  if(!state||typeof state.getEffective!=='function')throw new Error('Kan beschikbaarheid niet ophalen.');
  const overrides=localAvailability();const result={};
  for(const key of weekDates(start)){
    const raw=state.getEffective(key)||{};
    result[key]=normalizePlannerAvailability(raw,Object.hasOwn(overrides,key)?overrides[key]:undefined);
  }
  app.availability.set(start,result);return result;
}
let strengthRequest=0;
async function loadStrength(){
 if(!app.userId)return;
 const generation=app.authGeneration,view=++strengthRequest;
 const current=()=>generation===app.authGeneration&&view===strengthRequest&&app.activeTab==='strength';
 const now=today(),oldest=dateKey(addDays(now,-13)),newest=dateKey(now),week=dateKey(addDays(now,-6));
 const host=$('l39-strength-body');host.replaceChildren();status('l39-strength-status','Krachttraining ophalen…');
 try{
  const activities=await fetchStrengthActivities(oldest,newest);if(!current())return;
  const data=summarizeStrength(activities,{now,startDate:week});
  await renderStrengthDashboard(host,data,{isCurrent:current});if(!current())return;
  status('l39-strength-status',data.sessions.length?'Synchroon met Intervals.icu':'Geen krachttraining gevonden. Verbind Hevy met Intervals.icu.');
 }catch(e){if(current())status('l39-strength-status','Krachtgegevens niet beschikbaar: '+e.message,'error');}
}

async function getActivitiesRange(start,end,{force=false}={}) {
  const generation=app.authGeneration;
  const cacheKey=`${start}:${end}`;
  if(!force&&app.activityCache.has(cacheKey))return app.activityCache.get(cacheKey);
  const all=[];
  for(const chunk of intervalChunks(start,end,28)){
    const raw=await fetchIntervalsActivities(chunk.oldest,chunk.newest);
    if(generation!==app.authGeneration)throw Error('Account gewijzigd.');
    all.push(...raw.map(normalizeActivity));
  }
  const unique=[...new Map(all.map(a=>[a.id,a])).values()];
  app.activityCache.delete(cacheKey);app.activityCache.set(cacheKey,unique);
  return unique;
}

// Only fetch private activity details through the authenticated, user-restricted Edge Function.
// In-memory cache avoids repeated detail calls when regenerating a proposal in one session.
async function fetchActivityDetailForPlanning(id) {
  const generation=app.authGeneration,key=String(id);
  const cached=app.detailCache.get(key);
  if(cached && Date.now()-cached.at<10*60*1000)return cached.activity;
  const {data,error}=await supabase.functions.invoke('intervals-read',{
    body:{action:'get-activity-details',activityId:id}
  });
  if(generation!==app.authGeneration)throw Error('Account gewijzigd.');
  if(error)throw new Error('Ophalen van Intervals.icu-activiteitsdetails mislukt.');
  if(!data?.activity || typeof data.activity!=='object')throw new Error('Geen geldige activiteitsdetails.');
  app.detailCache.set(key,{at:Date.now(),activity:data.activity});
  return data.activity;
}

async function adaptivePolicyForWeek(records,weekStart,todayKey){
  const details=[];
  const unknownDates=[];
  // Do not silently use a partly fetched subset to claim complete intensity coverage.
  const bounded=records.filter(a=>a.date>=weekStart&&a.date<=todayKey);
  if(bounded.length>16){
    return {maxNewQuality:0,blockedQualityDates:weekDates(weekStart),
      remarks:['Meer dan 16 activiteiten deze week: automatische intensieve voorstellen uit voorzorg uitgeschakeld.']};
  }
  for(const record of bounded){
    if(record.id===null || record.id===undefined){unknownDates.push(record.date);continue;}
    try {
      const detail=await fetchActivityDetailForPlanning(record.id);
      // Date is derived from server-returned details, not from the title.
      if(!String(detail.start_date_local||'').startsWith(record.date)){
        unknownDates.push(record.date);
      } else details.push(detail);
    } catch { unknownDates.push(record.date); }
  }
  const report=buildPrivacySafeReport(details,{start:weekStart,end:todayKey});
  return deriveAdaptiveWeekPolicy({reportActivities:report.activities,unknownDates,weekStart,today:todayKey});
}

// DASHBOARD -------------------------------------------------------
// Fetch the recent 28 days first so KPIs never depend on the longer selected
// chart range. Historical chunks are scoped to this login and cached in memory.
async function wellnessForRange(start,end,{force=false}={}){
 const generation=app.authGeneration,key=start+':'+end;
 const cached=app.wellnessCache.get(key);
 if(!force&&cached&&Date.now()-cached.at<15*60*1000)return cached.rows;
 const rows=await fetchIntervalsWellness(start,end);
 if(generation!==app.authGeneration)throw Error('Account gewijzigd.');
 app.wellnessCache.set(key,{at:Date.now(),rows});return rows;
}
function renderBikeSkills(){
 const host=$('l39-bike-skills');host.replaceChildren();
 const profile=app.plan?.skillProfile,targets=disciplineTargets(normalizeDiscipline(app.plan?.discipline)),limiter=normalizeLimiter(app.plan?.limiter);
 if(!profile||profile.version!==1){add(host,'p','l39-caption','Nog geen geanalyseerd vaardigheidsprofiel. Open Plan overview en analyseer je profiel.');return;}
 add(host,'p','l39-caption','Analyse '+prettyDate(profile.asOf)+' · huidig niveau / disciplineprioriteit');
 for(const p of targets){
  const row=add(host,'div','bike-skill-row');add(row,'strong','',p.label+(limiter===p.skill?' · limiter':''));
  const current=skillLevel(profile.metrics?.[p.skill]?.score);
  const bars=add(row,'div','bike-skill-bars');
  for(const [name,value,cls] of [['Huidig',current,'current'],['Doel',p.target,'goal']]){
   const line=add(bars,'div','bike-skill-line');const track=add(line,'span','bike-skill-track '+cls);
   const fill=add(track,'i');fill.style.width=(value==null?0:value/5*100)+'%';track.setAttribute('role','meter');track.setAttribute('aria-label',p.label+' '+name);track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','5');if(value!=null)track.setAttribute('aria-valuenow',String(value));else track.setAttribute('aria-valuetext','Onbekend');
   add(line,'small','',value==null?'—':value+'/5');
  }
 }
}
function renderBikeWeek(activities,start,now,failed,week,indicative){
 const stat=cyclingSummary(activities,start,now);
 // Use the very same completed-load calculation as the selected calendar week.
 const {done}=planOverviewProgress({dates:weekDates(start),today:now,actual:failed?null:activities.filter(isCyclingActivity),planned:[]});
 $('l39-week-done').textContent=failed?'—':num(done.total)+(done.missing?' + ?':'');
 $('l39-week-bike-time').textContent=failed?'—':fmtMinutes(stat.minutes)+(stat.missingMinutes?' + ?':'');
 $('l39-week-bike-count').textContent=failed?'—':num(stat.rides);
 $('l39-bike-quality-count').textContent=failed?'—':stat.rides?'…':'0';
 $('l39-week-load-note').textContent=(done.missing?'Belasting deels onbekend. ':'')+(failed?'Uitgevoerde belasting niet beschikbaar.':!week?'Geen weekdoel.':indicative?'Weekdoel indicatief.':'Uitgevoerde fietstrainingen deze kalenderweek.');
 const bar=$('l39-week-progress'),target=week?.targetLoad;
 bar.hidden=failed||!!done.missing||!Number.isFinite(target)||target<=0;
 if(!bar.hidden){const pct=100*done.total/target;bar.firstElementChild.style.width=Math.min(100,pct)+'%';bar.setAttribute('aria-valuenow',String(Math.min(100,Math.round(pct))));bar.setAttribute('aria-valuetext',Math.round(pct)+'% van weekdoel');}
}
async function renderBikeRideDetails(activities,start,now,current){
 const recent=activities.filter(a=>isCyclingActivity(a)&&a.date>=start&&a.date<=now);
 const latest=activities.filter(a=>isCyclingActivity(a)&&a.date<=now).sort((a,b)=>b.date.localeCompare(a.date))[0];
 const relevant=[...new Map([...recent.slice(0,16),...(latest?[latest]:[])].map(a=>[a.id,a])).values()];
 const details=new Map();
 for(let i=0;i<relevant.length;i+=4){
  const chunk=relevant.slice(i,i+4);
  const results=await Promise.allSettled(chunk.map(a=>fetchActivityDetailForPlanning(a.id)));
  if(!current())return;
  results.forEach((r,j)=>{if(r.status==='fulfilled')details.set(chunk[j].id,r.value);});
 }
 const latestDetail=latest&&details.get(latest.id),recentFtp=latestDetail&&String(latestDetail.id)===latest.id&&String(latestDetail.start_date_local||'').slice(0,10)===latest.date?latestDetail.icu_ftp:null;
 $('l39-bike-ftp').textContent=Number.isFinite(recentFtp)&&recentFtp>0?num(recentFtp)+' W':'—';
 $('l39-bike-ftp-date').textContent=Number.isFinite(recentFtp)&&recentFtp>0?'FTP van rit · '+prettyDate(latest.date):'FTP laatste rit onbekend';
 const target=$('l39-bike-quality-count');if(!target)return;
 if(recent.length>16){target.textContent='—';target.title='Meer dan 16 ritten, intensiteitsanalyse niet volledig.';return;}
 let count=0,unknown=0;
 for(const a of recent){
  const detail=details.get(a.id);
  if(!detail||String(detail.start_date_local||'').slice(0,10)!==a.date){unknown++;continue;}
  try{const item=buildPrivacySafeReport([detail],{start:a.date,end:a.date}).activities[0];const observed=classifyCompletedWorkout(item);
   if(['vo2max','threshold','sweetspot','anaerobic','power'].includes(observed.type)||observed.type==='mixed'&&observed.indicators.some(x=>['repeated-vo2-like-intervals-observed','repeated-threshold-like-intervals-observed','explosive-efforts-observed','substantial-high-zone-time'].includes(x)))count++;
   else if(observed.type==='unknown'||observed.type==='mixed')unknown++;
  }catch{unknown++;}
 }
 target.textContent=unknown?(count?count+' + ?':'—'):String(count);target.title='Geschat uit vermogens-/hartslaggegevens; onbekende ritten tellen niet als bewezen intensief.';
}
async function loadDashboard({refreshRecent=true,background=false}={}){
 if(!app.userId)return;
 const generation=app.authGeneration,view=++app.renderNumber,plan=app.plan;
 const current=()=>generation===app.authGeneration&&view===app.renderNumber&&app.activeTab==='dashboard'&&plan===app.plan;
 const now=nowKey(),start=weekStartOf(today()),dates=weekDates(start),recentStart=historyStart(now,28);
 const {week,indicative}=effectivePlanWeek(plan,start,start),{anchorDate}=mesocycleStatus(plan,now);
 app.bikeHistoryBusy=true;
 if(!background){status('l39-dashboard-status','Laden…');status('l39-bike-history-status','Historische belasting ophalen…');
 $('l39-bike-ftp').textContent='—';$('l39-bike-ftp-date').textContent='FTP van laatste rit';
 clearBikeHistoryChart($('l39-bike-history'));}
 for(const b of document.querySelectorAll('[data-history-days]'))b.setAttribute('aria-pressed',String(Number(b.dataset.historyDays)===app.bikeRange));
 renderBikeSkills();
 const render=options=>renderDashboardMesocycle($('l39-dashboard-body'),{plan,today:now,prettyDate,...options});
 try{
  if(!background)render({loading:true});
  $('l39-current-week-label').textContent=`W${weekNumber(start)} · ${prettyDate(dates[0])} – ${prettyDate(dates[6])}`;
  $('l39-week-target').textContent=week?num(week.targetLoad):'—';
  if(!background){for(const id of ['l39-week-done','l39-week-bike-time','l39-week-bike-count','l39-bike-quality-count'])$(id).textContent='—';$('l39-week-progress').hidden=true;$('l39-week-load-note').textContent='';}
  const [a,w,b]=await Promise.allSettled([getActivitiesRange(recentStart,now,{force:refreshRecent}),wellnessForRange(recentStart,now,{force:refreshRecent}),anchorDate&&anchorDate<recentStart?wellnessForRange(anchorDate,anchorDate,{force:refreshRecent}):Promise.resolve([])]);
  if(!current())return;
  let activityError=a.status!=='fulfilled',wellnessError=w.status!=='fulfilled';
  let activities=a.status==='fulfilled'?[...a.value]:[],wellness=w.status==='fulfilled'?[...w.value]:[];
  let baseline=b.status==='fulfilled'?b.value:[];
  renderBikeWeek(activities,start,now,activityError,week,indicative);
  render({records:[...wellness,...baseline],error:wellnessError});
  if(!activityError)void renderBikeRideDetails(activities,start,now,current).catch(()=>{if(current())$('l39-bike-quality-count').textContent='—';});
  $('l39-dashboard-body').hidden=false;
  status('l39-dashboard-status',app.startupIssue|| (activityError||wellnessError?'Een deel van de gegevens is niet beschikbaar.':''),app.startupIssue||activityError||wellnessError?'error':'');
  // Select explicit period, chunk from today backwards so overlap reuses recent
  // requests. Limit concurrent calls; never issue a >31-day request.
  const oldest=historyStart(now,app.bikeRange),chunks=[];
  let end=historyStart(recentStart,2);
  while(end>=oldest){const from=historyStart(end,28);const oldestChunk=from<oldest?oldest:from;chunks.push([oldestChunk,end]);end=historyStart(oldestChunk,2);}
  for(let i=0;i<chunks.length;i+=2){
   const results=await Promise.allSettled(chunks.slice(i,i+2).flatMap(([from,to])=>[getActivitiesRange(from,to),wellnessForRange(from,to)]));
   if(!current())return;
   results.forEach((r,j)=>{if(r.status==='fulfilled'){if(j%2===0)activities.push(...r.value);else wellness.push(...r.value);}else if(j%2===0)activityError=true;else wellnessError=true;});
  }
  if(!current())return;
  const rows=bikeHistory(activities,wellness,oldest,now);
  renderBikeHistoryChart($('l39-bike-history'),rows,{prettyDate,onRide:a=>openCalendarCompleted(a.date,a.id),activityError,wellnessError});
  status('l39-bike-history-status',activityError||wellnessError?'Historie deels niet beschikbaar.':'',activityError||wellnessError?'error':'');
 }catch(e){if(current()){status('l39-dashboard-status','Fietsdashboard: '+e.message,'error');$('l39-dashboard-body').hidden=true;}}
 finally{if(view===app.renderNumber)app.bikeHistoryBusy=false;}
}

function renderCompletedWorkouts(activities,week,{host,selectedId=null,feedbackAllowed=true}={}){
  host.replaceChildren();
  for(const a of activities.filter(a=>selectedId===null||a.id===selectedId).sort((x,y)=>y.date.localeCompare(x.date))){
    const card=add(host,'article','l39-completed-card'),top=add(card,'button','l39-upcoming-card l39-completed-top'),date=add(top,'div','l39-upcoming-date');top.type='button';const sport=activitySport(a);sportMark(top,sport);
    add(date,'strong','',prettyDate(a.date).split(' ')[0]);add(date,'small','',WEEKDAYS[weekDates(weekStartOf(parseDate(a.date))).indexOf(a.date)]);
    sportIcon(top,sport);const content=add(top,'div','l39-upcoming-body');add(content,'strong','',a.name);add(content,'small','',`${fmtMinutes(a.durationMinutes)} · ${num(a.trainingLoad)} ${isCyclingActivity(a)?'TSS':'load'}`);
    const done=add(top,'span','l39-upcoming-arrow','›');done.setAttribute('aria-hidden','true');
    if(sport!=='bike'){top.dataset.action='completed';top.dataset.date=a.date;top.dataset.activityId=a.id;top.setAttribute('aria-label','Activiteitsdetails · '+a.name);continue;}
    const expanded=add(card,'div','l39-completed-expanded');expanded.hidden=true;
    const session=getSession(a.date),rides=activityMatches(session,activities),linked=!!session&&rides.length===1&&rides[0].id===a.id;
    const info=linked?workoutInfo(session,week):null;
    const comparison=add(expanded,'table','l39-evaluation-table'),head=add(comparison,'thead'),tr=add(head,'tr');
    for(const h of ['','Gepland','Uitgevoerd']){const th=add(tr,'th','',h);th.scope='col';}
    const body=add(comparison,'tbody');
    const compare=(label,planned,actual)=>{const r=add(body,'tr');const h=add(r,'th','',label);h.scope='row';add(r,'td','',planned);add(r,'td','',actual);};
    compare('Duur',linked?fmtMinutes(session.durationMinutes):'—',fmtMinutes(a.durationMinutes));
    compare('TSS / Load',info?num(info.load):'—',num(a.trainingLoad));
    const intervalCount=info?.workout?.steps.filter(s=>s.kind==='work').length??0;
    if(intervalCount&&!info?.workout?.test&&['threshold','vo2max','anaerobic','power'].includes(session?.type))compare('Intervallen',String(intervalCount),'Open evaluatie');
    if(!linked)add(expanded,'p','l39-caption',session&&rides.length>1?'Meerdere fietsactiviteiten op deze dag; geen automatische koppeling.':'Geen eenduidig gekoppelde geplande workout.');
    let rating=linked&&(!session.feedbackActivityId||session.feedbackActivityId===a.id)?session.feedback:null;
    const ratingLabel={easy:'Te gemakkelijk',good:'Goed uitvoerbaar',hard:'Te zwaar',neutral:'Niet goed te beoordelen'},ratingLine=add(expanded,'p','l39-caption',rating?'Beoordeling: '+ratingLabel[rating]:'');ratingLine.hidden=!rating;
    const toggle=top;toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-label',(rating?'Bewerk evaluatie':'Evalueer workout')+' · '+a.name);
    const panel=add(expanded,'div','l39-inline-evaluation');panel.hidden=true;
    toggle.addEventListener('click',async()=>{
      if(!panel.hidden){panel.hidden=true;expanded.hidden=true;toggle.setAttribute('aria-expanded','false');done.textContent='›';return;}
      panel.hidden=false;expanded.hidden=false;toggle.setAttribute('aria-expanded','true');done.textContent='⌃';
      const generation=app.authGeneration,token=app.evaluationToken;panel.replaceChildren();
      if(!linked||!feedbackAllowed){add(panel,'p','l39-caption',!linked?'Geen niveauadvies mogelijk zonder unieke koppeling met een bewaarde workout.':'Geen niveauadvies: uitgevoerd type wijkt af van het plan of is niet zeker herkend.');return;}
      add(panel,'p','l39-caption','Uitvoering ophalen…');
      let detail=null,testResult=null;
      if(info?.workout?.test){try{testResult=observedTestResult(session,await fetchSkillHistory(a.date,a.date));}catch{testResult={known:false,values:[],note:'Testgegevens niet beschikbaar. Probeer later opnieuw.'};}}
      else if(['threshold','vo2max','anaerobic','power'].includes(session.type)&&!session.group)try{detail=await fetchActivityDetailForPlanning(a.id);}catch{}
      if(generation!==app.authGeneration||token!==app.evaluationToken||!panel.isConnected||panel.hidden)return;
      const row=evaluateExecution(session,info?.workout,rides,detail);
      panel.replaceChildren();
      if(testResult){add(panel,'strong','','Waargenomen testresultaat');for(const value of testResult.values){const r=add(panel,'div','l39-activity-row');add(r,'span','',value.label);add(r,'strong','',value.value+' '+value.unit);}add(panel,'p','l39-caption',testResult.note);add(panel,'p','l39-caption','Analyseer het vaardigheidsprofiel opnieuw om nieuwe waargenomen vermogensrecords te verwerken.');}
      else if(row.required)add(panel,'p','l39-caption',`Intervallen: ${row.evidence==='unknown'?'onbekend':row.matched+' / '+row.required} · ${row.reason}`);
      else add(panel,'p','l39-caption',session.group?'Groepsrit: TSS is een Z2-schatting; geen niveauadvies.':session.type==='endurance'?'Duurtraining: beoordeling wordt bewaard, geen intervalniveau.':row.reason);
      const form=add(panel,'form','l39-evaluation-form');add(form,'strong','','Hoe heb je de training ervaren?');
      const choices=add(form,'fieldset','l39-evaluation-options');choices.setAttribute('aria-label','Eigen beoordeling');
      const name='evaluation-'+a.id;
      let selected=row.rating||'';
      for(const [value,label] of [['easy','Te gemakkelijk'],['good','Goed uitvoerbaar'],['hard','Te zwaar'],['neutral','Niet goed te beoordelen']]){
        const l=add(choices,'label'),input=add(l,'input');input.type='radio';input.name=name;input.value=value;input.checked=selected===value;input.required=true;l.append(document.createTextNode(' '+label));input.addEventListener('change',()=>{selected=value;updateAdvice();save.disabled=false;});
      }
      const advice=add(form,'div','l39-evaluation-advice');add(advice,'strong','','Trainingsadvies');const message=add(advice,'p','l39-caption');
      const updateAdvice=()=>{message.textContent=(!session.group&&FEEDBACK_TYPES.includes(session.type)&&row.level)?({easy:'Mogelijk toe aan een hoger niveau. Eerdere workouts en herstel worden meegewogen.',good:'Huidig niveau lijkt passend. Progressie hangt af van eerdere workouts en herstel.',hard:'Volgend voorstel kan een lager niveau gebruiken; neem voldoende herstel.',neutral:'Geen verhoging op basis van deze beoordeling.'})[selected]||'Kies je eigen beoordeling.':'Beoordeling bewaren als trainingshistorie; geen automatisch intervalniveau voor dit type.';};updateAdvice();
      const save=add(form,'button','l39-primary','Evaluatie bewaren');save.type='submit';save.disabled=!selected;
      const messageEl=add(form,'p','l39-status');messageEl.setAttribute('role','status');
      form.addEventListener('submit',e=>{e.preventDefault();if(generation!==app.authGeneration||!RATINGS.includes(selected))return;
        const current=getSession(a.date),currentRides=activityMatches(current,selectedId===null?app.dashboardRecords:activities);
        if(!current||['type','group','durationMinutes','protocol','level','templateId','prescribedPhase'].some(k=>current[k]!==session[k])||currentRides.length!==1||currentRides[0].id!==a.id){messageEl.textContent='Koppeling is gewijzigd. Vernieuw het dashboard.';return;}
        if(!saveFeedback(a.date,selected,a.id)){messageEl.textContent='Niet bewaard. Probeer opnieuw.';return;}
        rating=selected;session.feedback=selected;session.feedbackActivityId=a.id;ratingLine.hidden=false;ratingLine.textContent='Beoordeling: '+ratingLabel[rating];toggle.setAttribute('aria-label','Bewerk evaluatie · '+a.name);
        messageEl.textContent=info?.workout?.test?'Evaluatie bewaard. FTP is niet gewijzigd.':'Evaluatie bewaard. Volgende trainingsvoorstellen houden rekening met je beoordeling.';done.textContent='⌃';
      });
    });
  }
  if(!host.children.length)add(host,'p','l39-caption','Nog geen uitgevoerde trainingen deze week.');
}

// CALENDAR -------------------------------------------------------
async function loadCalendar(){
  if(!app.userId)return;
  const generation=app.authGeneration,view=++app.renderNumber;
  const y=app.month.getFullYear(),m=app.month.getMonth(),rows=monthWeeks(y,m);
  $('l39-month-title').textContent=monthLabel(y,m);
  status('l39-calendar-status','Activiteiten ophalen...');
  try{
    const [all]=await Promise.all([getActivitiesRange(rows[0].start,rows.at(-1).end,{force:true}),Promise.allSettled(rows.filter(row=>row.end>=nowKey()).map(row=>availabilityForWeek(row.start)))]);
    if(generation!==app.authGeneration||view!==app.renderNumber)return;
    renderCalendar(rows,all,m);
    status('l39-calendar-status',`${all.length} activiteiten geladen via Intervals.icu.`,'good');
  }catch(e){if(generation!==app.authGeneration||view!==app.renderNumber)return;app.activityError=e.message;renderCalendar(rows,[],m,true);
    status('l39-calendar-status',`Uitgevoerde activiteiten konden niet worden geladen: ${e.message}`,'error');}
}
function calendarEntry(parent,entry,date,phase,mobile=false){
 const a=entry.actual,s=entry.planned,sport=entry.sport,b=add(parent,'button',a?'l39-activity-chip':sport==='bike'?'l39-planned-chip':'l39-cross-chip '+sport);
 b.type='button';sportMark(b,sport);b.classList.add('l39-calendar-entry',entry.status);b.dataset.status=entry.status;
 if(a){b.dataset.action='completed';b.dataset.date=date;b.dataset.activityId=a.id;if(sport==='bike')b.dataset.evaluate='true';}
 else if(sport==='bike'){b.dataset.action='workout';b.dataset.date=date;if(date<nowKey())b.disabled=true;}
 else{b.dataset.action='cross-edit';b.dataset.crossDate=date;b.dataset.crossId=s.id;}
 const title=a?a.name:sport==='bike'?(s.fixedTitle||sessionTitle(s)):mobile?CROSS_TYPES[sport]:sport==='strength'?'Krachttraining':'Joggen';
 const load=a?a.trainingLoad:sport==='bike'?(s.fixedTitle?null:workoutInfo(s,phase).load):s.load;
 titleWithIcon(b,sport,title,!!a);add(b,'span','l39-entry-meta',s?.fixedTitle&&!a?fmtMinutes(s.durationMinutes)+' beschikbaar · vaste activiteit, nog geen workout':fmtMinutes(a?a.durationMinutes:s.durationMinutes)+' · '+num(load)+' '+(sport==='bike'?'TSS':'load')+(mobile?(a?' · Uitgevoerd':' · Gepland'):''));
 b.title=title+' · '+(a?'Uitgevoerd':'Gepland');
 return b;
}
function calendarBike(date){
 const saved=getSession(date);if(saved)return saved;if(date<nowKey())return null;
 const start=weekStartOf(parseDate(date)),available=app.availability.get(start)?.[date],label=fixedLabel(available?.workout);
 if(!label||!(available?.available_minutes>0)||store().manualRestDates(start).includes(date))return null;
 return {date,fixedTitle:label,durationMinutes:available.available_minutes,type:'endurance',group:isGroupRide(label),groupIntensity:localStorage.getItem('mtb-group-intensity:'+app.userId)||'mixed'};
}
function renderCalendar(rows,activities,currentMonth,failed=false){
 const host=$('l39-calendar-grid');host.replaceChildren();
 const days=rows.flatMap(r=>r.days),currentDays=days.filter(d=>parseDate(d).getMonth()===currentMonth);
 if(!days.includes(app.selectedCalendarDate))app.selectedCalendarDate=currentDays.includes(nowKey())?nowKey():currentDays[0];
 const byDate=new Map();for(const a of activities)if(a.date<=nowKey()){if(!byDate.has(a.date))byDate.set(a.date,[]);byDate.get(a.date).push(a);}
 const weekCross=new Map(rows.map(r=>[r.start,crossSessions(r.start)]));
 const entriesFor=date=>calendarDayEntries({date,bike:calendarBike(date),cross:weekCross.get(weekStartOf(parseDate(date)))||[],actual:byDate.get(date)||[],today:nowKey()});
 function select(date){
  const row=rows.find(r=>r.days.includes(date));if(!row)return;
  app.selectedCalendarDate=date;
  for(const section of host.querySelectorAll('.l39-cal-week'))section.classList.toggle('selected-week',section.dataset.week===row.start);
  for(const b of document.querySelectorAll('#l39-mobile-calendar button[data-date],#l39-calendar-grid button.l39-calendar-select')){const selected=b.dataset.date===date;b.setAttribute('aria-pressed',String(selected));b.classList.toggle('selected',selected);b.classList.toggle('in-selected-week',row.days.includes(b.dataset.date));}
  renderCalendarWeek(row,entriesFor,activities,weekCross.get(row.start)||[],date,failed);
 }
 for(const row of rows){
   const {week:phase,indicative}=effectivePlanWeek(app.plan,row.start,weekStartOf(today())),stat=weekSessionStats(row.start),cross=weekCross.get(row.start)||[];
   const section=htmlNode('div','l39-cal-week');section.dataset.week=row.start;
   const band=htmlNode('div',`l39-week-phase ${(phase?.phase||'').toLowerCase()}`);
   band.style.display=phase&&row.end>=nowKey()?'flex':'none';add(band,'span','',`${phase?.phase??''} · ${app.plan?.name??''}`);add(band,'span','',`Geplande weekload ${phase?.targetLoad??'—'}${indicative?' (indicatief)':''}`);
   const line=htmlNode('div','l39-cal-row'),summary=add(line,'div','l39-week-meta');const chooseWeek=add(summary,'button','l39-calendar-week-select','W'+row.number);chooseWeek.type='button';chooseWeek.setAttribute('aria-label','Selecteer week '+row.number);chooseWeek.onclick=()=>select(row.days.includes(nowKey())?nowKey():row.start);
   add(summary,'small','',`${prettyDate(row.start)} – ${prettyDate(row.end)}`);
   const weekExecuted=activities.filter(a=>a.date>=row.start&&a.date<=row.end&&a.date<=nowKey()),total=sumKnownLoads(weekExecuted.filter(isCyclingActivity).map(a=>({load:a.trainingLoad})));
   add(summary,'small','',failed?'Uitgevoerd: niet beschikbaar':`Uitgevoerd: ${num(total.total)} TSS${total.missing?'*':''}`);if(phase)add(summary,'em','',`Doel: ${phase.targetLoad}${indicative?' (indicatief)':''}`);
   if(stat.items.length)add(summary,'small','',`Workouts: ${num(stat.total)} TSS${stat.missing?' + '+stat.missing+' onbekend':''}`);
   if(stat.items.length||cross.length||weekExecuted.length)renderSportStats(summary,stat.items,cross,weekExecuted,{compact:true,failed});
   for(const date of row.days){
     const d=parseDate(date),cell=add(line,'div','l39-cal-day');if(date===nowKey())cell.classList.add('today');if(d.getMonth()!==currentMonth)cell.classList.add('outside');
     const head=add(cell,'button','l39-cal-day-header l39-calendar-select');head.type='button';head.dataset.date=date;head.setAttribute('aria-label','Selecteer '+prettyDate(date));head.onclick=()=>select(date);
     add(head,'strong','',String(d.getDate()));add(head,'span','',WEEKDAYS[row.days.indexOf(date)]);
     const entries=entriesFor(date),dots=add(head,'span','l39-calendar-compact-dots');
     for(const marker of calendarDots(entries))add(dots,'i','l39-mobile-dot sport-'+marker.sport+' '+marker.status);
     for(const entry of entries)calendarEntry(cell,entry,date,phase);
     if(date>=nowKey())trainingAdd(cell,date,true);
   }
   section.append(band,line);host.append(section);
 }
 renderMobileCalendar(rows,currentMonth,entriesFor,select);select(app.selectedCalendarDate);
}
function renderMobileCalendar(rows,currentMonth,entriesFor,select){
 const host=$('l39-mobile-calendar');host.replaceChildren();
 const grid=add(host,'div','l39-mobile-month');for(const label of WEEKDAYS)add(grid,'span','l39-mobile-weekday',label);
 for(const date of rows.flatMap(r=>r.days)){
   const d=parseDate(date),b=add(grid,'button','l39-mobile-day');b.type='button';b.dataset.date=date;if(d.getMonth()!==currentMonth)b.classList.add('outside');if(date===nowKey())b.classList.add('today');
   add(b,'span','l39-mobile-date',d.getDate());const dots=add(b,'span','l39-mobile-dots'),markers=calendarDots(entriesFor(date));
   for(const marker of markers)add(dots,'i','l39-mobile-dot sport-'+marker.sport+' '+marker.status);
   b.setAttribute('aria-label',date+markers.map(m=>', '+SPORT_LABELS[m.sport]+' '+(m.status==='done'?'uitgevoerd':'gepland')).join(''));b.addEventListener('click',()=>select(date));
 }
 const legend=add(host,'div','l39-mobile-legend');for(const sport of ['bike','run','strength','other']){const item=add(legend,'span','sport-'+sport);sportIcon(item,sport);item.append(document.createTextNode(' '+SPORT_LABELS[sport]));}
 const statusLegend=add(host,'div','l39-mobile-legend status');for(const [label,cls] of [['Uitgevoerde workouts','done'],['Geplande workouts','planned']]){const item=add(statusLegend,'span');add(item,'i','l39-mobile-dot sport-other '+cls);item.append(document.createTextNode(' '+(cls==='done'?'Uitgevoerd':'Gepland')));item.setAttribute('aria-label',label);}
}
function renderCalendarWeek(row,entriesFor,activities,cross,date,failed){
 const details=$('l39-calendar-week-list'),summary=$('l39-calendar-week-summary');details.replaceChildren();summary.replaceChildren();
 const {week,indicative}=effectivePlanWeek(app.plan,row.start,weekStartOf(today())),stat=weekSessionStats(row.start);
 const all=activities.filter(a=>a.date>=row.start&&a.date<=row.end&&a.date<=nowKey());
 const planned=stat.items;
 const progress=planOverviewProgress({dates:row.days,today:nowKey(),actual:failed?null:all.filter(isCyclingActivity),planned:planned.map(s=>({date:s.date,load:workoutInfo(s,week).load}))});
 const done=progress.done,remaining=progress.remaining;
 const label=`Week ${row.number} · ${prettyDate(row.start)} – ${prettyDate(row.end)}`;
 const heading=add(summary,'div','l39-mobile-week-heading');add(heading,'h3','',label);add(heading,'small','','Fiets-TSS');
 const stats=add(summary,'div','l39-mobile-week-stats');const showLoad=v=>num(v.total)+(v.missing?' + ?':'');
 for(const [id,title,value,cls] of [['l39-calendar-done','Uitgevoerd',failed?'—':showLoad(done),'done'],['l39-week-planned','Nog gepland',showLoad(remaining),'planned'],['l39-calendar-target','Weekdoel',week?num(week.targetLoad):'—','goal']]){
   const cell=add(stats,'div',cls);add(cell,'small','',title);const v=add(cell,'strong','',value);v.id=id;
 }
 const foot=add(summary,'p','l39-caption',`Verwachte fietsbelasting: ${progress.projected===null?'—':num(progress.projected)} TSS${indicative?' · Weekdoel indicatief':''}`);foot.id='l39-calendar-projected';
 const strengthDone=all.filter(a=>activitySport(a)==='strength').length,matched=matchCross(cross,all),strengthRemaining=cross.filter(s=>s.sport==='strength'&&s.date>=nowKey()&&!matched.has(s.id)).length;
 const strengthCell=add(stats,'div','calendar-strength-stat');add(strengthCell,'small','','Kracht');const strengthValue=add(strengthCell,'strong','',failed?'—':strengthDone+' / '+(strengthDone+strengthRemaining));strengthValue.setAttribute('aria-label','Krachttrainingen uitgevoerd / uitgevoerd plus nog gepland');
 if(failed)add(summary,'p','l39-caption','Uitgevoerde workouts niet beschikbaar.');
 const sportHost=add(details,'details','l39-calendar-sport-summary');add(sportHost,'summary','','Trainingstijd per sport (uitgevoerd / gepland)');
 const sportStats=add(sportHost,'div');sportStats.id='l39-cross-dashboard';renderSportStats(sportStats,stat.items,cross,all,{failed});
 const top=htmlNode('div','l39-calendar-list-head');const title=add(top,'div');add(title,'h2','',label);add(title,'p','l39-caption','Alle geplande en uitgevoerde trainingen');
 if(row.end>=nowKey())trainingAdd(top,date>=nowKey()?date:row.days.includes(nowKey())?nowKey():row.start);
 details.prepend(top);
 const list=add(details,'div','l39-calendar-week-entries');
 for(const d of row.days){
   const group=add(list,'div','l39-calendar-day-group');group.dataset.day=d;if(d===date)group.classList.add('selected');if(d===nowKey())group.classList.add('today');
   const label=add(group,'div','l39-calendar-list-date');add(label,'strong','',WEEKDAYS[row.days.indexOf(d)]+' '+prettyDate(d));if(d===nowKey())add(label,'small','', 'Vandaag');
   const items=add(group,'div','l39-calendar-list-items');const entries=entriesFor(d);
   for(const entry of entries)calendarEntry(items,entry,d,week,true);
   if(!entries.length)add(items,'p','l39-caption',d<nowKey()&&failed?'Activiteiten onbekend':'Geen training');
 }
 if(all.some(a=>activitySport(a)==='strength'))void calendarStrengthSets(row,list);
}
async function calendarStrengthSets(row,list){
 const generation=app.authGeneration;
 try{
  const workouts=await fetchStrengthActivities(row.start,row.end<nowKey()?row.end:nowKey());
  if(generation!==app.authGeneration||app.activeTab!=='calendar'||!list.isConnected)return;
  const data=summarizeStrength(workouts,{now:today(),startDate:row.start});
  const byId=new Map(data.sessions.map(s=>[String(s.id),s]));
  for(const entry of document.querySelectorAll('#l39-calendar-grid .l39-calendar-entry.done.sport-strength,#l39-calendar-week-list .l39-calendar-entry.done.sport-strength')){
   const session=byId.get(entry.dataset.activityId);if(session?.sets!=null){const meta=entry.querySelector('.l39-entry-meta');if(meta&&!meta.dataset.setCount){meta.textContent+=' · '+num(session.sets)+(session.sets===1?' set':' sets');meta.dataset.setCount='true';}}
  }
 }catch{/* calendar remains useful with the ordinary activity summary */}
}
// PLAN OVERVIEW ---------------------------------------------------
function fillPlanForm(plan){
  if(!plan){$('l39-plan-form').reset();$('l39-plan-start').value=weekStartOf(today());$('l39-discipline').value='xco';$('l39-limiter').value='auto';return;}
  $('l39-plan-name').value=plan.name||'Mijn trainingsplan';$('l39-plan-start').value=plan.start;
  $('l39-plan-race').value=plan.raceDate||'';$('l39-discipline').value=normalizeDiscipline(plan.discipline);$('l39-plan-weeks').value=plan.weeks.length;
  $('l39-plan-base').value=plan.baseLoad;$('l39-plan-growth').value=plan.progression;
  $('l39-plan-reduction').value=plan.recoveryReduction;$('l39-plan-recovery-every').value=plan.recoveryEvery;
  $('l39-plan-plateau').value=plan.plateau;$('l39-limiter').value=normalizeLimiter(plan.limiter);
}
function openPlanDialog(mode){
 if(!app.userId||app.proposing)return;
 const existing=app.plan;
 app.planEditor={mode,profile:existing?.skillProfile??null};
 fillPlanForm(mode==='edit'?existing:null);
 $('l39-plan-dialog-title').textContent=mode==='edit'?'Bewerk trainingsplan':'Generate new training plan';
 $('l39-plan-dialog').querySelector('button[type=submit]').textContent=mode==='edit'?'Wijzigingen toepassen':'Genereer concept';
 $('l39-analyze-limiters').disabled=false;
 for(const b of $('l39-plan-dialog').querySelectorAll('.l39-info')){b.setAttribute('aria-expanded','false');$(b.getAttribute('aria-controls')).hidden=true;}
 status('l39-plan-modal-status','');renderSkillPanel();$('l39-plan-dialog').showModal();$('l39-plan-dialog').scrollTop=0;
}
function renderSkillPanel(){
  const host=$('l39-skill-priorities');host.replaceChildren();
  const source=app.planEditor?app.planEditor.profile:app.plan?.skillProfile;
  const profile=source?.version===1?source:null;
  const legend=add(host,'div','l39-skill-legend');add(legend,'span','goal','Doelprofiel');if(profile)add(legend,'span','current','Huidig profiel');
  for(const p of disciplineTargets($('l39-discipline').value)){
    const row=add(host,'div','l39-skill-pair');add(row,'strong','',p.label);
    const bar=(value,kind,label)=>{const line=add(row,'div','l39-skill-bar-row '+kind);const track=add(line,'div','l39-skill-segments');track.setAttribute('role','meter');track.setAttribute('aria-label',label);track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','5');track.setAttribute('aria-valuenow',String(value??0));if(value==null){track.removeAttribute('aria-valuenow');track.setAttribute('aria-valuetext','Onvoldoende data');}for(let i=1;i<=5;i++)add(track,'span',value!=null&&i<=value?'filled':'');add(line,'span','',value==null?'—':value+'/5');};
    bar(p.target,'goal',p.label+' doel');
    if(profile){const m=profile.metrics?.[p.skill];bar(skillLevel(m?.score),'current',p.label+' huidig');add(row,'small','l39-caption',describeMetric(m));}
  }
  $('l39-limiter-status').textContent=profile?'Analyse '+profile.asOf+' · '+profile.activityCount+' fietsactiviteiten · actuele 90 dagen t.o.v. persoonlijke 365 dagen. Groen: disciplineprioriteit. Blauw: persoonlijk prestatieniveau (1–5); geen bewezen fysiologisch tekort.':'Analyseer het huidige profiel; zonder gegevens tonen we geen actuele score.';
}
function updateSkillFocus(){renderSkillPanel();}
async function analyzeLimiterHistory(){
  if(!app.userId||!app.planEditor)return;
  const editor=app.planEditor,generation=app.authGeneration,button=$('l39-analyze-limiters');button.disabled=true;
  $('l39-limiter-status').textContent='Prestatiegegevens ophalen…';
  try{
    const end=nowKey(),start=dateKey(addDays(today(),-364));
    const records=await fetchSkillHistory(start,end);
    if(generation!==app.authGeneration||editor!==app.planEditor)return;
    editor.profile=buildSkillProfile(records,end);
    renderSkillPanel();status('l39-plan-modal-status','Vaardigheidsprofiel bijgewerkt. Pas de wijzigingen toe om het profiel mee te nemen.','good');
  }catch(e){if(generation===app.authGeneration&&editor===app.planEditor)$('l39-limiter-status').textContent='Analyse niet beschikbaar: '+e.message;}
  finally{if(generation===app.authGeneration&&editor===app.planEditor)button.disabled=false;}
}
function renderTimeline(){
  const host=$('l39-timeline');host.replaceChildren();renderSkillPanel();renderFeedbackPanel();
  const create=$('l39-new-plan');
  create.className=app.plan?'l39-secondary':'l39-primary';
  create.textContent=app.plan?'Nieuw plan':'+ Trainingsplan maken';
  $('l39-propose').hidden=!app.plan;
  $('l39-edit-plan').hidden=!app.plan;$('l39-plan-draft-actions').hidden=!app.planDirty;
  $('l39-active-plan-name').textContent=app.plan?.name||'Geen trainingsplan';
  const current=app.plan?.weeks?.find(w=>w.start===weekStartOf(today()));
  $('l39-active-plan-meta').textContent=app.plan?({xco:'MTB XCO',road:'Wegwielrennen',gravel:'Gravel'}[normalizeDiscipline(app.plan.discipline)]+' · '+app.plan.weeks.length+' weken'+(current?' · Week '+current.week+' van '+app.plan.weeks.length:'')+(app.planDirty?' · Concept':'')):'';
  if(!app.plan){add(host,'p','l39-caption','Kies een startweek en een weekdoel om te beginnen.');$('l39-timeline-summary').textContent='Nog geen plan';return;}
  const weeks=app.plan.weeks;const max=Math.max(1,...weeks.map(w=>w.targetLoad));
  $('l39-timeline-summary').textContent=`${weeks.length} weken · ${prettyDate(weeks[0].start)} – ${prettyDate(weeks.at(-1).end)}`;
  for(const w of weeks){
    const button=add(host,'button','l39-timeline-week');button.type='button';button.dataset.action='focus-week';button.dataset.week=w.start;
    if((app.focusedWeek||current?.start)===w.start)button.classList.add('selected');
    add(button,'strong','',num(w.targetLoad));
    const wrap=add(button,'div','l39-timeline-barwrap');const bar=add(wrap,'div',`l39-timeline-bar ${w.phase.toLowerCase()}`);
    bar.style.setProperty('--bar-height',`${Math.max(7,w.targetLoad/max*100)}%`);
    add(button,'small','training-week',w.week);
    add(button,'small','calendar-week',`W${weekNumber(w.start)}`);
    if(w===current)button.setAttribute('aria-current','date');
    button.setAttribute('aria-pressed',String((app.focusedWeek||current?.start)===w.start));
    add(button,'small','',w.phase==='Recovery'?'Herstel':'N'+progressionLevel(app.plan,w));button.title=`Trainingsweek ${w.week} • ${w.phase} • kalenderweek ${weekNumber(w.start)} (${weekDates(w.start)[3].slice(0,4)}) • ${w.targetLoad} load • ${w.phase==='Recovery'?'herstel':'niveau '+progressionLevel(app.plan,w)}`;
    button.setAttribute('aria-label',button.title);
  }
  const selected=host.querySelector('.selected');
  if(selected&&host.scrollWidth>host.clientWidth){
    const offset=selected.getBoundingClientRect().left-host.getBoundingClientRect().left;
    if(offset<0||offset+selected.offsetWidth>host.clientWidth)
      host.scrollLeft+=offset-(host.clientWidth-selected.offsetWidth)/2;
  }
}
async function loadPlan(){if(!app.userId)return;renderTimeline();if(app.startupIssue)status('l39-plan-status',app.startupIssue,'error');await renderTwoWeeks()}
function renderFeedbackPanel(){
  const host=$('l39-feedback-list');host.replaceChildren();
  const {week}=effectivePlanWeek(app.plan,weekWindowStart(),weekStartOf(today()));
  const planned=progressionLevel(app.plan,week);
  $('l39-feedback-status').textContent=app.feedbackStatus||'Analyseer de laatste 28 dagen. Alleen eerdere bewaarde interval-/techniektrainingen worden vergeleken.';
  if(!app.feedbackRows.length)return;
  const summary=add(host,'div','feedback-summary');
  for(const type of FEEDBACK_TYPES){
    const latest=app.feedbackRows.find(r=>r.type===type&&r.completed&&r.level);const advice=recommendLevel(type,planned,app.feedbackRows,nowKey(),latest?.templateId??null);
    const row=add(summary,'div','feedback-advice');add(row,'strong','',templateTitle(latest)||typeLabel(type));add(row,'span','','N'+advice.level+' · '+({start:'start',hold:'handhaven',increase:'verhogen',reduce:'verlagen'})[advice.decision]);add(row,'small','',advice.reason);
  }
  const list=add(host,'div','feedback-history');
  for(const entry of app.feedbackRows){
    const row=add(list,'div','feedback-history-row'),left=add(row,'div');
    add(left,'strong','',prettyDate(entry.date)+' · '+(templateTitle(entry)||typeLabel(entry.type))+(entry.level?' · N'+entry.level:' · standaard'));
    add(left,'small','',entry.required?entry.matched+'/'+entry.required+' intervallen · '+entry.reason:entry.reason);
    const label=add(row,'label','','Eigen beoordeling');const select=add(label,'select');select.setAttribute('aria-label','Beoordeling '+entry.date);
    for(const [value,name] of [['','Niet beoordeeld'],['easy','Te gemakkelijk'],['good','Goed uitvoerbaar'],['hard','Te zwaar / onvoldoende hersteld'],['neutral','Niet goed te beoordelen']]){const o=add(select,'option','',name);o.value=value;}
    select.value=entry.rating||'';
    select.disabled=entry.completed!==true;select.addEventListener('change',()=>saveFeedback(entry.date,select.value,entry.activityId));
  }
}
async function refreshWorkoutFeedback({activities=null}={}){
  const generation=app.authGeneration;
  if(!app.userId)throw Error('Niet ingelogd.');
  const end=nowKey(),start=dateKey(addDays(today(),-28));
  const weeks=[];for(let d=monday(parseDate(start));dateKey(d)<=end;d=addDays(d,7))weeks.push(sessions(dateKey(d)));
  const recent=selectRecentSessions(weeks,start,end);
  const records=activities??await getActivitiesRange(start,end,{force:true});
  if(generation!==app.authGeneration)throw Error('Account gewijzigd.');
  const cycling=records.filter(a=>isCyclingActivity(a)&&a.date>=start&&a.date<=end);
  const rows=[];
  for(const s of recent){
    const rides=activityMatches(s,cycling);if(s.date===end&&!rides.length)continue;
    let detail=null;
    if(rides.length===1&&['threshold','vo2max','anaerobic','power'].includes(s.type))try{detail=await fetchActivityDetailForPlanning(rides[0].id);}catch{}
    if(generation!==app.authGeneration)throw Error('Account gewijzigd.');
    const w=weekFor(app.plan,weekStartOf(parseDate(s.date)));
    rows.push(evaluateExecution(s,workoutInfo(s,w).workout,rides,detail));
  }
  app.feedbackRows=rows;
  app.feedbackStatus=rows.length?rows.length+' eerdere trainingen vergeleken. Advies blijft afhankelijk van eigen herstelbeoordeling.':'Geen bewaarde vergelijkbare trainingen uit de afgelopen 28 dagen.';
  renderFeedbackPanel();
  return rows;
}
async function analyzeWorkoutFeedback(){
  if(app.feedbackBusy||!app.userId)return;
  const gen=app.authGeneration;app.feedbackBusy=true;const button=$('l39-analyze-feedback');button.disabled=true;status('l39-feedback-status','Trainingshistorie ophalen…');
  try{await refreshWorkoutFeedback();}catch(e){if(gen===app.authGeneration){app.feedbackRows=[];app.feedbackStatus='Analyse niet beschikbaar: '+e.message;renderFeedbackPanel();}}
  finally{if(gen===app.authGeneration){app.feedbackBusy=false;button.disabled=false;}}
}
function saveFeedback(date,value,activityId=null){
  if(!app.userId||app.proposing||date>nowKey()||date===nowKey()&&!activityId||!['',...RATINGS].includes(value))return false;
  const start=weekStartOf(parseDate(date)),items=sessions(start),session=items.find(s=>s.date===date);
  if(!session)return false;
  if(value){session.feedback=value;if(activityId)session.feedbackActivityId=String(activityId);}else{delete session.feedback;delete session.feedbackActivityId;}
  storeSessions(start,items);
  const entry=app.feedbackRows.find(r=>r.date===date);if(entry)entry.rating=value||null;
  renderFeedbackPanel();syncPlanner({automatic:true});return true;
}
function weekWindowStart(){return app.focusedWeek||weekStartOf(today());}
// Read only. Seed from yesterday, not today's possibly partially completed
// or planned Intervals state. Use all actual activity load today, once.
async function fitnessContext(){
 const now=nowKey(),yesterday=dateKey(addDays(today(),-1));
 const [rows,records]=await Promise.all([fetchIntervalsWellness(dateKey(addDays(today(),-7)),yesterday),getActivitiesRange(now,now,{force:true})]);
 const anchor=selectFitnessAnchor(rows,now),actual=actualLoads(records.filter(isCyclingActivity),now);
 return anchor&&actual?{anchor,actual,recent:rows,records}:null;
}
function forecastPlanned(context,before,prepared=[]){
 if(!context)return null;
 const now=nowKey(),first=weekStartOf(today()),start=parseDate(first),end=parseDate(before);
 if((end-start)/86400000>56)return null;
 const rows=[];
 for(let d=start;d<end;d=addDays(d,7)){
  const key=dateKey(d),week=effectivePlanWeek(app.plan,key,first).week;
  const source=prepared.find(p=>p.start===key)?.merged??sessions(key);
  for(const s of source)if(s.date>=now&&s.date<before)rows.push({date:s.date,load:workoutInfo(s,week).load});
  rows.push(...crossForecastRows(crossSessions(key),weekDates(key).includes(now)?context.records??[]:[],now).filter(s=>s.date<before));
 }
 return rows;
}
async function showFitnessForecast(start,end,generation,view){
 const host=$('l39-fitness-forecast');renderFitnessForecast(host,null,{message:'Fitnessgegevens ophalen…'});
 try{
  const context=await fitnessContext();
  if(generation!==app.authGeneration||view!==app.renderNumber)return;
  if(!context){renderFitnessForecast(host,null);return;}
  const before=dateKey(addDays(parseDate(end),7)),planned=forecastPlanned(context,before);
  const points=planned?forecastFitness({...context,planned,end:weekDates(end)[6]}):null;
  renderFitnessForecast(host,points);
 }catch{if(generation===app.authGeneration&&view===app.renderNumber)renderFitnessForecast(host,null);}
}
let renderedWeeks=null,weekRequest=0;
async function renderTwoWeeks({background=false}={}){
  if(!app.userId)return;
  const generation=app.authGeneration,request=++weekRequest;
  let view=background?app.renderNumber:++app.renderNumber;
  const start=weekWindowStart();
  $('l39-weeks-title').textContent=app.focusedWeek?`Week ${weekNumber(start)} en ${weekNumber(dateKey(addDays(parseDate(start),7)))}`:'Beschikbaarheid · deze & volgende week';
  const host=$('l39-two-weeks');
  if(!host.childElementCount)add(host,'p','l39-caption','Beschikbaarheid laden...');
  try{
    const next=dateKey(addDays(parseDate(start),7));
    const end=weekDates(next)[6],through=end<nowKey()?end:nowKey();
    const [one,two,actual]=await Promise.all([availabilityForWeek(start,{force:true}),availabilityForWeek(next,{force:true}),start<=through?getActivitiesRange(start,through,{force:true}).catch(()=>null):Promise.resolve([])]);
    if(request!==weekRequest||generation!==app.authGeneration||view!==app.renderNumber)return;
    const signature=JSON.stringify([generation,nowKey(),start,one,two,actual,weekSnapshot(start),weekSnapshot(next),app.plan]);
    if(background&&(signature===renderedWeeks||app.activeTab!=='plan'||app.savingWorkout||app.proposing||document.querySelector('dialog[open]')))return;
    if(background)view=++app.renderNumber;
    const cards=document.createDocumentFragment();
    renderWeekCard(cards,start,one,actual);renderWeekCard(cards,next,two,actual);
    // Keep both weeks on screen until the full replacement is ready.
    for(const card of cards.children){
      const previous=host.querySelector('[data-week-start="'+card.dataset.weekStart+'"]');
      if(!previous)continue;
      card.querySelector('.l39-week-days').dataset.offset=previous.querySelector('.l39-week-days').scrollLeft;
      for(const selector of ['.cross-breakdown','.replan-details']){
        const detail=card.querySelector(selector);
        if(detail&&previous.querySelector(selector+'[open]'))detail.open=true;
      }
    }
    host.replaceChildren(cards);
    for(const strip of host.querySelectorAll('.l39-week-days[data-offset]'))strip.scrollLeft=Number(strip.dataset.offset);
    renderedWeeks=signature;
    void labelPlanActuals(host,actual??[],generation,view);
    void showFitnessForecast(start,next,generation,view);
    const local=Object.keys(localAvailability()).length;
    $('l39-availability-hint').textContent=local?`${local} dagaanpassingen staan alleen lokaal in deze browser en zijn niet bevestigd in Supabase.`:
      'Beschikbare uren komen uit de bestaande planner. Je trainingsvoorstellen worden lokaal als concept bewaard.';
  }catch(e){if(request===weekRequest&&generation===app.authGeneration&&view===app.renderNumber){
    if(background){$('l39-availability-hint').textContent='Verversen mislukt. De laatste weekgegevens blijven zichtbaar.';renderedWeeks=null;return;}
    renderedWeeks=null;host.replaceChildren();add(host,'p','l39-status',`Beschikbaarheid kon niet worden geladen: ${e.message}`);}}
}
async function labelPlanActuals(host,records,generation,view){
  const jobs=[...host.querySelectorAll('[data-plan-actual-label]')];
  for(let i=0;i<jobs.length;i+=4){
    if(generation!==app.authGeneration||view!==app.renderNumber)return;
    await Promise.all(jobs.slice(i,i+4).map(async node=>{
      const a=records.find(x=>x.id===node.dataset.planActualLabel);if(!a)return;
      let result=classifyCompletedWorkout(null);
      try{const detail=await fetchActivityDetailForPlanning(a.id);if(String(detail.start_date_local||'').startsWith(a.date))result=classifyCompletedWorkout(buildPrivacySafeReport([detail]).activities[0]);}catch{}
      if(generation!==app.authGeneration||view!==app.renderNumber||!node.isConnected)return;
      node.textContent=result.label;node.dataset.observedType=result.type;
      if(result.providerClass){node.title='Intervals.icu: '+result.providerClass;add(node.parentElement,'span','l39-provider-class','ICU: '+result.providerClass);}
    }));
  }
}
// One reversible availability edit in the current signed-in session.
let lastReplan=null;
function weekSnapshot(start){
  return JSON.stringify([sessions(start),store().manualRestDates(start),crossSessions(start)]);
}
function activitySignature(rows){
  return JSON.stringify(rows.map(a=>[a.id,a.date,a.trainingLoad,a.durationMinutes]).sort());
}
// Match the whole TSS shown on each ride. Keep engine inputs at full precision.
const cardTss=value=>Number.isFinite(value)?Math.round(value):null;
function cardLoadTotal(items,week){
  return sumKnownLoads(items.map(s=>({load:cardTss(workoutInfo(s,week).load)})));
}
function renderReplan(container,start,days){
  const r=lastReplan;
  if(!r||r.start!==start||r.plan!==app.plan||r.day!==nowKey()||r.after!==weekSnapshot(start))return;
  const panel=add(container,'div','week-changes');
  container.insertBefore(panel,days);
  const oldByDay=new Map(r.existing.map(s=>[s.date,s])),newByDay=new Map(r.merged.map(s=>[s.date,s]));
  const describe=s=>s?[sessionTitle(s),s.durationMinutes+' min',s.level?'N'+s.level:''].filter(Boolean).join(' · '):'Rust';
  const changes=[];
  for(const [i,date] of weekDates(start).entries()){
    if(date<r.day||r.occupiedDates.includes(date))continue;
    const before=describe(oldByDay.get(date)),after=describe(newByDay.get(date));
    if(before!==after)changes.push([WEEKDAYS[i]+' '+prettyDate(date),before,after]);
  }
  const header=add(panel,'div','change-heading');
  const details=add(header,'details','replan-details');
  add(details,'summary','',changes.length?changes.length+(changes.length===1?' dag gewijzigd':' dagen gewijzigd'):'Trainingen ongewijzigd');
  for(const [day,before,after] of changes){
    const row=add(details,'div','change-row');
    add(row,'b','',day);add(row,'span','',before+' → '+after);
  }
  const week=effectivePlanWeek(r.plan,start,weekStartOf(today())).week;
  const total=items=>cardLoadTotal(items.filter(s=>s.date>=r.day&&!r.occupiedDates.includes(s.date)),week);
  const old=total(r.existing),next=total(r.merged);
  if(!old.missing&&!next.missing)add(details,'div','','Nog gepland: '+old.total+' → '+next.total+' TSS');
  const undo=add(header,'button','l39-secondary','Ongedaan maken');
  undo.type='button';undo.title='Herstel beschikbaarheid en trainingen van deze week';
  undo.addEventListener('click',()=>undoReplan(r,undo));
  if(r.constraint)add(panel,'small','',r.constraint);
}
async function undoReplan(r,button){
  if(app.savingWorkout||app.proposing||!app.userId)return;
  if(app.cloudBusy){status('l39-replan-status','Synchronisatie bezig. Probeer het zo opnieuw.');return;}
  const generation=app.authGeneration;
  const valid=()=>generation===app.authGeneration&&lastReplan===r&&r.plan===app.plan&&r.day===nowKey()&&r.after===weekSnapshot(r.start);
  if(!valid()){status('l39-replan-status','De week is intussen gewijzigd. Vernieuw het overzicht.','error');return;}
  if(!window.confirm('Herstel de vorige beschikbaarheid én het trainingsvoorstel voor week '+weekNumber(r.start)+'?'))return;
  button.disabled=true;app.savingWorkout=true;
  const changed='De week is intussen gewijzigd. Vernieuw het overzicht.';
  let restored=false;
  try{
    if(r.start===weekStartOf(today())){
      const actual=await getActivitiesRange(r.start,r.day,{force:true});
      if(!valid()||activitySignature(actual.filter(isCyclingActivity))!==r.completedSignature)throw Error(changed);
    }
    const {state}=await initializeAvailability(app.userId,parseDate(r.start));
    if(!valid()||state.getPendingCount()||(r.revision!=null&&state.revision!==r.revision))throw Error(changed);
    for(const row of r.payload){
      const saved=state.getSaved(row.date);
      if(saved.available_minutes!==row.available_minutes||(saved.fixed_workout||'')!==(row.fixed_workout||''))throw Error(changed);
    }
    await saveCalendarChecked(r.restore,state.revision);
    restored=true;
    if(generation!==app.authGeneration)return;
    app.availability.delete(r.start);
    if(!valid())throw Error(changed);
    const overrides=localAvailability();
    for(const {date} of r.payload)if(r.original[date].localOnly)overrides[date]=r.original[date].available_minutes;
    setLocalAvailability(overrides);
    storeSessions(r.start,r.existing);
    lastReplan=null;
    status('l39-replan-status','Beschikbaarheid en trainingen voor week '+weekNumber(r.start)+' hersteld.','good');
    syncPlanner({automatic:true});
    await renderTwoWeeks();
  }catch(e){
    if(generation===app.authGeneration){
      status('l39-replan-status',(restored?'Beschikbaarheid hersteld. Controleer het voorstel. ':'Niet hersteld. ')+e.message,'error');
      if(restored){lastReplan=null;await renderTwoWeeks();}
    }
  }finally{
    if(generation===app.authGeneration){button.disabled=false;app.savingWorkout=false;}
  }
}

function renderWeekCard(host,start,availability,actual){
  const keys=weekDates(start),{week:planWeek,indicative}=effectivePlanWeek(app.plan,start,weekStartOf(today())),info=weekSessionStats(start),container=add(host,'section','l39-week-card');
  container.dataset.weekStart=start;
  const finished=(actual??[]).filter(a=>keys.includes(a.date)&&a.date<=nowKey()),bikeActual=finished.filter(isCyclingActivity);
  const completedDates=new Set(bikeActual.map(a=>a.date));
  const pending=info.items.filter(s=>s.date>=nowKey()&&!completedDates.has(s.date));
  const crossWeek=crossSessions(start);
  const head=add(container,'div','l39-week-card-head');
  const title=add(head,'div');
  add(title,'h3','',`Week ${weekNumber(start)} · ${prettyDate(keys[0])} – ${prettyDate(keys[6])}`);
  add(title,'small','',`${planWeek&&!indicative?'Trainingsweek '+planWeek.week+' · ':''}${planWeek?.phase??'Geen fase'}${indicative?' · Indicatief':''}`);
  const edit=add(head,'button','l39-secondary','Tijd wijzigen');
  edit.type='button';edit.dataset.action='availability';edit.dataset.week=start;
  edit.setAttribute('aria-label','Beschikbaarheid wijzigen voor week '+weekNumber(start));
  const days=add(container,'div','l39-week-days');
  for(const [i,key] of keys.entries()){
    const day=add(days,'div','l39-week-day');if(key===nowKey())day.classList.add('today');if(key<nowKey())day.classList.add('past');
    day.tabIndex=0;day.setAttribute('aria-label',`${WEEKDAYS[i]} ${prettyDate(key)}: bewerk beschikbaarheid van deze week`);day.title='Bewerk beschikbaarheid van deze week';
    day.addEventListener('click',e=>{if(!e.target.closest('button'))openAvailability(start)});
    day.addEventListener('keydown',e=>{if(e.target===day&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openAvailability(start)}});
    add(day,'strong','',WEEKDAYS[i].slice(0,2));add(day,'span','date',prettyDate(key));
    const mins=availability[key]?.available_minutes;
    add(day,'span','minutes',mins===null?'—':fmtMinutes(mins));
    add(day,'span','capacity','beschikbaar');
    const session=info.items.find(s=>s.date===key),manualRest=store().manualRestDates(start).includes(key),rides=bikeActual.filter(a=>a.date===key);
    if(rides.length){
      for(const a of rides){const b=add(day,'button','l39-session-button l39-plan-actual');b.type='button';b.dataset.action='plan-completed';b.dataset.date=key;b.dataset.activityId=a.id;
        sportMark(b,'bike');sportIcon(b,'bike');const label=add(b,'span','l39-plan-actual-label','Type analyseren…');label.dataset.planActualLabel=a.id;
        add(b,'span','l39-session-load',fmtMinutes(a.durationMinutes)+' · '+(a.trainingLoad==null?'TSS onbekend':num(a.trainingLoad)+' TSS'));add(b,'span','l39-plan-state','✓ Uitgevoerd');}
      if(session)add(day,'small','l39-original-plan','Plan: '+sessionTitle(session)+' · '+fmtMinutes(session.durationMinutes)+' · '+(info.loads.get(key)==null?'TSS onbekend':num(info.loads.get(key))+' TSS'));
    }else{
    const button=add(day,'button',`l39-session-button${session?'':' rest'}`,
      session?(sessionTitle(session)):
        (manualRest?'Rust':key<nowKey()?'—':mins>0&&availability[key]?.workout?fixedLabel(availability[key].workout):'+ Training'));
    button.type='button';button.dataset.action='workout';button.dataset.date=key;
    if(session){
      const load=info.loads.get(key);sportMark(button,'bike');sportIcon(button,'bike');
      add(button,'span','l39-session-load',`${fmtMinutes(session.durationMinutes)} · ${load==null?'TSS onbekend':num(load)+' TSS'}`);
      if(session.planningReason&&!session.manual){button.title=session.planningReason;button.setAttribute('aria-description',session.planningReason);}
    }
    if(key<nowKey()){button.disabled=true;if(session){button.classList.add('l39-plan-missed');add(button,'span','l39-plan-state',actual===null?'Uitvoering onbekend':'Niet geregistreerd');}}
    else if(session){button.classList.add('l39-plan-future');add(button,'span','l39-plan-state',actual===null&&key===nowKey()?'Uitvoering onbekend':'Gepland');}
    }
    const cross=crossWeek.filter(s=>s.date===key),other=finished.filter(a=>a.date===key&&!isCyclingActivity(a)),matched=matchCross(cross,other);
    for(const a of other){const b=add(day,'button','l39-cross-chip l39-plan-actual');b.type='button';b.dataset.action='completed';b.dataset.date=key;b.dataset.activityId=a.id;titleWithIcon(b,activitySport(a),a.name,true);add(b,'span','',fmtMinutes(a.durationMinutes)+' · '+(a.trainingLoad==null?'load onbekend':num(a.trainingLoad)+' load'));}
    for(const s of cross)if(!matched.has(s.id))crossButton(day,s);if(key>=nowKey())crossAdd(day,key);
  }
  const foot=add(container,'div','l39-week-footer');
  container.insertBefore(foot,days);
  add(title,'small','',` · Beschikbaar: ${fmtMinutes(keys.reduce((s,k)=>s+(availability[k]?.available_minutes??0),0))}`);
  const totals=add(foot,'div','l39-week-load-summary');
  const {done,remaining,actualKnown,projected}=planOverviewProgress({
    dates:keys,today:nowKey(),
    actual:actual===null?null:bikeActual.map(a=>({...a,trainingLoad:cardTss(a.trainingLoad)})),
    planned:pending.map(s=>({date:s.date,load:cardTss(info.loads.get(s.date))}))
  });
  const duration=rows=>rows.every(s=>Number.isFinite(s.durationMinutes))?rows.reduce((n,s)=>n+s.durationMinutes,0):null;
  const fmtLoad=s=>num(s.total)+(s.missing?' + ?':'')+' TSS';
  const metric=(cls,label,load,minutes,emphasis=false)=>{
    const cell=add(totals,'div','bike-metric');
    add(cell,emphasis?'strong':'small',cls,label+': '+load);
    add(cell,'span',cls+'-time',minutes===null?'Fietstijd onbekend':fmtMinutes(minutes)+' fietsen');
  };
  metric('l39-plan-done-total','Uitgevoerd',actualKnown?fmtLoad(done):'onbekend',actualKnown?duration(bikeActual):null);
  metric('l39-plan-remaining-total','Nog gepland',fmtLoad(remaining),duration(pending));
  const known=projected!==null;
  metric('l39-plan-expected-total','Verwacht totaal',known?num(projected)+' TSS':'onbekend',actualKnown?duration([...bikeActual,...pending]):null,true);
  add(totals,'small','week-target',planWeek?'Doel: '+num(planWeek.targetLoad)+' TSS':'Geen weekdoel');
  if(known&&planWeek?.targetLoad){const delta=planWeek.targetLoad-projected;add(totals,'small','week-delta',delta>0?'Nog '+num(delta)+' TSS tot doel':delta<0?num(-delta)+' TSS boven doel':'Weekdoel bereikt inclusief plan');const track=add(totals,'div','l39-plan-progress');const completed=add(track,'span','done'),planned=add(track,'span','planned');completed.style.width=Math.max(0,Math.min(100,100*done.total/planWeek.targetLoad))+'%';planned.style.width=Math.max(0,Math.min(100-parseFloat(completed.style.width),100*remaining.total/planWeek.targetLoad))+'%';track.setAttribute('role','img');track.setAttribute('aria-label',Math.round(100*done.total/planWeek.targetLoad)+'% uitgevoerd; '+Math.round(100*projected/planWeek.targetLoad)+'% inclusief plan');}
  if(actual===null&&start<=nowKey())add(totals,'small','l39-capacity-warning','Intervals.icu niet beschikbaar; uitvoering niet bevestigd.');
  renderReplan(container,start,days);
  if(crossWeek.length){
    const details=add(foot,'details','cross-breakdown');
    add(details,'summary','',`Aanvullende trainingen (${crossWeek.length}) · buiten fietstijd en fiets-TSS`);
    for(const item of [...crossWeek].sort((a,b)=>a.date.localeCompare(b.date))){
      add(details,'div','',`${prettyDate(item.date)} · ${CROSS_TYPES[item.sport]} · ${fmtMinutes(item.durationMinutes)} · ${num(item.load)} load`);
    }
  }
}
async function proposeWeek(changedWeek=null,undo=null){
  const automatic=changedWeek!==null;
  if(!app.userId || app.proposing || (!automatic && (app.feedbackBusy || app.savingWorkout)))return;
  const report=(msg,kind='')=>status(automatic?'l39-replan-status':'l39-plan-status',msg,kind);
  if(automatic){
    if($('l39-plan-status').dataset?.proposal)status('l39-plan-status','');
    const saved='Beschikbaarheid opgeslagen. ';
    if(app.planDirty){report(saved+'Bewaar eerst je concept en maak daarna een trainingsvoorstel.');return;}
    if(!effectivePlanWeek(app.plan,changedWeek,weekStartOf(today())).week){
      report(saved+'Geen weekdoel voor deze week. Het voorstel is ongewijzigd.');return;
    }
    report(saved+'Week '+weekNumber(changedWeek)+' wordt herberekend…');
  }else status('l39-replan-status','');
  const generation=app.authGeneration;
  if(!app.plan){
    status('l39-plan-status','Genereer eerst een mesocycle.','error');
    return;
  }
  app.proposing=true;
  const button=$('l39-propose');button.disabled=true;
  try{
    if(app.planDirty){if(!window.confirm('Huidige mesocycle opslaan voordat je workouts genereert?'))return;savePlan();}
    const start=weekWindowStart();
    const second=dateKey(addDays(parseDate(start),7));
    const starts=automatic?[changedWeek]:[start,second];
    const prepared=[];
    const warnings=[];
    const now=nowKey();
    const currentWeek=weekStartOf(today());
    const activePlan=app.plan;
    const snapshot=()=>JSON.stringify([sessions(changedWeek),store().manualRestDates(changedWeek),crossSessions(changedWeek)]);
    const before=automatic?snapshot():null;
    let feedback=[];
    try{feedback=await refreshWorkoutFeedback();}catch(e){app.feedbackRows=[];app.feedbackStatus='Historie niet beschikbaar: '+e.message;renderFeedbackPanel();warnings.push('Geen actuele workoutfeedback; nieuwe niveaus blijven op N1.');}
    if(generation!==app.authGeneration||activePlan!==app.plan)return;
    let fitness=null;
    try{fitness=await fitnessContext();}catch{}
    if(generation!==app.authGeneration||activePlan!==app.plan)return;
    if(!fitness)warnings.push('Geen betrouwbare actuele Fitness/Fatigue-gegevens; mesocycle en bestaande herstelregels blijven leidend.');

    // Bereken beide weken voordat we iets in de lokale opslag schrijven.
    // Voor de huidige week tellen uitgevoerde activiteiten eerst mee.
    for(const weekStart of starts){
      const {week,indicative}=effectivePlanWeek(app.plan,weekStart,currentWeek);
      if(!week){
        warnings.push(`Week ${weekNumber(weekStart)} heeft geen mesocycle-doel en is overgeslagen.`);
        continue;
      }
      if(weekDates(weekStart)[6] < now){
        warnings.push(`Week ${weekNumber(weekStart)} is afgesloten en wordt niet gewijzigd.`);
        continue;
      }
      if(indicative)warnings.push(`Week ${weekNumber(weekStart)}: indicatief doel uit de eerste mesocycleweek.`);
      const availability=await availabilityForWeek(weekStart,{force:true});
      if(generation!==app.authGeneration||activePlan!==app.plan)return;
      if(automatic&&Object.values(availability).some(d=>d.available_minutes===null))throw Error('Onvolledige beschikbaarheid.');
      const usable=proposalAvailability(availability,weekStart,now);
      if(app.plan.raceDate){for(const day of Object.keys(usable))if(day>=app.plan.raceDate)usable[day].available_minutes=0;}
      let remainingTarget=week.targetLoad;
      let completedLoad=0;
      let occupiedDates=[];
      let stimulus=null;
      let groupOnly=false,completedSignature='';

      if(weekStart===currentWeek){
        // Een reeds voltooide training telt mee voor het weekdoel.
        // Ophalen met force om een eerder geladen browsercache niet
        // onbedoeld als nieuwe stand van de week te beschouwen.
        const records=await getActivitiesRange(weekStart,now,{force:true});
        if(fitness){fitness.actual=actualLoads(records.filter(isCyclingActivity),now);fitness.records=records;if(!fitness.actual)fitness=null;}
        const cycling=records.filter(isCyclingActivity);
        completedSignature=activitySignature(cycling);
        const progress=remainingWeekLoad(week.targetLoad,cycling,weekStart,now);
        completedLoad=progress.completedLoad;
        occupiedDates=progress.occupiedDates;
        stimulus=await adaptivePolicyForWeek(cycling,weekStart,now);
        for(const remark of stimulus.remarks){
          warnings.push(`Week ${weekNumber(weekStart)}: ${remark}`);
        }
        if(progress.missingLoadCount){
          warnings.push(`Week ${weekNumber(weekStart)}: ${progress.missingLoadCount} uitgevoerde activiteit(en) zonder trainingsload. Restdoel onbekend; alleen vaste groepsritten worden voorgesteld.`);
          groupOnly=true;
        }
        remainingTarget=progress.remainingLoad??0;
        if(progress.targetReached){
          warnings.push(`Week ${weekNumber(weekStart)}: het weekdoel is met ${completedLoad} load al bereikt. Alleen vaste groepsritten worden behouden.`);
          groupOnly=true;
        }
        // Bescherm dagen waarop deze week al een training is uitgevoerd.
        for(const day of occupiedDates){
          if(usable[day])usable[day].available_minutes=0;
        }
      }

      const existing=sessions(weekStart);
      const reserved=existing.filter(s=>s.manual===true&&s.date>=now&&!occupiedDates.includes(s.date));
      const restDates=store().manualRestDates(weekStart).filter(d=>d>=now);
      const reservedDates=new Set([...reserved.map(s=>s.date),...restDates]);
      for(const day of reservedDates)if(usable[day])usable[day].available_minutes=0;
      const groupIntensity=localStorage.getItem('mtb-group-intensity:'+app.userId)||'mixed';
      const groups=fixedGroupDates(availability,weekDates(weekStart)).filter(d=>usable[d]?.available_minutes>=15);
      if(reservedDates.size)warnings.push(`Week ${weekNumber(weekStart)}: ${reservedDates.size} handmatig aangepaste dag(en) behouden.`);
      if(!reservedDates.size&&!groups.length&&!Object.values(usable).some(v=>v.available_minutes>=15)&&!groupOnly){
        warnings.push(`Week ${weekNumber(weekStart)} heeft geen resterende beschikbare momenten van minstens 15 minuten.`);
        if(!automatic)continue;
      }
      // Combineer mesocyclefase en werkelijk uitgevoerde trainingsprikkels.
      // De strengste begrenzing wint; wijzig het opgeslagen weekdoel niet.
      const phasePolicy=derivePhaseWorkoutPolicy({week,adaptivePolicy:stimulus});
      warnings.push(`Week ${weekNumber(weekStart)}: ${phasePolicy.remarks.join(' ')}`);
      const seen=[];
      if(stimulus?.classes?.some(c=>c.indicators.includes('repeated-vo2-like-intervals-observed')))seen.push('vo2max');
      if(stimulus?.classes?.some(c=>c.indicators.includes('repeated-threshold-like-intervals-observed')))seen.push('threshold');
      if(stimulus?.classes?.some(c=>c.indicators.includes('sweetspot-efforts-observed')))seen.push('sweetspot');
      if(stimulus?.classes?.some(c=>c.indicators.includes('tempo-efforts-observed')))seen.push('tempo');
      const plannedLevel=progressionLevel(app.plan,week);
      const levels=Object.fromEntries(FEEDBACK_TYPES.map(type=>[type,recommendLevel(type,plannedLevel,feedback,now)]));
      const levelFor=type=>levels[type]?.level??1;
      const dates=weekDates(weekStart);
      const prevStart=dateKey(addDays(parseDate(weekStart),-7)),nextStart=dateKey(addDays(parseDate(weekStart),7));
      const prev=prepared.find(item=>item.start===prevStart)?.merged??sessions(prevStart);
      const next=sessions(nextStart);
      const boundary=boundaryBlocks({dates,previous:prev,next});
      const estimates=new Map(),phaseIndex=app.plan.weeks.filter(w=>w.phase===week.phase&&w.start<week.start).length,discipline=normalizeDiscipline(app.plan.discipline),position=phasePosition(app.plan.weeks,week),priorities=Object.fromEntries(phaseAbilityTargets(discipline,week.phase,position).map(x=>[x.skill,x.target]));
      const templateLevel=t=>FEEDBACK_TYPES.includes(t.type)?recommendLevel(t.type,plannedLevel,feedback,now,t.id).level:1;
      const candidateCache=new Map();
      const candidates=(type,durationMinutes,date)=>{const k=type+':'+durationMinutes+':'+date;if(!candidateCache.has(k)){const rows=libraryCandidates({type,phase:week.phase,discipline,priorities,weekIndex:phaseIndex,recent:feedback,levelFor:templateLevel,durationMinutes,date});candidateCache.set(k,rows);}return candidateCache.get(k);};
      const exactLoad=s=>{const k=[s.type,s.durationMinutes,s.protocol,s.templateId,s.level,s.prescribedPhase,s.group,s.groupIntensity].join(':');if(!estimates.has(k))estimates.set(k,workoutInfo(s,week).load??NaN);return estimates.get(k);};
      const priorBase=forecastPlanned(fitness,weekStart,prepared);
      const prior=priorBase&&[...priorBase,...crossForecastRows(crossSessions(weekStart),weekStart===currentWeek?fitness.records??[]:[],now)];
      let fatigueRejected=0;
      const asLoad=s=>({date:s.date,load:exactLoad(s),quality:isQuality(s),recovery:getTemplate(s.templateId)?.category==='recovery'});
      const recentHard=feedback.some(r=>r.completed&&r.rating==='hard'&&r.date>=dateKey(addDays(today(),-3))&&r.date<=now);
      const evaluateSchedule=fitness&&prior?(sessions,protectedSessions)=>evaluateWeekFatigue({...fitness,prior,sessions:sessions.map(asLoad),protectedSessions:protectedSessions.map(asLoad),end:dates[6],recentHard}):null;
      const result=optimizeWeek({dates:weekDates(weekStart),availability:usable,target:groupOnly?0:remainingTarget,
        maxQuality:groupOnly?0:phasePolicy.maxQualitySessions,blocked:[...new Set([...phasePolicy.blockedQualityDates,...boundary])],
        qualityTypes:phaseWorkoutFocusOrder(app.plan.discipline,week.phase,app.plan.limiter,seen,position,phaseIndex),phase:week.phase,preferLong:aerobicFocus(app.plan.discipline,week.phase,app.plan.limiter),
        sessionCandidates:candidates,sessionLoad:exactLoad,evaluateSchedule,previous:existing,
        desiredQuality:groupOnly?0:Math.min(phasePolicy.maxQualitySessions,week.phase==='Base'&&position<.5?1:2),
        fixed:groups,groupIntensity,reserved,restDates,reservedLoadFor:s=>workoutInfo(s,week).load??NaN,groupLoadFor:(durationMinutes,groupIntensity)=>workoutInfo({type:'endurance',group:true,groupIntensity,durationMinutes},week).load??NaN,
        loadFor:(type,durationMinutes)=>{const k=type+':'+durationMinutes;if(!estimates.has(k))estimates.set(k,workoutInfo(candidateSession(type,durationMinutes,levelFor(type),week.phase),week).load??NaN);return estimates.get(k);}
      });
      fatigueRejected=result.fatigueRejected??0;
      const projection=fitness&&prior?forecastFitness({...fitness,planned:[...prior,...result.sessions.map(asLoad)],end:dates[6]}):null;
      if(fatigueRejected)warnings.push(`Week ${weekNumber(weekStart)}: Fitness/Fatigue-prognose beperkt intensiteit of extra TSS (${fatigueRejected} complete weekalternatieven niet passend).`);
      if(projection?.some(p=>p.date>=weekStart&&p.tsb<-30))warnings.push(`Week ${weekNumber(weekStart)}: voorspelde Form onder −30 ondanks behoud van vaste/handmatige trainingen; beoordeel herstel en pas deze zo nodig aan.`);
      const suggestions=result.sessions
        .filter(s=>s.date>=now && !occupiedDates.includes(s.date))
         .map(s=>s.manual===true||s.protocol==='library'||s.group?s:({date:s.date,...candidateSession(s.type,s.durationMinutes,levelFor(s.type),week.phase),group:!!s.group,planningReason:s.planningReason}));
      const displayed=cardLoadTotal(suggestions,week);
      const budget=groupOnly?0:remainingTarget,shortfall=Math.max(0,budget-displayed.total);
      if(!groupOnly)warnings.push(`Week ${weekNumber(weekStart)}: ${result.automaticQuality+result.protectedQuality} geplande kerntraining(en), waarvan ${result.protectedQuality} vast/handmatig; ${result.comparedWeeks??0} complete weekalternatieven vergeleken. ${Math.round((completedLoad+result.estimatedKnownLoad)/week.targetLoad*100)}% van weekdoel inclusief uitgevoerd.`);
      const freeDates=weekDates(weekStart).filter(d=>!result.sessions.some(s=>s.date===d)&&usable[d]?.available_minutes>=15);
      for(const d of dates){const capacity=usable[d]?.available_minutes??0,s=result.sessions.find(x=>x.date===d);
        if(capacity>=120&&!groups.includes(d)&&!reservedDates.has(d)&&capacity-(s?.durationMinutes??0)>=30){
          warnings.push(`Week ${weekNumber(weekStart)}: ${prettyDate(d)} ${s?.durationMinutes??0}/${capacity} min benut; langere sessie niet gekozen binnen het TSS-budget, de fase- en herstelregels${fatigueRejected?' (Fitness/Fatigue heeft kandidaten begrensd)':''}.`);
        }
      }
      if(result.unknownFixed)warnings.push(`Week ${weekNumber(weekStart)}: een vaste of handmatige workout heeft geen geldige TSS-schatting; geen aanvullende trainingen voorgesteld.`);
      if(!result.unknownFixed&&shortfall>=1){
        const capacity=Number.isFinite(result.capacityUpperBound)?` Maximale bibliotheekbelasting zonder herstelprognose: ${num(result.capacityUpperBound)} TSS.`:'';
        const explanation=result.shortfallReason==='capacity'?'De beschikbare tijd, vaste ritten en fase-/niveaukeuzes laten geen 97% toe. Verhoog bij voorkeur de duur/beschikbaarheid, niet de intervalintensiteit.':result.shortfallReason==='recovery-or-search'?'Herstelregels hebben alternatieven afgewezen; de zoekmethode kan ook een beperking zijn.':result.shortfallReason==='search-or-discrete-load'?'Geen passend alternatief gevonden binnen de workoutstappen en zoekruimte.':'Binnen de gekozen TSS-marge of overige randvoorwaarden.';
        const recovered=Number.isFinite(result.firstPassLoad)&&result.estimatedKnownLoad>result.firstPassLoad+.01?` Extra zoekronde leverde ${num(result.estimatedKnownLoad-result.firstPassLoad)} TSS op.`:'';
        warnings.push(`Week ${weekNumber(weekStart)}: voorstel ${num(displayed.total)} / ${num(budget)} TSS (tekort ${num(shortfall)}). ${explanation}${capacity}${recovered}`);
      }
      if(!result.unknownFixed&&budget<week.targetLoad-completedLoad&&weekStart!==currentWeek)warnings.push(`Week ${weekNumber(weekStart)}: effectief automatisch voorstelbudget ${num(budget)} TSS; mesocycledoel ${num(week.targetLoad)} TSS.`);
      if(result.estimatedKnownLoad>(groupOnly?0:remainingTarget)+.01)warnings.push(`Week ${weekNumber(weekStart)}: vaste/handmatige workouts overschrijden het resterende automatische TSS-budget; ze blijven behouden.`);
      if(groups.length)warnings.push('Groepsrit meegerekend volgens gekozen intensiteitsprofiel; gemengd en zwaar tellen als kwaliteit.');
      if(!suggestions.length&&!groupOnly&&!reservedDates.size)warnings.push(`Week ${weekNumber(weekStart)}: geen passende trainingen mogelijk; oude automatische toekomstige workouts worden bij bevestiging verwijderd.`);
      for(const s of suggestions){
        if(s.manual||s.group||!s.planningReason)continue;
        const minutes=availability[s.date].available_minutes;
        const phaseName=week.phase==='Recovery'?'Herstel':week.phase;
        const sport={xco:'MTB XCO',road:'Wegwielrennen',gravel:'Gravel'}[discipline];
        s.planningReason+=`. ${sport} · ${phaseName}. Bij het plannen was er ${minutes} min beschikbaar en resteerde er ${num(budget)} TSS voor de week.`;
      }
      const preservedToday=existing.filter(s=>s.date===now && occupiedDates.includes(s.date));
      prepared.push({start:weekStart,suggestions,existing,
        // Behoud reeds uitgevoerde dagen, inclusief vandaag.
        merged:[...mergeFutureSessions(existing,suggestions,now),...preservedToday]
          .sort((a,b)=>a.date.localeCompare(b.date)),
        completedSignature,occupiedDates,
        constraint:result.unknownFixed?'De belasting van een vaste training is onbekend.':
          groupOnly&&completedLoad<week.targetLoad?'Uitgevoerde TSS zijn onvolledig.':
          shortfall>=1?(result.shortfallReason==='capacity'||!Object.values(usable).some(d=>d.available_minutes>=15)?
            'Onvoldoende vrije tijd voor een extra passende training.':fatigueRejected?
            'De herstelprognose beperkte de keuze.':'Geen betere combinatie gevonden binnen de weekregels.'):'',
        completedLoad,remainingTarget,budget,estimatedLoad:displayed.missing?null:displayed.total,originalTarget:week.targetLoad,projection,fatigueRejected,levels});
    }
    if(!prepared.length){
      status('l39-plan-status',warnings.join(' ')||'Geen resterende trainingsmomenten beschikbaar.','error');
      return;
    }
    if(generation!==app.authGeneration||activePlan!==app.plan)return;
    if(automatic){
      if(before!==snapshot()||now!==nowKey())throw Error('De planning is intussen gewijzigd.');
      const item=prepared[0];
      const conflicts=item.suggestions.filter(s=>s.manual&&s.durationMinutes>app.availability.get(changedWeek)[s.date].available_minutes);
      storeSessions(changedWeek,item.merged);
      lastReplan={...undo,...item,day:now,plan:activePlan,after:weekSnapshot(changedWeek)};
      syncPlanner({automatic:true});
      const notes=warnings.filter(w=>/zonder trainingsload|voorspelde Form|geen geldige TSS|geen resterende|Fitness\/Fatigue-prognose/.test(w));
      if(conflicts.length)notes.push('Handmatige training langer dan beschikbaar op '+conflicts.map(s=>prettyDate(s.date)).join(', ')+'.');
      report(`Beschikbaarheid en voorstel voor week ${weekNumber(changedWeek)} bijgewerkt. `+notes.join(' '),notes.length?'':'good');
      return;
    }
    const replacing=prepared.filter(item=>item.existing.some(s=>s.date>=now&&s.manual!==true));
    const preview=prepared.map(item=>`Week ${weekNumber(item.start)}: mesocycledoel ${num(item.originalTarget)} TSS · automatisch restbudget ${num(item.budget)} TSS · voorstel ${num(item.estimatedLoad)} TSS${item.projection?' · Form min. '+Math.min(...item.projection.filter(p=>p.date>=item.start).map(p=>p.tsb)).toFixed(1):''}\n`+(item.suggestions.length?item.suggestions.map(s=>`${s.date}: ${sessionTitle(s)} · ${s.durationMinutes} min${s.level?' · niveau '+s.level+' ('+(s.manual?'handmatig behouden':item.levels[s.type]?.reason||'standaard')+')':''}`).join('\n'):'Geen aanvullende trainingen')).join('\n\n');
    if(!window.confirm(`${preview}\n\n${warnings.filter(w=>/Fitness\/Fatigue|voorspelde Form|min benut|tekort /.test(w)).join('\n')}\n${replacing.length?'Bestaande automatische toekomstige trainingen worden vervangen. Handmatige wijzigingen blijven behouden. ':''}Voorstel bevestigen?`))return;
    if(generation!==app.authGeneration||activePlan!==app.plan)return;
    lastReplan=null;
    for(const item of prepared)storeSessions(item.start,item.merged);
    syncPlanner({automatic:true});
    const count=prepared.reduce((sum,item)=>sum+item.suggestions.length,0);
    const current=prepared.find(item=>item.start===currentWeek);
    const detail=prepared.map(item=>` Week ${weekNumber(item.start)}: ${num(item.estimatedLoad)} TSS voorgesteld, ${num(item.budget)} TSS automatisch restbudget, ${num(item.originalTarget)} TSS mesocycledoel${item.completedLoad?' ('+num(item.completedLoad)+' load uitgevoerd)':''}.`).join('');
    status('l39-plan-status',`${count} trainingen voorgesteld voor ${prepared.length} week/weken.${detail} ${warnings.join(' ')} TSS-voorstellen blijven schattingen.`,'good');
    $('l39-plan-status').dataset.proposal='true';
    await renderTwoWeeks();
  }catch(e){
    if(generation===app.authGeneration)report((automatic?'Beschikbaarheid opgeslagen. Voorstel niet bijgewerkt. ':'')+e.message,'error');
  }finally{
    if(generation===app.authGeneration){app.proposing=false;button.disabled=false;}
  }
}

function generatePlan(event){
  event.preventDefault();
  if(!app.planEditor||!app.userId||app.proposing)return;
  try{
    const data={name:$('l39-plan-name').value,start:$('l39-plan-start').value,weeks:$('l39-plan-weeks').value,
      baseLoad:$('l39-plan-base').value,progression:$('l39-plan-growth').value,
      recoveryReduction:$('l39-plan-reduction').value,recoveryEvery:$('l39-plan-recovery-every').value,
      plateau:$('l39-plan-plateau').value,raceDate:$('l39-plan-race').value,discipline:$('l39-discipline').value};
    if(data.raceDate)data.weeks=raceWeekCount(data.start,data.raceDate);
    if(Number(data.weeks)<8||Number(data.weeks)>24)throw Error('Kies 8–24 weken.');
    const previous=app.plan;
    const sameTargets=app.planEditor.mode==='edit'&&previous&&['name','start','raceDate','baseLoad','progression','recoveryReduction','recoveryEvery','plateau'].every(k=>String(data[k]??'')===String(previous[k]??''))&&Number(data.weeks)===previous.weeks.length;
    const next=sameTargets?{...previous,weeks:previous.weeks}:createMesocycle(data);
    next.discipline=normalizeDiscipline(data.discipline);next.limiter=normalizeLimiter($('l39-limiter').value);
    if(app.planEditor.profile?.version===1){next.skillProfile=app.planEditor.profile;delete next.limiterAnalysis;}
    app.plan=next;app.planDirty=true;if(!sameTargets)app.focusedWeek=null;
    app.planEditor=null;$('l39-plan-dialog').close();fillPlanForm(app.plan);renderTimeline();renderTwoWeeks();
    status('l39-plan-status','Concept gereed. Controleer de timeline en klik op Bewaar mesocycle.','good');
  }catch(e){status('l39-plan-modal-status',e.message,'error')}
}
function discardPlan(){
 if(!app.planDirty||!app.userId)return;
 if(!confirm('Concept verwerpen en het laatst bewaarde plan herstellen?'))return;
 app.plan=readPlan();app.planDirty=false;app.focusedWeek=null;fillPlanForm(app.plan);renderTimeline();renderTwoWeeks();
 status('l39-plan-status','Concept verworpen.','good');
}
function cloudEnabled(){return !!app.userId&&localStorage.getItem('mtb-cloud-enabled:'+app.userId)==='1';}
async function syncPlanner({automatic=false,resolveConflict=null,startup=false}={}){
  if(!app.cloud||automatic&&!cloudEnabled())return;
  if(app.cloudBusy){if(automatic)app.cloudQueued=true;return;}
  if(app.planDirty&&!automatic){status('l39-cloud-status','Bewaar eerst je mesocycle.','error');return;}
  if(automatic&&app.planDirty)return;
  const generation=app.authGeneration,client=app.cloud;
  app.cloudBusy=true;app.cloudQueued=false;status('l39-cloud-status','Synchroniseren…');
  for(const id of ['l39-cloud-sync','l39-cloud-local','l39-cloud-remote'])$(id).disabled=true;
  try{
    const result=await client.sync({allowDownload:!automatic,resolveConflict,downloadOnly:startup});
    if(generation!==app.authGeneration)return;
    if(result==='download'){app.plan=readPlan();app.planDirty=false;fillPlanForm(app.plan);if(!startup)setTab(app.activeTab);}
    app.startupIssue='';status('l39-cloud-status',({localOnly:'Lokale versie behouden; synchroniseer om deze naar de cloud te sturen.',upload:'Cloudopslag bevestigd.',download:'Cloudversie opgehaald. Lokale back-up behouden.',same:'Lokaal en cloud zijn gelijk.',nothing:'Nog geen opgeslagen gegevens.'})[result],'good');
  }catch(e){if(generation===app.authGeneration){status('l39-cloud-status',e.message,'error');if(startup)app.startupIssue='Trainingsplan niet automatisch opgehaald: '+e.message;if(automatic)status('l39-plan-status','Lokaal opgeslagen; cloud niet bevestigd: '+e.message,'error');}}
  finally{if(generation===app.authGeneration){app.cloudBusy=false;for(const id of ['l39-cloud-sync','l39-cloud-local','l39-cloud-remote'])$(id).disabled=false;const queued=app.cloudQueued;app.cloudQueued=false;if(queued)void syncPlanner({automatic:true});}}
}
function savePlan(){
  if(!app.plan||!app.userId){status('l39-plan-status','Genereer eerst een plan.','error');return}
  store().savePlan(app.plan);
  app.planDirty=false;renderTimeline();
  status('l39-plan-status','Mesocycle lokaal bewaard.','good');syncPlanner({automatic:true});
}

// MODAL: WEEK AVAILABILITY --------------------------------------
async function openAvailability(start){
  if(!app.userId||app.savingWorkout||app.proposing)return;
  const generation=app.authGeneration;
  try{
    const values=await availabilityForWeek(start);
    if(generation!==app.authGeneration)return;
    app.weekModal={start,original:JSON.parse(JSON.stringify(values))};
    $('l39-week-dialog-title').textContent=`Week ${weekNumber(start)} · ${prettyDate(start)} – ${prettyDate(weekDates(start)[6])}`;
    const host=$('l39-week-sliders');host.replaceChildren();
    for(const [i,key] of weekDates(start).entries()){
      const row=add(host,'div','l39-week-slider-row');if(key<nowKey())row.classList.add('disabled');
      const label=add(row,'label','',`${WEEKDAYS[i]} ${prettyDate(key)}`);label.htmlFor=`l39-slide-${i}`;
      const range=add(row,'input');range.type='range';range.min='0';range.max='360';range.step='15';range.id=`l39-slide-${i}`;
      const input=add(row,'input');input.type='number';input.min='0';input.max='1440';input.step='1';
      range.value=String(Math.min(360,values[key]?.available_minutes??0));input.value=String(values[key]?.available_minutes??0);
      input.setAttribute('aria-label',label.textContent+' in minuten');range.dataset.date=key;input.dataset.date=key;range.disabled=input.disabled=key<nowKey()||values[key]?.available_minutes===null;
      range.addEventListener('input',()=>{input.value=range.value});input.addEventListener('input',()=>{const n=Number(input.value);if(Number.isFinite(n))range.value=String(Math.min(360,Math.max(0,n)))});
    }
    status('l39-week-modal-status','');$('l39-week-dialog').showModal();
  }catch(e){status('l39-plan-status',e.message,'error')}
}
function findLegacyTile(date){
  const calendar=$('calendar');
  if(!calendar)return null;
  const safe=CSS.escape(date);
  const candidate=calendar.querySelector(`[data-date="${safe}"], [data-day="${safe}"], [data-date-key="${safe}"]`);
  if(!candidate)return null;
  return candidate.closest('button,[role="button"],.calendar-day,.day-card')||candidate;
}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function trySaveOriginalCalendar(changes){
  const save=$('save-calendar-button');
  if(!save||!$('day-minutes-number'))throw new Error('Bestaande kalendereditor ontbreekt.');
  if(!save.disabled)throw new Error('Er staan al niet-opgeslagen wijzigingen in de oude kalender.');
  for(const {date,minutes} of changes){
    const tile=findLegacyTile(date);
    if(!tile)throw new Error(`De oorspronkelijke kalender heeft geen herkenbare dagknop voor ${date}.`);
    tile.click();await pause(25);
    const input=$('day-minutes-number');input.value=String(minutes);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));await pause(25);
  }
  if(save.disabled)throw new Error('De bestaande kalender herkende de wijzigingen niet.');
  save.click();
  // Verifieer bij Supabase dat alle aanpassingen daadwerkelijk zijn opgeslagen.
  for(let attempt=0;attempt<12;attempt++){
    await pause(350);
    try{
      const {state}=await initializeAvailability(app.userId,parseDate(changes[0].date));
      if(changes.every(x=>Number(state.getEffective(x.date)?.available_minutes)===x.minutes))return true;
    }catch{ /* Verificatie opnieuw proberen */ }
  }
  throw new Error('Opslag in Supabase kon niet worden bevestigd.');
}
async function saveAvailability(event){
 event.preventDefault();if(!app.weekModal||app.savingWorkout)return;
 if(app.proposing||app.feedbackBusy){status('l39-week-modal-status','Berekening bezig. Probeer het zo opnieuw.');return;}
 const modal=app.weekModal,start=modal.start,generation=app.authGeneration,changes=[];
 for(const input of $('l39-week-sliders').querySelectorAll('input[type=number]')){
  if(input.disabled)continue;
  const minutes=Number(input.value),date=input.dataset.date;
  if(!input.value.trim()||date<nowKey()||!Number.isInteger(minutes)||minutes<0||minutes>1440){status('l39-week-modal-status','Ongeldige beschikbaarheid op '+date,'error');return;}
  if(minutes!==modal.original[date].available_minutes)changes.push({date,minutes});
 }
 if(!changes.length){$('l39-week-dialog').close();return;}
 const save=$('l39-week-form').querySelector('button[type=submit]');save.disabled=true;app.savingWorkout=true;
 try{
  const {state}=await initializeAvailability(app.userId,parseDate(start));
  if(generation!==app.authGeneration)return;
  if(state.getPendingCount()>0)throw Error('Bewaar eerst de openstaande wijzigingen in de kalender.');
  const payload=changes.map(({date,minutes})=>{const saved=state.getSaved(date);if(!modal.original[date].localOnly&&saved.available_minutes!==modal.original[date].available_minutes)throw Error('Beschikbaarheid is elders gewijzigd. Open de week opnieuw.');return {date,action:'upsert',available_minutes:minutes,fixed_workout:minutes>0&&saved.available_minutes>0?saved.fixed_workout:null};});
  const restore=changes.map(({date})=>state.savedOverrides?.has(date)===false?
    {date,action:'delete'}:{date,action:'upsert',available_minutes:state.getSaved(date).available_minutes,fixed_workout:state.getSaved(date).fixed_workout??null});
  const savedCalendar=await saveCalendarChecked(payload,state.revision);
  if(generation!==app.authGeneration)return;
  const overrides=localAvailability();for(const {date} of changes)delete overrides[date];setLocalAvailability(overrides);app.availability.delete(start);
  $('l39-week-dialog').close();
  lastReplan=null;
  await proposeWeek(start,{restore,payload,revision:savedCalendar?.revision,original:modal.original});
  if(generation===app.authGeneration)await renderTwoWeeks();
 }catch(e){if(generation===app.authGeneration)status('l39-week-modal-status','Niet opgeslagen: '+e.message,'error');}
 finally{if(generation===app.authGeneration){app.savingWorkout=false;save.disabled=false;}}
}

// MODAL: WORKOUT --------------------------------------------------
async function openWorkout(date){
  if(!app.userId||date<nowKey()||app.savingWorkout)return;
  const start=weekStartOf(parseDate(date)),generation=app.authGeneration;
  try{
    const available=await availabilityForWeek(start);
    if(generation!==app.authGeneration)return;
    const capacity=available[date]?.available_minutes;
    if(capacity===null)throw new Error('Geen beschikbare minuten voor deze datum bekend.');
    const s=getSession(date),phase=effectivePlanWeek(app.plan,start,weekStartOf(today())).week;
    app.workoutModal={date,start,capacity,phase,saved:s};
    $('l39-workout-title').textContent=`${prettyDate(date)} · Training aanpassen`;
    const fixed=fixedLabel(available[date]?.workout).toLowerCase();
    $('l39-workout-type').value=s?(s.group?'group':workoutFocus(s)):store().manualRestDates(start).includes(date)?'rest':isGroupRide(fixed)?'group':'endurance';
    $('l39-workout-duration').value=String(s?.durationMinutes|| (capacity<15?60:isGroupRide(fixed)?Math.min(360,Math.floor(capacity/15)*15):Math.max(15,Math.min(60,Math.floor(capacity/15)*15))));
    $('l39-workout-duration').max='360';
    populateWorkoutTemplates(s?.templateId??(s&&!s.group?LEGACY_SELECTION:''));
    configureWorkoutSelection({preferred:s?.level??1,fit:!s});
    $('l39-workout-capacity').textContent=`${fmtMinutes(capacity)} beschikbaar · ${phase?.phase??'Geen fase'}`;
    const reason=$('l39-planning-reason');reason.replaceChildren();reason.hidden=!s;
    if(s){
      add(reason,'strong','',s.manual?'Handmatig ingepland':'Waarom deze training?');
      add(reason,'span','',s.manual?'Blijft staan bij herplanning.':s.planningReason||(s.group?'Vaste groepsrit':'Eerder opgeslagen voorstel zonder toelichting.'));
      const load=workoutInfo(s,phase).load;
      add(reason,'span','',`Opgeslagen training · ${s.durationMinutes} min${load==null?'':' · circa '+num(load)+' TSS'}${phase?' bij een weekdoel van '+num(phase.targetLoad)+' TSS':''}.`);
    }
    $('l39-workout-form').querySelector('button[type=submit]').disabled=false;$('l39-delete-workout').hidden=!s;
    status('l39-workout-modal-status','');renderWorkoutPreview();$('l39-workout-dialog').showModal();
  }catch(e){status('l39-plan-status',e.message,'error')}
}
function populateWorkoutTemplates(selected=''){
 const select=$('l39-workout-template'),type=$('l39-workout-type').value,rows=editorOptions(type,app.workoutModal.saved);
 select.replaceChildren();
 for(const row of rows){const o=add(select,'option','',row.title);o.value=row.id;}
 select.value=selected;
 if(!select.value&&rows.length)select.selectedIndex=0;
 $('l39-workout-template-field').hidden=!rows.length;
 select.disabled=!rows.length;
}
function configureWorkoutSelection({preferred=1,fit=true}={}){
 const choice=editorSelection($('l39-workout-type').value,$('l39-workout-template').value,app.workoutModal.saved);
 const level=$('l39-workout-level'),duration=$('l39-workout-duration');
 const labels={1:'1 · Introductie',2:'2 · Opbouw',3:'3 · Verdieping'};
 level.replaceChildren();
 for(const n of choice.levels){const o=add(level,'option','',labels[n]);o.value=String(n);}
 const n=choice.levels.includes(Number(preferred))?Number(preferred):choice.levels[0]??1;
 level.value=choice.levels.length?String(n):'';
 level.disabled=choice.levels.length<=1;$('l39-workout-level-field').hidden=choice.levels.length<=1;
 duration.disabled=choice.type==='rest'||!!choice.test;
 $('l39-workout-duration-field').hidden=choice.type==='rest';
 duration.min=String(editorMinimum(choice,n));duration.max=String(choice.max);
 if(fit&&choice.type!=='rest'){
  const min=editorMinimum(choice,n);
  duration.value=String(choice.test?choice.min:Math.min(choice.max,Math.max(min,Number(duration.value)||min)));
 }
 return choice;
}
function readWorkoutControls(){
 const choice=editorSelection($('l39-workout-type').value,$('l39-workout-template').value,app.workoutModal.saved);
 const common={date:app.workoutModal.date,durationMinutes:Number($('l39-workout-duration').value),prescribedPhase:app.workoutModal.phase?.phase==='Recovery'?'Herstel':'Opbouw',type:choice.type,protocol:choice.protocol};
 if(choice.template)return {...common,templateId:choice.templateId,level:choice.levels.length===1?choice.levels[0]:Number($('l39-workout-level').value)};
 return {...common,...(choice.protocol==='progressive'?{level:Number($('l39-workout-level').value)}:{})};
}
function previewWorkoutResult(){
  if(!app.workoutModal)throw new Error('Geen dag geselecteerd.');
  const s=readWorkoutControls();
  if(s.type==='rest')return {s,info:null};
  if(s.type==='group')return {s,info:workoutInfo({...s,group:true},app.workoutModal.phase)};
  const old=app.workoutModal.saved;
  if(old&&old.type===s.type&&old.protocol===s.protocol&&(old.protocol!=='progressive'&&old.protocol!=='library'||old.level===s.level)&&old.templateId===s.templateId&&old.prescribedPhase)s.prescribedPhase=old.prescribedPhase;
  // Older fixed protocols may contain a redundant level; retain it only when
  // reopening that exact saved recipe, never display it as a selectable level.
  if(old&&$('l39-workout-template').value===LEGACY_SELECTION&&old.protocol!=='progressive'&&old.level!==undefined)s.level=old.level;
  return {s,info:workoutInfo(s,app.workoutModal.phase)};
}
function renderWorkoutPreview(){
  const host=$('l39-workout-chart'),steps=$('l39-workout-steps');host.replaceChildren();steps.replaceChildren();
  const type=$('l39-workout-type').value,template=getTemplate($('l39-workout-template').value);
  $('l39-copy-workout').disabled=type==='group'||type==='rest';$('l39-export-workout').disabled=type==='group'||type==='rest'||!!template?.variable||!!template?.pattern?.some(s=>s.effort==='max');
  try{
    const {s,info}=previewWorkoutResult();
    const check=manualWorkoutValidation({type:s.type,durationMinutes:s.durationMinutes,capacity:app.workoutModal.capacity});
    const warning=$('l39-workout-override');warning.hidden=true;warning.textContent='';
    if(s.type==='rest'){$('l39-workout-tss').textContent='0';$('l39-workout-hard').textContent='0';add(steps,'p','l39-caption','Rustdag: geen gestructureerde workout.');return}
    if(info.reason){
      $('l39-workout-tss').textContent='—';$('l39-workout-hard').textContent='—';
      add(steps,'p','l39-caption',info.reason);status('l39-workout-modal-status',info.reason,'error');return;
    }
    $('l39-workout-tss').textContent=num(info.load)+(info.estimatedTest?' (indicatief)':'');$('l39-workout-hard').textContent=formatIntensityMinutes(info.workout.hardMinutes);
    if(s.type==='group')add(steps,'p','l39-caption','Z2-referentie voor TSS; de werkelijke groepsrit is variabel.');
    if(info.workout.instructions)add(steps,'p','l39-caption',info.workout.instructions+(info.workout.variable||info.workout.steps.some(s=>s.effort==='max')?' Test-TSS is een grove planningindicatie. Volg het vrije testprotocol hier; automatische export is niet gevalideerd.':''));
    for(const step of info.workout.steps){
      const slot=add(host,'div','bar-slot');slot.style.flex=String(step.seconds);
      const bar=add(slot,'div',`bar ${step.kind}`);bar.style.background=step.percentFtp<55?'#9CA3AF':step.percentFtp<=75?'#3B82F6':step.percentFtp<=90?'#22C55E':step.percentFtp<=105?'#EAB308':'#EF4444';bar.style.setProperty('--bar-height',`${Math.max(8,step.percentFtp/200*100)}%`);
      bar.title=`${step.label} · ${step.seconds<60?step.seconds+'s':Math.round(step.seconds/60*10)/10+'m'} · ${step.effort==='max'?'Maximaal (indicatieve balkhoogte)':step.percentFtp+'% FTP'}`;
      const row=add(steps,'div','l39-workout-step');add(row,'span','',`${step.label} · ${step.seconds<60?step.seconds+' sec':Math.round(step.seconds/60*10)/10+' min'}`);
      add(row,'strong','',step.effort==='max'?'Maximaal · vrije weerstand':`${step.percentFtp}% FTP`+(step.cadence?' · '+step.cadence+' rpm':''));
    }
    status('l39-workout-modal-status','');
  }catch(e){$('l39-workout-tss').textContent='—';$('l39-workout-hard').textContent='—';
    add(steps,'p','l39-caption',e.message);status('l39-workout-modal-status',e.message,'error')}
}
async function saveWorkout(event){
  event.preventDefault();if(!app.workoutModal||!app.userId||app.savingWorkout)return;
  const modal=app.workoutModal,{date,start,capacity,phase}=modal,generation=app.authGeneration;
  if(date<nowKey()){status('l39-workout-modal-status','Deze dag is inmiddels verstreken.','error');return;}
  const {s,info}=previewWorkoutResult();
  if(s.type!=='rest'){
    const check=manualWorkoutValidation({type:s.type,durationMinutes:s.durationMinutes,capacity});
    if(!check.valid){status('l39-workout-modal-status','Gebruik 15–360 minuten in stappen van 15 minuten.','error');return;}
    if(s.type!=='group'&&info?.reason){status('l39-workout-modal-status',info.reason,'error');return}
  }
  if(app.proposing){status('l39-workout-modal-status','Wacht tot het trainingsvoorstel is afgerond.','error');return;}
  if(s.type!=='rest'){
    app.savingWorkout=true;const save=$('l39-workout-form').querySelector('button[type=submit]');save.disabled=true;
    try{
      // Fresh revision, saved value, and fixed ride label; never modify the standard week.
      const {state}=await initializeAvailability(app.userId,parseDate(start));
      if(generation!==app.authGeneration||modal!==app.workoutModal)return;
      if(state.getPendingCount()>0)throw Error('Bewaar eerst de openstaande wijzigingen in beschikbaarheid.');
      const current=state.getSaved(date),overrides=localAvailability(),local=Object.hasOwn(overrides,date)?overrides[date]:null,minutes=Math.max(current.available_minutes,Number.isFinite(local)?local:0,s.durationMinutes);
      if(minutes>current.available_minutes){
        await saveCalendarChecked([{date,action:'upsert',available_minutes:minutes,fixed_workout:current.available_minutes>0?current.fixed_workout:null}],state.revision);
        if(generation!==app.authGeneration||modal!==app.workoutModal)return;
        delete overrides[date];setLocalAvailability(overrides);
      }else if(Number.isFinite(local)&&local<s.durationMinutes){delete overrides[date];setLocalAvailability(overrides);}
      app.availability.delete(start);
    }catch(e){if(generation===app.authGeneration)status('l39-workout-modal-status','Beschikbaarheid niet opgeslagen: '+e.message+'. Training niet gewijzigd; probeer opnieuw.','error');return;}
    finally{if(generation===app.authGeneration){app.savingWorkout=false;save.disabled=false;}}
  }
  const previous=getSession(date),all=sessions(start).filter(x=>x.date!==date),restDates=store().manualRestDates(start).filter(d=>d!==date);
  if(s.type==='rest')restDates.push(date);
  else{
    const next={...s,type:s.type==='group'?'endurance':s.type,group:s.type==='group'};
    const changed=!previous||['type','group','durationMinutes','protocol','level','prescribedPhase','templateId'].some(k=>previous[k]!==next[k]);
    const saved={...previous,...next,templateId:next.templateId,level:next.level,manual:changed||previous?.manual===true};if(changed){delete saved.feedback;delete saved.feedbackActivityId;delete saved.planningReason;}all.push(saved);
  }
  storeSessions(start,all,{restDates});$('l39-workout-dialog').close();syncPlanner({automatic:true});
  if(app.activeTab==='calendar')loadCalendar();else if(app.activeTab==='dashboard')loadDashboard();else renderTwoWeeks();
  const feedback=app.activeTab==='dashboard'?'l39-dashboard-status':app.activeTab==='calendar'?'l39-calendar-status':'l39-plan-status';
  status(feedback,'Training lokaal opgeslagen. Handmatige wijzigingen blijven behouden bij een nieuw trainingsvoorstel. Intervals.icu is niet gewijzigd.','good');
}
async function deleteWorkout(){
  const modal=app.workoutModal;if(!app.userId||!modal||app.proposing||app.savingWorkout||modal.date<nowKey()||!getSession(modal.date))return;
  const {date,start}=modal,generation=app.authGeneration;
  if(!confirm('Verwijder de geplande training en zet de beschikbaarheid voor deze datum op 0 minuten? Een eventuele export naar Intervals.icu blijft behouden.'))return;
  const button=$('l39-delete-workout'),save=$('l39-workout-form').querySelector('button[type=submit]');
  app.savingWorkout=true;button.disabled=true;save.disabled=true;
  try{
    const {state}=await initializeAvailability(app.userId,parseDate(start));
    if(generation!==app.authGeneration||modal!==app.workoutModal)return;
    if(state.getPendingCount()>0)throw Error('Bewaar eerst de openstaande wijzigingen in beschikbaarheid.');
    const current=state.getSaved(date);
    await saveCalendarChecked([{date,action:'upsert',available_minutes:0,fixed_workout:''}],state.revision);
    if(generation!==app.authGeneration||modal!==app.workoutModal)return;
    const {state:verified}=await initializeAvailability(app.userId,parseDate(start));
    if(generation!==app.authGeneration||modal!==app.workoutModal)return;
    const saved=verified.getSaved(date);
    if(saved.available_minutes!==0||saved.fixed_workout)throw Error('Kalenderwijziging niet bevestigd; probeer opnieuw.');
    const overrides=localAvailability();delete overrides[date];setLocalAvailability(overrides);app.availability.clear();
    storeSessions(start,sessions(start).filter(s=>s.date!==date),{restDates:store().manualRestDates(start).filter(d=>d!==date)});
    $('l39-workout-dialog').close();syncPlanner({automatic:true});
    if(app.activeTab==='calendar')loadCalendar();else if(app.activeTab==='dashboard')loadDashboard();else await renderTwoWeeks();
    status(app.activeTab==='dashboard'?'l39-dashboard-status':app.activeTab==='calendar'?'l39-calendar-status':'l39-plan-status','Training verwijderd; beschikbaarheid 0m. Intervals.icu ongewijzigd.','good');
  }catch(e){if(generation===app.authGeneration)status('l39-workout-modal-status','Verwijderen niet voltooid: '+e.message,'error');}
  finally{if(generation===app.authGeneration){app.savingWorkout=false;button.disabled=false;save.disabled=false;}}
}
async function exportWorkout(){
  const b=$('l39-export-workout');if(b.disabled)return;
  try{const {s,info}=previewWorkoutResult();const saved=getSession(s.date);if(!info?.workout||!saved||saved.group||saved.type!==s.type||saved.durationMinutes!==s.durationMinutes||(saved.protocol||'classic')!==s.protocol||saved.level!==s.level||saved.templateId!==s.templateId)throw Error('Bewaar de gestructureerde training eerst en open hem opnieuw.');
    if(s.date<nowKey())throw Error('Geen export van verstreken dagen.');
    if(!confirm('Exporteer '+info.workout.title+' op '+s.date+' naar je echte Intervals.icu-kalender?'))return;
    b.disabled=true;status('l39-workout-modal-status','Exporteren…');const result=await exportIntervalsWorkout({date:s.date,title:info.workout.title,description:workoutText(info.workout)});status('l39-workout-modal-status','Export bevestigd · event '+result.id,'good');
  }catch(e){status('l39-workout-modal-status',e.message,'error');}finally{b.disabled=false;}
}
async function copyWorkout(){
  try{const {info}=previewWorkoutResult();if(!info?.workout)throw new Error('Geen gestructureerde workout om te kopiëren.');
    await navigator.clipboard.writeText([`# ${info.workout.title}`,...info.workout.steps.map(s=>`- ${s.label} ${s.seconds%60===0?s.seconds/60+'m':s.seconds+'s'} ${s.effort==='max'?'maximaal (vrije weerstand)':s.percentFtp+'%'}${s.cadence?' '+s.cadence+' rpm':''}`)].join('\n'));status('l39-workout-modal-status','Workouttekst gekopieerd.','good');
  }catch(e){status('l39-workout-modal-status',e.message,'error')}
}

function openCompleted(date,id){
  const all=[...app.activityCache.values()].flat();const a=all.findLast(x=>x.id===id&&x.date===date);
  if(!a)return;
  $('l39-activity-title').textContent=a.name;
  const details=$('l39-activity-details');details.replaceChildren();
  for(const [label,value] of [
    ['Datum',a.date],['Sport',a.sport],['Duur',fmtMinutes(a.durationMinutes)],
    ['Trainingsbelasting',a.trainingLoad===null?'Onbekend':num(a.trainingLoad)]
  ]){
    const row=add(details,'div','l39-activity-row');add(row,'span','',label);add(row,'strong','',value);
  }
  const linked=calendarDayEntries({date,bike:getSession(date),cross:crossOn(date),actual:[...new Map(all.filter(x=>x.date===date).map(x=>[x.id,x])).values()],today:nowKey()}).find(e=>e.actual?.id===id)?.planned;
  if(linked?.sport){const note=add(details,'p','l39-caption',`Gepland: ${fmtMinutes(linked.durationMinutes)} · ${num(linked.load)} load`);const edit=add(details,'button','l39-secondary','Geplande training bewerken');edit.type='button';edit.addEventListener('click',()=>{$('l39-activity-dialog').close();openCross(date,linked.id);});}
  $('l39-activity-dialog').showModal();
}

function openCalendarCompleted(date,id){
 openCompleted(date,id);
 if(!$('l39-activity-dialog').open)return;
 const all=[...new Map([...app.activityCache.values()].flat().filter(a=>a.date===date).map(a=>[a.id,a])).values()];
 if(!all.some(a=>a.id===id&&isCyclingActivity(a)))return;
 const week=effectivePlanWeek(app.plan,weekStartOf(parseDate(date)),weekStartOf(today())).week;
 const host=add($('l39-activity-details'),'div','l39-completed-workouts');renderCompletedWorkouts(all,week,{host,selectedId:id});
}

function handleActions(event){
  const target=event.target.closest('[data-action]');if(!target)return;
  const action=target.dataset.action;
  if(action==='go-plan')setTab('plan');
  if(action==='workout')openWorkout(target.dataset.date);
  if(action==='cross-add')openCross(target.dataset.crossDate);
  if(action==='training-add')openTrainingPicker(target.dataset.addDate);
  if(action==='choose-sport')chooseTraining(target.dataset.sport);
  if(action==='cross-edit')openCross(target.dataset.crossDate,target.dataset.crossId);
  if(action==='completed'){if(target.dataset.evaluate==='true')openCalendarCompleted(target.dataset.date,target.dataset.activityId);else openCompleted(target.dataset.date,target.dataset.activityId);}
  if(action==='plan-completed'){
    const date=target.dataset.date,id=target.dataset.activityId;openCompleted(date,id);
    if($('l39-activity-dialog').open){const all=[...new Map([...app.activityCache.values()].flat().filter(a=>a.date===date).map(a=>[a.id,a])).values()];const week=effectivePlanWeek(app.plan,weekStartOf(parseDate(date)),weekStartOf(today())).week;
      const observed=target.querySelector('[data-plan-actual-label]')?.dataset.observedType,session=getSession(date);
      const allowed=!!session&&observed===workoutFocus(session);
      const host=add($('l39-activity-details'),'div','l39-completed-workouts');renderCompletedWorkouts(all,week,{host,selectedId:id,feedbackAllowed:allowed});host.querySelector('.l39-completed-top')?.click();}
  }
  if(action==='availability')openAvailability(target.dataset.week);
  if(action==='focus-week'){app.focusedWeek=target.dataset.week;setTab('plan');}
  if(action==='close-dialog'&&!app.savingWorkout)target.closest('dialog')?.close();
}
function registerListeners(){
  // Refresh only while the dashboard is visible, never interrupt an open evaluation.
  const refreshVisible=()=>{if(!app.userId||document.hidden||document.querySelector('dialog[open]')||app.proposing||app.savingWorkout)return;if(app.activeTab==='dashboard'&&!app.bikeHistoryBusy&&window.scrollY<100&&!document.querySelector('.l39-inline-evaluation:not([hidden])'))void loadDashboard({background:true});else if(app.activeTab==='plan'&&!app.focusedWeek)void renderTwoWeeks({background:true});};
  document.addEventListener('visibilitychange',refreshVisible);window.setInterval(refreshVisible,60000);
  for(const button of document.querySelectorAll('[data-tab]'))button.addEventListener('click',()=>setTab(button.dataset.tab));
  $('l39-settings-link').addEventListener('click',()=>setTab('settings'));
  $('l39-strength-refresh').addEventListener('click',loadStrength);
  $('l39-dashboard-refresh').addEventListener('click',()=>{app.activityCache.clear();app.detailCache.clear();app.wellnessCache.clear();loadDashboard()});
  for(const b of document.querySelectorAll('[data-history-days]'))b.addEventListener('click',()=>{const days=Number(b.dataset.historyDays);if(HISTORY_RANGES.includes(days)){app.bikeRange=days;loadDashboard({refreshRecent:false});}});
  $('l39-month-prev').addEventListener('click',()=>{app.month=new Date(app.month.getFullYear(),app.month.getMonth()-1,1);app.selectedCalendarDate=dateKey(app.month);loadCalendar()});
  $('l39-month-next').addEventListener('click',()=>{app.month=new Date(app.month.getFullYear(),app.month.getMonth()+1,1);app.selectedCalendarDate=dateKey(app.month);loadCalendar()});
  $('l39-month-today').addEventListener('click',()=>{app.month=new Date(today().getFullYear(),today().getMonth(),1);app.selectedCalendarDate=nowKey();loadCalendar()});
  $('l39-plan-form').addEventListener('submit',generatePlan);$('l39-plan-save').addEventListener('click',savePlan);
  $('l39-engine-example').addEventListener('change',()=>{for(const e of document.querySelectorAll('.engine-example'))e.hidden=e.dataset.example!==$('l39-engine-example').value;});
  $('l39-engine-info').addEventListener('click',()=>{const select=$('l39-group-intensity');select.value=localStorage.getItem('mtb-group-intensity:'+app.userId)||'mixed';$('l39-engine-dialog').showModal();});
  $('l39-group-intensity').addEventListener('change',()=>{if(app.userId)localStorage.setItem('mtb-group-intensity:'+app.userId,$('l39-group-intensity').value);});
  $('l39-new-plan').addEventListener('click',()=>{if(!app.planDirty||confirm('Een nieuw concept beginnen? Je huidige onbewaarde concept wordt pas vervangen na toepassen.'))openPlanDialog('new');});
  $('l39-edit-plan').addEventListener('click',()=>openPlanDialog('edit'));
  $('l39-plan-discard').addEventListener('click',discardPlan);
  $('l39-plan-dialog').addEventListener('close',()=>{if($('l39-plan-dialog').open)return;app.planEditor=null;fillPlanForm(app.plan);renderSkillPanel();});
  for(const b of $('l39-plan-dialog').querySelectorAll('.l39-info'))b.addEventListener('click',()=>{const p=$(b.getAttribute('aria-controls'));p.hidden=!p.hidden;b.setAttribute('aria-expanded',String(!p.hidden));});
  $('l39-current-weeks').addEventListener('click',()=>{app.focusedWeek=null;renderTimeline();renderTwoWeeks()});
  $('l39-propose').addEventListener('click',()=>proposeWeek());
  $('l39-analyze-limiters').addEventListener('click',analyzeLimiterHistory);
  $('l39-analyze-feedback').addEventListener('click',analyzeWorkoutFeedback);
  for(const id of ['l39-discipline','l39-limiter'])$(id).addEventListener('change',updateSkillFocus);
  $('l39-week-form').addEventListener('submit',saveAvailability);
  $('l39-workout-form').addEventListener('submit',saveWorkout);
  $('l39-cross-form').addEventListener('submit',saveCross);$('l39-cross-delete').addEventListener('click',deleteCross);$('l39-cross-sport').addEventListener('change',()=>crossDefaults(true));$('l39-cross-duration').addEventListener('input',()=>{if($('l39-cross-sport').value==='run')crossDefaults();});
  $('l39-delete-workout').addEventListener('click',deleteWorkout);
  for(const id of ['l39-workout-dialog','l39-week-dialog'])$(id).addEventListener('cancel',e=>{if(app.savingWorkout)e.preventDefault()});
  $('l39-copy-workout').addEventListener('click',copyWorkout);
  $('l39-export-workout').addEventListener('click',exportWorkout);
  const selectTemplate=()=>{configureWorkoutSelection({preferred:1});renderWorkoutPreview();};
  $('l39-workout-type').addEventListener('input',()=>{populateWorkoutTemplates('');selectTemplate();});
  $('l39-workout-template').addEventListener('input',selectTemplate);
  $('l39-workout-duration').addEventListener('input',renderWorkoutPreview);
  $('l39-workout-level').addEventListener('input',()=>{configureWorkoutSelection({preferred:Number($('l39-workout-level').value)});renderWorkoutPreview();});
  $('l39-cloud-enabled').addEventListener('change',()=>{if(app.userId)localStorage.setItem('mtb-cloud-enabled:'+app.userId,$('l39-cloud-enabled').checked?'1':'0');});
  $('l39-cloud-sync').addEventListener('click',()=>syncPlanner());
  $('l39-cloud-local').addEventListener('click',()=>{if(confirm('Lokale versie als cloudversie bewaren? Alleen bij een conflict wordt de cloudversie vervangen.'))syncPlanner({resolveConflict:'local'});});
  $('l39-cloud-remote').addEventListener('click',()=>{if(confirm('Cloudversie lokaal herstellen? Een lokale back-up wordt bewaard.'))syncPlanner({resolveConflict:'remote'});});
  $('l39-cloud-backup').addEventListener('click',()=>{try{if(!app.userId)return;const blob=new Blob([JSON.stringify(readSnapshot(localStorage,app.userId),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='mtb-planner-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){status('l39-cloud-status',e.message,'error');}});
  $('l39-test-connection').addEventListener('click',async()=>{
    status('l39-connection-status','Verbinding testen...');try{await testIntervalsConnection();status('l39-connection-status','Intervals.icu werkt.','good')}
    catch(e){status('l39-connection-status',e.message,'error')}
  });
  document.addEventListener('click',handleActions);
  $('l39-plan-race').addEventListener('change',()=>{
    try{const race=$('l39-plan-race').value,start=$('l39-plan-start').value;if(!race||!start)return;
      $('l39-plan-weeks').value=String(raceWeekCount(start,race));
    }catch(e){status('l39-plan-modal-status',e.message,'error')}
  });
}
async function setSignedIn(user){
  if(app.userId===user.id)return;
  cleanUser();app.userId=user.id;const generation=app.authGeneration;app.cloud=createCloudSync({supabase,storage:localStorage,user:user.id,isCurrent:()=>generation===app.authGeneration,canDownload:()=>!app.planDirty});$('l39-cloud-enabled').checked=cloudEnabled();status('l39-cloud-status','');app.plan=readPlan();app.planDirty=false;app.focusedWeek=null;fillPlanForm(app.plan);
  const tab=location.hash.slice(1);await syncPlanner({startup:true});if(generation!==app.authGeneration)return;setTab(['dashboard','calendar','plan','strength'].includes(tab)?tab:'dashboard');if(app.startupIssue)status('l39-cloud-status',app.startupIssue,'error');
}
async function initialize(){
  registerListeners();fillPlanForm(null);
  const {data}=await supabase.auth.getUser();if(data?.user)setSignedIn(data.user);
  supabase.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_OUT'){cleanUser();}
    if(event==='SIGNED_IN'&&session?.user)setTimeout(()=>setSignedIn(session.user),0);
  });
}
initialize().catch(e=>{console.error('Planner initialisatie:',e);status('status-message','Planner kon niet worden gestart. Vernieuw de pagina.','error');});
