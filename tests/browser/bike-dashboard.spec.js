import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const mock=await readFile(new URL('./mock-supabase.js',import.meta.url),'utf8');
test.beforeEach(async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-30T20:00:00+01:00'));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.origin!=='http://127.0.0.1:5173')return route.abort();
  if(u.pathname==='/supabase-client.js')return route.fulfill({contentType:'application/javascript',body:mock.replace("if(body.action==='list-activities')","if(['list-activities','list-wellness'].includes(body.action))window.__chartRequests=(window.__chartRequests||[]).concat([body]);if(body.action==='list-activities')")});
  return route.continue();
 });
 await page.addInitScript(()=>{
  const ride=(id,date,load,type='Ride')=>({id,start_date_local:date+'T10:00:00',name:id,type,moving_time:3600,icu_training_load:load});
  window.__testActivities=[ride('ride-a','2026-12-29',40),ride('ride-b','2026-12-29',80,'MountainBikeRide'),ride('Unknown load','2026-12-30',null),ride('Gym','2026-12-28',25,'WeightTraining'),ride('Old ride','2026-10-25',60),ride('Future ride','2027-01-02',99),ride('Historical year','2026-03-10',34)];
  window.__testDetails={'Unknown load':{...window.__testActivities[2],icu_ftp:291}};
  window.__testWellness=[{date:'2026-12-28',ctl:42,atl:55},{date:'2026-12-29',ctl:43,atl:60},{date:'2026-12-30',ctl:44,atl:61}];
  const user='synthetic-test-user';
  localStorage.setItem('mtb-workout-draft:v1:'+user+':2026-12-28',JSON.stringify({version:1,start:'2026-12-28',sessions:[{date:'2026-12-29',type:'endurance',protocol:'classic',durationMinutes:60},{date:'2027-01-02',type:'endurance',protocol:'classic',durationMinutes:60}],crossSessions:[{id:'gym-plan',date:'2026-12-28',sport:'strength',durationMinutes:60,load:20},{id:'gym-next',date:'2027-01-01',sport:'strength',durationMinutes:45,load:20}]}));
  sessionStorage.setItem('fake-strength',JSON.stringify([{id:'Gym',type:'WeightTraining',start_date_local:'2026-12-28T10:00:00',name:'Gym',moving_time:3600,strength:{exercises:[{name:'Bench',muscles:['chest'],sets:[{type:'normal',reps:10,kg:50}]}]}}]));
 });
 await page.goto('/');await page.locator('#email').fill('test@example.invalid');await page.locator('#password').fill('test-password');await page.locator('#login-form button').click();await expect(page.locator('#l39-dashboard-body')).toBeVisible();
});
test('historical chart uses actual independent ride bars, native CTL/ATL and bounded ranges',async({page})=>{
 await expect(page.locator('.l39-tabs .l39-tab span')).toHaveText(['Fiets','Kracht','Kalender','Plan overview']);
 await expect(page.locator('#l39-ctl')).toHaveText('44,0');await expect(page.locator('#l39-atl')).toHaveText('61,0');await expect(page.locator('#l39-bike-ftp')).toHaveText('291 W');
 const chart=page.locator('#l39-bike-history');await expect(chart.locator('.bike-history-bar')).toHaveCount(3);
 await expect(chart.locator('.bike-history-bar[data-activity-id="ride-a"]')).toHaveAttribute('data-tss','40');
 const heights=await chart.locator('.bike-history-bar').evaluateAll(nodes=>Object.fromEntries(nodes.map(n=>[n.dataset.activityId,Number(n.getAttribute('height'))])));
 expect(heights['ride-b']/heights['ride-a']).toBeCloseTo(2,5);
 await expect(chart.locator('.bike-chart-notes')).toContainText('1 rit(ten) zonder bekende TSS');
 await expect(chart.locator('.bike-history-line.ctl')).toBeVisible();await expect(chart.locator('.bike-history-line.atl')).toBeVisible();
 await expect(page.locator('#l39-dashboard')).not.toContainText('Komende trainingen');
 await chart.locator('[data-activity-id=ride-b]').click();await expect(page.locator('#l39-activity-title')).toHaveText('ride-b');await expect(page.locator('#l39-activity-dialog')).toBeVisible();
 await page.locator('#l39-activity-dialog [data-action=close-dialog]').first().click();
 await page.locator('[data-history-days="30"]').click();await expect(chart.locator('.bike-history-bar')).toHaveCount(2);
 await page.locator('[data-history-days="365"]').click();await expect(chart.locator('.bike-history-bar')).toHaveCount(4);await expect(chart.locator('[data-activity-id="Historical year"]')).toHaveCount(1);
 const requests=await page.evaluate(()=>window.__chartRequests);
 expect(requests.every(r=>(Date.parse(r.newest)-Date.parse(r.oldest))/86400000<31)).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1)).toBe(true);
});
test('calendar contains all seven days of W53 across New Year, deduplicates strength and preserves selection',async({page})=>{
 await page.locator('[data-tab=calendar]').click();const list=page.locator('#l39-calendar-week-list');
 await expect(list.locator('h2')).toContainText('Week 53');await expect(list.locator('.l39-calendar-day-group')).toHaveCount(7);
 await expect(list.locator('[data-activity-id=Gym]')).toBeVisible();await expect(list.locator('[data-activity-id=Gym]')).toContainText('1 set');
 await expect(list.locator('.l39-calendar-entry.done.sport-strength')).toHaveCount(1);
 await expect(list.locator('.l39-calendar-entry.planned.sport-strength')).toHaveCount(1);
 await expect(list.locator('[data-day="2027-01-02"] .l39-calendar-entry.planned.sport-bike')).toBeVisible();
 await expect(list.locator('.l39-calendar-entry.done.sport-bike')).toHaveCount(3);
 await expect(page.locator('#l39-calendar-done')).toHaveText('120 + ?');
 const mobile=await page.locator('#l39-mobile-calendar').isVisible();
 const select=page.locator(mobile?'#l39-mobile-calendar .l39-mobile-day[data-date="2026-12-23"]':'#l39-calendar-grid .l39-calendar-select[data-date="2026-12-23"]');
 await select.click();await expect(list.locator('h2')).toContainText('Week 52');await expect(list.locator('.l39-calendar-day-group')).toHaveCount(7);await expect(list.locator('[data-activity-id=Gym]')).toHaveCount(0);
 await page.locator('#l39-month-today').click();await expect(list.locator('h2')).toContainText('Week 53');await expect(list.locator('[data-activity-id=Gym]')).toBeVisible();
});
