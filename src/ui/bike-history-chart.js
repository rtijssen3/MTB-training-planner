import {axisMax,knownLoad} from '../core/bike-dashboard.js';
const ns='http://www.w3.org/2000/svg',decimal=n=>new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1}).format(n);
const cleanups=new WeakMap();
export function clearBikeHistoryChart(host){cleanups.get(host)?.();cleanups.delete(host);host.replaceChildren();}
function element(doc,tag,cls,text){const e=doc.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
export function renderBikeHistoryChart(host,rows,{prettyDate=d=>d,onRide,onDay,activityError=false,wellnessError=false}={}){
 clearBikeHistoryChart(host);
 const doc=host.ownerDocument,notes=element(doc,'p','l39-caption bike-chart-notes'),plot=element(doc,'div','bike-chart-plot'),detail=element(doc,'div','bike-chart-detail');
 detail.setAttribute('aria-live','polite');host.append(plot,detail,notes);
 const missing=rows.reduce((n,d)=>n+d.rides.filter(a=>!knownLoad(a.trainingLoad)).length,0);
 const total=rows.reduce((n,d)=>n+d.rides.length,0);
 notes.textContent=[activityError?'Fietsactiviteiten niet beschikbaar.':!total?'Geen fietsritten in deze periode.':missing?missing+' rit(ten) zonder bekende TSS zijn niet als staaf getekend.':'Tik op een staaf voor details.',
 wellnessError?'CTL/ATL niet beschikbaar.':!rows.some(d=>d.ctl!==null||d.atl!==null)?'Geen CTL/ATL-gegevens in deze periode.':'Ontbrekende fitnessdagen blijven open.'].filter(Boolean).join(' ');
 if(!rows.length)return;
 let selected=null;
 const showDay=d=>{
  selected=d.date;detail.replaceChildren();const info=element(doc,'div','bike-chart-inspect');
  info.append(element(doc,'strong','',prettyDate(d.date)),element(doc,'span','l39-caption',`CTL ${d.ctl===null?'—':decimal(d.ctl)} · ATL ${d.atl===null?'—':decimal(d.atl)}`));detail.append(info);
  for(const ride of d.rides){const b=element(doc,'button','l39-secondary bike-chart-activity',ride.name+' · '+(knownLoad(ride.trainingLoad)?decimal(ride.trainingLoad)+' TSS':'TSS onbekend'));b.type='button';b.addEventListener('click',()=>onRide?.(ride));detail.append(b);}
  if(!d.rides.length)detail.append(element(doc,'span','l39-caption',activityError?'Activiteiten onbekend':'Geen fietsrit'));
  const close=element(doc,'button','l39-text-button bike-chart-close','Sluiten');close.type='button';close.onclick=()=>{selected=null;detail.replaceChildren();draw();};detail.append(close);
 };
 function draw(){
  plot.replaceChildren();
  const width=Math.max(300,Math.round(plot.clientWidth||600)),height=width<440?220:280;
  const left=36,right=39,top=25,bottom=32,base=height-bottom,span=width-left-right,h=base-top;
  const stride=span/rows.length,x=i=>left+(i+.5)*stride;
  const fitMax=axisMax(Math.max(0,...rows.flatMap(d=>[d.ctl??0,d.atl??0]))),loadMax=axisMax(Math.max(0,...rows.flatMap(d=>d.rides.map(a=>knownLoad(a.trainingLoad)?a.trainingLoad:0))));
  const yf=v=>base-h*v/fitMax,yl=v=>base-h*v/loadMax;
  const svg=doc.createElementNS(ns,'svg');svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.classList.add('bike-history-svg');svg.setAttribute('role','group');svg.setAttribute('aria-label','Historische fiets-TSS, CTL en ATL');plot.append(svg);
  function node(tag,attrs={},txt){const el=doc.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(txt!==undefined)el.textContent=txt;svg.append(el);return el;}
  node('text',{x:left,y:12,class:'chart-axis'},'CTL / ATL');node('text',{x:width-right,y:12,'text-anchor':'end',class:'chart-axis load-axis'},'TSS');
  for(let i=0;i<=4;i++){const y=base-i*h/4;node('line',{x1:left,x2:width-right,y1:y,y2:y,class:'chart-grid'});node('text',{x:left-5,y:y+3,'text-anchor':'end',class:'chart-axis'},decimal(fitMax*i/4));node('text',{x:width-right+5,y:y+3,class:'chart-axis load-axis'},decimal(loadMax*i/4));}
  rows.forEach((d,i)=>{
   const rides=d.rides.filter(a=>knownLoad(a.trainingLoad)),slot=Math.min(13,stride*.78),barWidth=slot/Math.max(1,rides.length);
   for(const [j,a] of rides.entries()){const barHeight=h*a.trainingLoad/loadMax;const r=node('rect',{x:x(i)-slot/2+j*barWidth,y:base-barHeight,width:Math.max(.5,barWidth*.86),height:barHeight,rx:Math.min(1,barWidth*.25),class:'bike-history-bar',tabindex:'0',role:'button','data-activity-id':a.id,'data-tss':a.trainingLoad,'aria-label':prettyDate(d.date)+' · '+a.name+' · '+decimal(a.trainingLoad)+' TSS'});
    const title=doc.createElementNS(ns,'title');title.textContent=r.getAttribute('aria-label');r.append(title);
    r.onclick=e=>{e.stopPropagation();showDay(d);onRide?.(a);};r.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();r.onclick(e);}};
   }
   if(d.date===selected)node('line',{x1:x(i),x2:x(i),y1:top,y2:base,class:'chart-selected'});
  });
  for(const key of ['ctl','atl']){
   let path='',prior=false;
   rows.forEach((d,i)=>{if(d[key]===null){prior=false;return;}path+=(prior?' L':' M')+x(i)+' '+yf(d[key]);prior=true;});
   node('path',{d:path,fill:'none',class:'bike-history-line '+key});
   rows.forEach((d,i)=>{if(d[key]!==null&&(rows[i-1]?.[key]==null&&rows[i+1]?.[key]==null))node('circle',{cx:x(i),cy:yf(d[key]),r:2.6,class:'bike-history-point '+key});});
  }
  for(const [j,i] of [...new Set([0,Math.round((rows.length-1)/3),Math.round(2*(rows.length-1)/3),rows.length-1])].entries()){node('text',{x:x(i),y:height-9,'text-anchor':i===0?'start':i===rows.length-1?'end':'middle',class:'chart-axis'},prettyDate(rows[i].date));}
  // A tap anywhere in the plot also shows all rides on the closest date; useful
  // on phones and at 365 days where bars may be too narrow for a direct tap.
  svg.addEventListener('click',event=>{const rect=svg.getBoundingClientRect();const px=(event.clientX-rect.left)*width/rect.width;const i=Math.max(0,Math.min(rows.length-1,Math.floor((px-left)/stride)));showDay(rows[i]);draw();});
 }
 draw();
 // Redraw outside layout on viewport/orientation changes. Mutating the observed
 // SVG during a ResizeObserver delivery raises a loop error in Safari. The
 // chart remains scalable between resizes through its viewBox.
 const win=doc.defaultView;let frame=null,last=plot.clientWidth;
 if(win){const resize=()=>{if(frame!==null)win.cancelAnimationFrame(frame);frame=win.requestAnimationFrame(()=>{frame=null;if(!plot.isConnected)return;const next=plot.clientWidth;if(next>0&&next!==last){last=next;draw();}});};win.addEventListener('resize',resize,{passive:true});cleanups.set(host,()=>{win.removeEventListener('resize',resize);if(frame!==null)win.cancelAnimationFrame(frame);});}
}
