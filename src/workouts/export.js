import {PRIVATE_PROTOCOL} from './private-library.js';

export function powerTarget(step){
 return step.percentFtpLow!==undefined&&step.percentFtpHigh!==undefined&&step.percentFtpLow!==step.percentFtpHigh
  ?step.percentFtpLow+'-'+step.percentFtpHigh+'%'
  :step.percentFtp+'%';
}

export function workoutText(workout){
 const imported=workout?.protocol===PRIVATE_PROTOCOL;
 if(workout?.variable||(imported&&workout?.test)||workout?.steps?.some(s=>s.effort==='max'))throw Error('Prestatietest: volg het vrije testprotocol in de planner; automatische export is nog niet gevalideerd.');
 if(!workout?.steps?.length)throw Error('Geen gestructureerde workout.');
 return workout.steps.map(s=>{
  const max=imported?250:200;
  if(!Number.isInteger(s.seconds)||s.seconds<1||!Number.isFinite(s.percentFtp)||s.percentFtp<0||s.percentFtp>max)throw Error('Ongeldige workoutstap.');
  if(imported&&(s.percentFtpLow!==undefined||s.percentFtpHigh!==undefined)&&
   (!Number.isFinite(s.percentFtpLow)||!Number.isFinite(s.percentFtpHigh)||s.percentFtpLow<0||
    s.percentFtpLow>s.percentFtp||s.percentFtpHigh<s.percentFtp||s.percentFtpHigh>max))throw Error('Ongeldige vermogensbandbreedte.');
  return '- '+(s.seconds%60===0?s.seconds/60+'m':s.seconds+'s')+' '+(imported?powerTarget(s):s.percentFtp+'%')+(imported&&s.cadence?' '+s.cadence+'rpm':'');
 }).join('\n');
}
