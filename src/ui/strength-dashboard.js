import {MUSCLES} from '../core/strength-recovery.js';
const svgUrl=new URL('../../assets/strength-body.svg',import.meta.url);
const bodyParts={
 'lower-chest':'chest','upper-chest':'chest','front-delts':'shoulders','side-delts':'shoulders','rear-delts':'shoulders',
 abs:'abs',obliques:'obliques',biceps:'biceps',triceps:'triceps',forearms:'forearms',quads:'quads',calves:'calves',traps:'traps',lats:'lats','lower-back':'lower-back',hamstrings:'hamstrings',glutes:'glutes'
};
const el=(tag,cls,txt)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(txt!==undefined)a.textContent=txt;return a;};
const append=(p,tag,cls,text)=>{const a=el(tag,cls,text);p.append(a);return a;};
const fmt=v=>v==null?'—':Number(v).toLocaleString('nl-NL',{maximumFractionDigits:1});
function swatch(m,mode){if(!m)return 'var(--strength-neutral)';if(mode==='sets')return !m.sets?'var(--strength-neutral)':m.sets>=10?'#467bc9':m.sets>=5?'#579ddd':'#85b9de';return m.recovery==null?'var(--strength-neutral)':m.recovery>=85?'#52c9a1':m.recovery>=60?'#dfb85b':'#e57868';}
function status(m){return m.recovery==null?'Onvoldoende gegevens':m.recovery>=85?'Lage geschatte restbelasting':m.recovery>=60?'Matige geschatte restbelasting':'Hoge geschatte restbelasting';}
async function bodyMap(host){
 const res=await fetch(svgUrl);if(!res.ok)throw Error('Spierkaart niet beschikbaar');
 const doc=new DOMParser().parseFromString(await res.text(),'image/svg+xml');const svg=doc.documentElement;
 if(svg.localName!=='svg')throw Error('Ongeldige spierkaart');
 const map=document.importNode(svg,true);map.setAttribute('aria-label','Spierkaart voorzijde en achterzijde');map.removeAttribute('aria-labelledby');host.append(map);
 return map;
}
export async function renderStrengthDashboard(host,data,{isCurrent=()=>true}={}){
 const byKey=new Map(data.muscles.map(m=>[m.key,m]));const root=el('div','strength-layout');
 const card=append(root,'section','l39-panel strength-map-card'),head=append(card,'div','strength-head');
 const h=append(head,'div');append(h,'p','l39-kicker','LOKALE SPIERBELASTING');append(h,'h2','','Spierkaart');
 const modes=append(head,'div','strength-toggle');const rec=append(modes,'button','','Herstel'),vol=append(modes,'button','','Sets');rec.type=vol.type='button';
 const labels=append(card,'div','strength-view-labels');append(labels,'span','','Voorzijde');append(labels,'span','','Achterzijde');
 const mapHost=append(card,'div','strength-map');const legend=append(card,'div','strength-legend');
 let mode='recovery',selected=null;
 const metrics=append(root,'section','l39-panel strength-summary-card');append(metrics,'p','l39-kicker','LAATSTE 7 DAGEN');append(metrics,'h2','','Krachttraining');
 const kpis=append(metrics,'div','strength-kpis');
 const duration=data.sessions.reduce((n,s)=>n+(s.durationMinutes??0),0),missingTime=data.sessions.some(s=>s.durationMinutes==null);
 const time=missingTime&&!duration?'—':Math.floor(duration/60)+'u '+String(duration%60).padStart(2,'0')+'m'+(missingTime?' + ?':'');
 for(const [n,label] of [[data.sessions.length,'Sessies'],[data.sessions.some(s=>s.sets!=null)?fmt(data.workingSets):'—','Werksets'],[fmt(data.volumeKg),'kg × reps*'],[time,'Totale tijd']]){
  const item=append(kpis,'div');append(item,'strong','',n);append(item,'small','',label);
 }
 append(metrics,'p','l39-caption','* Geregistreerd extern gewicht × herhalingen; geen vergelijking tussen verschillende oefeningen.');
 const chosen=append(metrics,'div','strength-selected');const groups=append(metrics,'div','strength-groups');
 const sessionPanel=append(root,'section','l39-panel strength-log');append(sessionPanel,'p','l39-kicker','INTERVALS.ICU');append(sessionPanel,'h2','','Uitgevoerde sessies');
 for(const s of data.sessions){const row=append(sessionPanel,'details','strength-session');const summary=append(row,'summary');append(summary,'strong','',s.name||'Krachttraining');append(summary,'span','',s.date.slice(0,10)+' · '+(s.sets==null?'sets onbekend':fmt(s.sets)+' sets'));
 for(const x of s.exercises){const line=append(row,'div','strength-exercise');append(line,'span','',x.name);append(line,'strong','',fmt(x.sets)+' sets'+(x.kg==null?'':' · '+fmt(x.kg)+' kg × reps'));const work=append(row,'div','strength-worksets');for(const [i,set] of x.work.entries()){const parts=[set.reps!=null?set.reps+' × '+(set.kg==null?'—':fmt(set.kg)+' kg'):set.seconds!=null?set.seconds+' s':set.meters!=null?set.meters+' m':'—',set.rpe==null?'':'RPE '+fmt(set.rpe)];append(work,'span','',String(i+1)+'. '+parts.filter(Boolean).join(' · '));}}}
 if(!data.sessions.length)append(sessionPanel,'p','l39-caption','Geen geregistreerde krachtsessies in deze periode.');
 if(data.incomplete)append(sessionPanel,'p','l39-caption','Onvolledige gegevens: '+data.missing+' sessie(s) zonder sets'+(data.unknownExercises.length?', '+data.unknownExercises.length+' onbekende spierkoppeling(en)':'')+'.');
 const help=append(root,'details','l39-panel strength-help');append(help,'summary','','Hoe wordt lokaal herstel geschat?');append(help,'p','l39-caption','Modelindicatie uit geregistreerde werksets, primaire/secundaire spiergroepen, RPE indien aanwezig en verstreken tijd. Opwarmsets tellen niet mee. De schatting is niet klinisch gevalideerd en meet geen echt spierherstel. Grijs betekent geen toereikende informatie. Fietsen, slaap, spierpijn en individuele herstelcapaciteit zijn hierin nog niet verwerkt.');
 function update(){
  rec.setAttribute('aria-pressed',String(mode==='recovery'));vol.setAttribute('aria-pressed',String(mode==='sets'));
  legend.replaceChildren();
  const items=mode==='recovery'?[['#e57868','Hoge restbelasting'],['#dfb85b','Matige'],['#52c9a1','Lage'],['var(--strength-neutral)','Onbekend']]:[['#85b9de','1–4 sets'],['#579ddd','5–9'],['#467bc9','10+'],['var(--strength-neutral)','Geen sets']];
  for(const [color,label] of items){const l=append(legend,'span');const dot=append(l,'i');dot.style.background=color;append(l,'span','',label);}
  for(const path of mapHost.querySelectorAll('path[data-muscle]')){
   const key=bodyParts[path.dataset.muscle];if(!key){path.style.fill='var(--strength-neutral)';continue;}
   path.style.fill=swatch(byKey.get(key),mode);path.style.opacity=selected&&selected!==key?'.45':'1';path.style.cursor='pointer';
  }
  chosen.replaceChildren();if(selected){const m=byKey.get(selected);append(chosen,'h3','',m.label);append(chosen,'strong','',mode==='recovery'?(m.recovery==null?'—':m.recovery+'% indicatie'):fmt(m.sets)+' gewogen sets');append(chosen,'p','l39-caption',mode==='recovery'?status(m):'Primair 1, secundair ½ set');append(chosen,'p','l39-caption',m.exercises.join(' · ')||'Geen recente oefeningen');}
  else append(chosen,'p','l39-caption','Tik op een spiergroep of kies hieronder.');
  groups.replaceChildren();const ranked=data.muscles.filter(m=>m.sets>0||m.lastAt!=null).sort((a,b)=>mode==='sets'?b.sets-a.sets:(a.recovery??101)-(b.recovery??101));
  for(const m of ranked){const b=append(groups,'button','strength-group');b.type='button';b.setAttribute('aria-pressed',String(selected===m.key));append(b,'span','',m.label);const bar=append(b,'span','strength-track'),fill=append(bar,'span');fill.style.width=(mode==='sets'?Math.min(100,m.sets*10):m.recovery??0)+'%';fill.style.background=swatch(m,mode);append(b,'strong','',mode==='sets'?fmt(m.sets):m.recovery==null?'—':m.recovery+'%');b.addEventListener('click',()=>{selected=selected===m.key?null:m.key;update();});}
  if(!ranked.length)append(groups,'p','l39-caption','Er zijn nog geen spieren met bekende krachtbelasting.');
 }
 rec.addEventListener('click',()=>{mode='recovery';update();});vol.addEventListener('click',()=>{mode='sets';update();});
 try{const map=await bodyMap(mapHost);map.addEventListener('click',event=>{const key=bodyParts[event.target.closest('path[data-muscle]')?.dataset.muscle];if(key){selected=selected===key?null:key;update();}});}catch(e){append(mapHost,'p','l39-caption',e.message);}
 update();if(isCurrent())host.replaceChildren(root);
}
