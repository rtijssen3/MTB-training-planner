import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createMesocycle} from '../../planner-model.js';

test('availability only replans the saved week, including empty weeks and ISO rollover',async({page})=>{
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',async d=>{
    if(d.type()==='confirm'&&d.message().startsWith('Herstel de vorige beschikbaarheid'))return d.accept();
    errors.push(d.message());await d.dismiss();
  });
  await page.clock.setFixedTime(new Date('2026-12-23T12:00:00Z'));
  const mocks={
    'supabase-client.js':'export const supabase={};',
    'availability-service.js':`export async function initializeAvailability(){
      const getSaved=date=>({available_minutes:window.minutes[date]??0,fixed_workout:null});
      return {state:{getSaved,getEffective:getSaved,getPendingCount:()=>0,revision:1}};
    }`,
    'availability-api.js':`export async function saveCalendarChecked(rows){
      if(window.failSave)throw Error('conflict');
      for(const row of rows)window.minutes[row.date]=row.available_minutes;
    }`,
    'intervals-api.js':`export const fetchIntervalsWellness=async()=>[],fetchIntervalsActivities=async()=>{
      if(window.offline)throw Error('offline');return [];
    },testIntervalsConnection=null,exportIntervalsWorkout=null,fetchSkillHistory=null;`
  };
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url()),path=url.pathname.slice(1);
    if(url.hostname!=='planner.test'||!path.match(/^[a-zA-Z0-9_/-]+\.(js|html|css)$/))return route.abort();
    let body=mocks[path]??await readFile(path,'utf8');
    if(path==='index.html')body=body.replace(/<script[^>]*><\/script>/g,'');
    if(path==='planner-app.js')body=body.split('initialize().catch')[0]+
      'export {app,registerListeners,renderTimeline,renderTwoWeeks,storeSessions,sessions};';
    await route.fulfill({body,contentType:path.endsWith('js')?'application/javascript':path.endsWith('css')?'text/css':'text/html'});
  });
  await page.goto('http://planner.test/index.html');
  await page.evaluate(async plan=>{
    window.minutes={'2026-12-29':90,'2026-12-30':60,'2026-12-24':60};
    const p=window.planner=await import('./planner-app.js');
    Object.assign(p.app,{userId:'fixture',plan,activeTab:'plan'});
    for(const id of ['dashboard-section','l39-plan-page'])document.getElementById(id).hidden=false;
    for(const id of ['login-section','l39-dashboard'])document.getElementById(id).hidden=true;
    const ride=(date,manual=false)=>({date,durationMinutes:60,type:'endurance',manual});
    p.storeSessions('2026-12-21',[ride('2026-12-22'),ride('2026-12-24')]);
    p.storeSessions('2026-12-28',[ride('2026-12-29'),ride('2026-12-30',true)],{restDates:['2027-01-01']});
    p.registerListeners();p.renderTimeline();await p.renderTwoWeeks();
  },createMesocycle({start:'2026-12-21',weeks:8,baseLoad:200}));
  await expect(page.locator('.calendar-week').first()).toHaveText('W52');
  await expect(page.locator('.calendar-week').nth(1)).toHaveText('W53');
  await expect(page.locator('.calendar-week').nth(2)).toHaveText('W1');
  await expect(page.locator('.training-week').nth(1)).toHaveText('2');
  await expect(page.locator('.plan-controls #l39-new-plan')).toHaveClass('l39-secondary');
  await expect(page.locator('#l39-propose')).toHaveText('Beide weken plannen');
  await expect(page.locator('.l39-week-footer + .l39-week-days')).toHaveCount(2);
  const read=start=>page.evaluate(d=>window.planner.sessions(d),start);
  const current='2026-12-21',next='2026-12-28',initial=await read(current);
  const submit=async(i,changes)=>{
    await page.locator('.l39-week-card').nth(i).locator('.l39-week-day').first().press('Enter');
    for(const [date,value] of Object.entries(changes))await page.locator('#l39-week-sliders input[type=number][data-date="'+date+'"]').fill(String(value));
    await page.locator('#l39-week-form button[type=submit]').click();
    await page.waitForFunction(()=>!window.planner.app.savingWorkout);
  };
  await submit(1,{'2026-12-29':0,'2026-12-30':15,'2026-12-31':90,'2027-01-01':90});
  expect(await read(current)).toEqual(initial);
  const updated=await read(next);
  expect(updated.map(s=>s.date)).toEqual(['2026-12-30','2026-12-31']);
  expect(updated[0].manual).toBe(true);
  expect(updated[1].durationMinutes).toBeLessThanOrEqual(90);
  await expect(page.locator('#l39-replan-status')).toContainText('Handmatige training');
  const panel=page.locator('.week-changes');
  await panel.locator('summary').click();
  await expect(panel.locator('.change-row')).toHaveCount(2);
  await expect(panel).toContainText('Nog gepland:');
  expect(updated[1].planningReason).toContain('90 min beschikbaar');
  await submit(0,{'2026-12-24':0});
  expect(await read(current)).toEqual(initial.slice(0,1));
  expect(await read(next)).toEqual(updated);
  await panel.getByRole('button',{name:'Ongedaan maken'}).click();
  await expect(page.locator('#l39-replan-status')).toContainText('hersteld');
  expect(await read(current)).toEqual(initial);
  expect(await page.evaluate(()=>window.minutes['2026-12-24'])).toBe(60);
  expect(await read(next)).toEqual(updated);
  await submit(0,{'2026-12-24':0});
  await page.evaluate(()=>window.minutes['2026-12-24']=30);
  await panel.getByRole('button',{name:'Ongedaan maken'}).click();
  await expect(page.locator('#l39-replan-status')).toContainText('Niet hersteld');
  expect(await read(current)).toEqual(initial.slice(0,1));
  await page.evaluate(()=>{window.minutes['2026-12-24']=0;window.offline=true;});
  await submit(0,{'2026-12-24':90});
  await expect(page.locator('#l39-replan-status')).toContainText('niet bijgewerkt');
  expect(await read(current)).toEqual(initial.slice(0,1));
  await page.evaluate(()=>window.failSave=true);
  await submit(1,{'2026-12-31':0});
  await expect(page.locator('#l39-week-modal-status')).toContainText('conflict');
  expect(await read(next)).toEqual(updated);
  expect(errors).toEqual([]);
});
