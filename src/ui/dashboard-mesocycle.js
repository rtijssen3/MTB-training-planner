import {weekNumber} from '../../planner-model.js';
import {compareMesocycleCtl,latestFitnessByDate,mesocycleStatus} from '../core/mesocycle-ctl.js';

const value=n=>Number.isFinite(n)?new Intl.NumberFormat('nl-NL',{minimumFractionDigits:1,maximumFractionDigits:1}).format(n):'—';
const signed=n=>Math.abs(n)<.05?value(0):(n>0?'+':'−')+value(Math.abs(n));
const phase={Base:'Basis',Build:'Opbouw',Peak:'Piek',Recovery:'Herstel'};
export function renderDashboardMesocycle(root,{plan,today,records=[],prettyDate=d=>d,loading=false,error=false}){
 const el=id=>root.querySelector('#'+id),put=(id,text)=>{el(id).textContent=text;};
 const status=mesocycleStatus(plan,today),active=status.state==='active';
 const latest=latestFitnessByDate(records,today);
 const anchor=records.find(r=>r?.date===status.anchorDate&&Number.isFinite(r.ctl)&&r.ctl>=0);
 const comp=compareMesocycleCtl({status,latest,anchor}),week=status.weeks[status.index];
 const title=active?'Week '+(status.index+1)+' van '+status.weeks.length:
  status.state==='ended'?'Mesocycle afgerond':status.state==='future'?'Start '+prettyDate(status.start):
  status.state==='unavailable'?'Geen planweek voor vandaag':'Geen actieve mesocycle';
 put('l39-meso-week',title);
 const badge=el('l39-current-phase');badge.hidden=!week;badge.textContent=phase[week?.phase]||week?.phase||'';
 const list=el('l39-meso-weeks');list.replaceChildren();list.hidden=!status.weeks.length;
 const doc=root.ownerDocument;
 status.weeks.forEach((w,i)=>{
  const li=doc.createElement('li');li.textContent=String(i+1);const cal=doc.createElement('small');cal.textContent='W'+weekNumber(w.start);li.append(cal);li.title='Trainingsweek '+(i+1)+' · '+cal.textContent+' · '+(phase[w.phase]||w.phase||'');
  if(i===status.index)li.setAttribute('aria-current','step');
  else if(status.state==='ended'||active&&i<status.index)li.className='is-past';
  list.append(li);
 });
 put('l39-ctl',value(latest?.ctl));if(el('l39-meso-ctl'))put('l39-meso-ctl',value(latest?.ctl));if(el('l39-bike-ctl-date'))put('l39-bike-ctl-date',latest?'Intervals.icu · '+prettyDate(latest.date):'Intervals.icu');put('l39-atl',value(latest?.atl));
 put('l39-tsb',Number.isFinite(latest?.atl)?signed(latest.ctl-latest.atl):'—');
 put('l39-fitness-date',latest?'Intervals.icu: '+prettyDate(latest.date):'');
 const change=el('l39-meso-gain');change.hidden=!comp;
 change.classList.toggle('is-positive',(comp?.gained??0)>=.05);
 change.textContent=comp?'('+signed(comp.gained)+' sinds start)':'';
 const ring=el('l39-meso-ring');ring.style.setProperty('--meso-fill',Math.min(100,comp?.pct??0)+'%');
 put('l39-meso-percent',comp?.pct!=null?comp.pct+'%':'—');
 put('l39-meso-ring-caption',comp?.pct!=null?'van CTL-opbouw':'CTL-opbouw');
 put('l39-meso-expected',comp?'Verwacht op '+prettyDate(latest.date)+': '+value(comp.expected):
  loading?'Fitnessgegevens laden…':error||!latest?'Fitnessgegevens niet beschikbaar':
  active?'Geen CTL-vergelijking beschikbaar':'Geen vergelijking buiten het trainingsblok');
 let note='';
 if(comp){
  note=Math.abs(comp.delta)<.05?'Op verwachting':value(Math.abs(comp.delta))+' CTL '+(comp.delta>0?'boven':'onder')+' verwachting';
  if(comp.pct===null)note+=' · geen stijging volgens plan';
 }else if(active&&!loading&&!error&&latest){
  note=latest.date<status.start?'Nog geen CTL-waarde sinds de start':
   !anchor?'CTL op de dag vóór de start ontbreekt':'Geen betrouwbare planreferentie';
 }
 put('l39-meso-delta',note);
}
