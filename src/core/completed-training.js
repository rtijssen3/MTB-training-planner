import { evidenceForActivity } from '../../training-decision-model.js';

// Presentation labels refine the very same evidence used for adaptive scheduling.
// They are inferred stimuli, not a reconstruction of the workout prescription.
export function classifyCompletedRide(a) {
  if (!a) return {type:'unknown',label:'Trainingstype onbekend',reason:'Geen activiteitsdetails'};
  const e=evidenceForActivity(a), signals=e.indicators;
  const source=typeof a.class==='string'&&a.class.trim()?a.class.trim():null;
  const nativeKey=source?.toLowerCase().replace(/[^a-z0-9]/g,'');
  const nativeLabels={base:['base','Base'],polarized:['mixed','Polarized'],pyramidal:['mixed','Pyramidal'],threshold:['threshold','Threshold'],hiit:['mixed','HIIT'],unique:['mixed','Unique'],recovery:['recovery','Herstel'],endurance:['endurance','Duurtraining'],tempo:['tempo','Tempo'],sweetspot:['sweetspot','Sweet spot'],vo2max:['vo2max','VO₂max'],sprint:['sprint','Sprint'],anaerobic:['mixed','Anaeroob']};
  const result=(type,label,reason)=>({type,label,reason,indicators:signals,sourceClass:source});
  const native=()=>nativeLabels[nativeKey]?result(...nativeLabels[nativeKey],'Classificatie van Intervals.icu.'):result('unknown','Trainingstype onbekend','Onvoldoende gegevens voor classificatie.');
  if(['recovery','endurance','tempo','sweetspot','vo2max','sprint'].includes(nativeKey))return native();
  if(e.measurement!=='power')return native();
  const z=a.zMinutes,total=Object.values(z).reduce((s,n)=>s+n,0);
  if(!total)return native();
  const intervals=(a.intervalSummary||[]).filter(i=>Number.isFinite(i?.intensity)&&Number.isFinite(i?.durationMin));
  const vo2=signals.includes('repeated-vo2-like-intervals-observed');
  const threshold=signals.includes('repeated-threshold-like-intervals-observed');
  const hardThreshold=intervals.filter(i=>i.intensity>=95&&i.intensity<=105&&i.durationMin>=6).length>=2;
  const sweet=Number.isFinite(a.sweetSpotMinutes)&&a.sweetSpotMinutes>=15;
  if(vo2&&threshold)return result('mixed','Gemengde intensieve training','Herhaalde VO₂max- en threshold-achtige intervallen.');
  if(vo2)return result('vo2max','VO₂max','Minstens twee intervallen van 2–8 min op 105–140% FTP.');
  if(threshold){
    if(sweet&&!hardThreshold)return result('sweetspot','Sweet spot','Minstens 15 min sweet spot en herhaalde subdrempelintervallen; de engine telt deze als threshold-achtige prikkel.');
    return result('threshold','Threshold-achtig','Herhaalde intervallen van minstens 6 min op 90–105% FTP.');
  }
  if(e.effortCount.sprintLike>=3&&!signals.includes('substantial-high-zone-time')&&!signals.includes('substantial-moderate-zone-time'))return result('sprint','Sprintprikkels','Minstens drie korte inspanningen op ≥150% FTP, zonder veel andere intensiteit.');
  if(signals.includes('substantial-high-zone-time'))return result('mixed','Gemengde intensieve training','Minstens 12 min in Z5–Z7; geen duidelijke herhaalde VO₂max-structuur.');
  if(sweet&&z.Z4<=a.sweetSpotMinutes&&z.Z5+z.Z6+z.Z7<5)return result('sweetspot','Sweet spot-achtig','Minstens 15 min in de sweet spot-zone.');
  if(z.Z3>=20&&z.Z3>=2*z.Z4&&z.Z5+z.Z6+z.Z7<5)return result('tempo','Tempo-achtig','Minstens 20 min Z3, duidelijk meer dan Z4 en weinig hoge intensiteit.');
  if(signals.includes('substantial-moderate-zone-time')||signals.includes('explosive-efforts-observed'))return result('mixed','Gemengde training','Matige of explosieve prikkels zonder eenduidige intervalstructuur.');
  if((z.Z1+z.Z2)/total>=.8){
    if(z.Z1/total>=.8&&z.Z3+z.Z4+z.Z5+z.Z6+z.Z7<5)return result('recovery','Herstelachtig','Minstens 80% in Z1 en minder dan 5 min boven Z2.');
    return result('endurance','Duurtraining','Minstens 80% in Z1–Z2 zonder duidelijk intensief patroon.');
  }
  return nativeLabels[nativeKey]?native():result('mixed','Gemengde training','Vermogensverdeling zonder eenduidig dominant patroon.');
}

// A missing activity feed is not a zero-load week. Exclude all historical plans,
// and exclude today's planned ride if an actual ride is already present.
export function planWeekProgress({dates,today,actual,planned,target,failed=false}) {
  const relevant=actual.filter(a=>dates.includes(a.date)&&a.date<=today);
  const occupied=new Set(relevant.map(a=>a.date));
  const remaining=planned.filter(s=>dates.includes(s.date)&&s.date>=today&&!occupied.has(s.date));
  const sum=rows=>({total:rows.reduce((n,x)=>n+(Number.isFinite(x)&&x>=0?x:0),0),missing:rows.filter(x=>!Number.isFinite(x)||x<0).length});
  const done=sum(relevant.map(a=>a.trainingLoad)), future=sum(remaining.map(s=>s.load));
  const known=!failed&&!done.missing&&!future.missing;
  const expected=known?done.total+future.total:null;
  return {done,future,expected,delta:expected!==null&&Number.isFinite(target)?target-expected:null,occupied,failed};
}
