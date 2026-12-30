import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const mock=await readFile(new URL('./mock-supabase.js',import.meta.url),'utf8');
test.beforeEach(async({page})=>{
 await page.clock.setFixedTime(new Date('2026-11-25T12:00:00+01:00'));
 await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!=='http://127.0.0.1:5173')return route.abort();if(u.pathname==='/supabase-client.js')return route.fulfill({contentType:'application/javascript',body:mock});return route.continue();});
 page.on('dialog',d=>d.accept());
});
async function login(page){
 await page.goto('/');
 await page.locator('#email').fill('test@example.invalid');
 await page.locator('#password').fill('test-password');
 await page.locator('#login-form button').click();
 await expect(page.locator('#l39-dashboard-body')).toBeVisible();
}
async function plan(page){
 await page.locator('[data-tab=plan]').click();
 await page.locator('#l39-new-plan').click();
 await page.locator('#l39-plan-base').fill('300');
 await page.locator('#l39-plan-weeks').fill('12');
 await page.locator('#l39-plan-dialog button[type=submit]').click();
 await expect(page.locator('.l39-timeline-week')).toHaveCount(12);
 await page.locator('#l39-plan-save').click();
 await expect(page.locator('.l39-week-card')).toHaveCount(2);
}
test('login, immediate discipline response, saved plan, reload and logout',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await login(page);await plan(page);
 await page.locator('#l39-edit-plan').click();
 const scores=await page.locator('#l39-skill-priorities [role=meter]').evaluateAll(es=>es.map(e=>Number(e.getAttribute('aria-valuenow'))));
 await page.locator('#l39-discipline').selectOption('gravel');
 await expect.poll(()=>page.locator('#l39-skill-priorities [role=meter]').evaluateAll(es=>es.map(e=>Number(e.getAttribute('aria-valuenow'))))).not.toEqual(scores);
 await page.locator('#l39-plan-dialog button[type=submit]').click();
 await page.locator('#l39-plan-save').click();
 await page.reload();
 await expect(page.locator('#l39-discipline')).toHaveValue('gravel');
 await expect(page.locator('.l39-timeline-week')).toHaveCount(12);
 await page.locator('#logout-button').click();
 await expect(page.locator('#login-section')).toBeVisible();
 expect(errors).toEqual([]);
});
test('proposal retains fixed group, includes estimated TSS, and manual zero-day override works',async({page})=>{
 await login(page);await plan(page);
 await page.locator('#l39-propose').click();
 await expect(page.locator('#l39-plan-status')).toContainText('trainingen voorgesteld');
 const group=page.locator('.l39-week-card').first().locator('button[data-date="2026-11-29"]');
 await expect(group).toContainText('Groepsrit');
 await expect(page.locator('.l39-week-load-summary strong').first()).toHaveText(/^Verwacht totaal: \d+ TSS$/);
 await expect(page.locator('.l39-week-card').first().locator('.l39-session-load').first()).toContainText('TSS');
 await page.locator('.l39-week-card').first().locator('button[data-date="2026-11-27"]').click();
 await expect(page.locator('#l39-workout-dialog')).toBeVisible();
 await page.locator('#l39-workout-type').selectOption('endurance');
 await page.locator('#l39-workout-duration').fill('60');
 await expect(page.locator('#l39-workout-override')).toBeHidden();
 await page.locator('#l39-workout-form button[type=submit]').click();
 await expect(page.locator('#l39-workout-dialog')).not.toBeVisible();
 await expect(page.locator('.l39-week-card').first().locator('button[data-date="2026-11-27"]')).toContainText('Duur Z2');
 await expect(page.locator('.l39-week-day').filter({has:page.locator('button[data-date="2026-11-27"]')}).locator('.minutes')).toHaveText('1u 00m');
 await expect.poll(()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('fake-availability-overrides')||'[]').find(([d])=>d==='2026-11-27')?.[1].available_minutes)).toBe(60);
 await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('handmatig aangepaste dag(en) behouden');
 await expect(page.locator('.l39-week-card').first().locator('button[data-date="2026-11-27"]')).toContainText('Duur Z2');
 await page.reload();await expect(page.locator('.l39-week-card')).toHaveCount(2);
 await page.locator('.l39-week-card').first().locator('button[data-date="2026-11-27"]').click();await expect(page.locator('#l39-workout-duration')).toHaveValue('60');await page.locator('#l39-workout-dialog [data-action=close-dialog]').first().click();
 await page.locator('[data-tab=calendar]').click();
 await expect(page.locator('#l39-calendar-grid')).not.toBeEmpty();
 if(await page.locator('#l39-mobile-calendar').isVisible()){await expect(page.locator('#l39-mobile-calendar .l39-mobile-legend.status')).toContainText('Gepland');await page.locator('#l39-mobile-calendar .l39-mobile-day[data-date="2026-11-29"]').first().click();await expect(page.locator('.l39-mobile-details')).toContainText('Groepsrit');expect(await page.locator('.l39-calendar-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);}else await expect(page.locator('.l39-week-summary-head')).toBeVisible();
});
test('theme survives reload and cloud sync uses mock only',async({page})=>{
 await login(page);await plan(page);
 const before=await page.locator('html').getAttribute('data-theme');
 await page.locator('#theme-toggle').click();
 const after=await page.locator('html').getAttribute('data-theme');expect(after).not.toBe(before);
 await page.locator('#l39-settings-link').click();
 await page.locator('#l39-cloud-sync').click();
 await expect(page.locator('#l39-cloud-status')).toHaveText('Cloudopslag bevestigd.');
 await page.locator('#l39-test-connection').click();
 await expect(page.locator('#l39-connection-status')).toHaveText('Intervals.icu werkt.');
 await page.reload();
 await expect(page.locator('html')).toHaveAttribute('data-theme',after);
});

test('a second automatic save during cloud upload is not lost',async({page})=>{
 await login(page);await plan(page);
 await page.locator('#l39-settings-link').click();
 await page.locator('#l39-cloud-enabled').check();
 await page.locator('[data-tab=plan]').click();
 await page.locator('#l39-edit-plan').click();await page.locator('#l39-discipline').selectOption('road');await page.locator('#l39-plan-dialog button[type=submit]').click();
 await page.locator('#l39-plan-save').click();
 await page.locator('#l39-edit-plan').click();await page.locator('#l39-discipline').selectOption('gravel');await page.locator('#l39-plan-dialog button[type=submit]').click();
 await page.locator('#l39-plan-save').click();
 await expect.poll(()=>page.evaluate(()=>window.__testCloudSnapshot?.plan?.discipline)).toBe('gravel');
 await page.locator('#l39-settings-link').click();
 await expect(page.locator('#l39-cloud-status')).toHaveText('Cloudopslag bevestigd.');
});

test('new browser storage restores cloud plan automatically at login',async({page})=>{
 await login(page);await plan(page);await page.locator('#l39-settings-link').click();await page.locator('#l39-cloud-sync').click();await expect(page.locator('#l39-cloud-status')).toHaveText('Cloudopslag bevestigd.');
 await page.locator('#logout-button').click();await page.evaluate(()=>localStorage.clear());await page.reload();await login(page);
 await page.locator('[data-tab=plan]').click();await expect(page.locator('.l39-timeline-week')).toHaveCount(12);
});

test('today completed ride replaces scheduled calendar entry and evaluation persists',async({page})=>{
 await login(page);await plan(page);
 await page.locator('.l39-week-card').first().locator('button[data-date="2026-11-25"]').click();
 await page.locator('#l39-workout-type').selectOption('threshold');await page.locator('#l39-workout-template').selectOption('threshold-8-v1');await page.locator('#l39-workout-duration').fill('60');await page.locator('#l39-workout-level').selectOption('1');await page.locator('#l39-workout-form button[type=submit]').click();
 await expect(page.locator('#l39-workout-dialog')).not.toBeVisible();await page.locator('[data-tab=calendar]').click();
 const list=page.locator('#l39-calendar-week-list');
 await expect(list.locator('button[data-date="2026-11-25"].planned')).toHaveCount(1);
 await page.evaluate(()=>sessionStorage.setItem('fake-activities',JSON.stringify([{id:'ride-today',start_date_local:'2026-11-25T10:00:00',name:'Threshold test',type:'Ride',moving_time:3780,icu_training_load:79}])));
 await page.locator('[data-tab=dashboard]').click();await page.locator('#l39-dashboard-refresh').click();await expect(page.locator('#l39-week-done')).toHaveText('79');
 await page.locator('[data-tab=calendar]').click();await expect(list.locator('button[data-activity-id="ride-today"]')).toBeVisible();await expect(list.locator('button[data-date="2026-11-25"].planned')).toHaveCount(0);
 await list.locator('button[data-activity-id="ride-today"]').click();
 const card=page.locator('#l39-activity-details .l39-completed-card');await expect(card).toContainText('Threshold test');await expect(card).toContainText('79');await expect(card.locator('.l39-evaluation-table')).toBeHidden();
 await card.getByRole('button',{name:/Evalueer workout/}).click();await card.getByLabel('Te zwaar',{exact:true}).check();await card.getByRole('button',{name:'Evaluatie bewaren'}).click();await expect(card).toContainText('Evaluatie bewaard');
 await page.reload();await list.locator('button[data-activity-id="ride-today"]').click();await card.locator('.l39-completed-top').click();await expect(card.locator('.l39-completed-expanded')).toContainText('Beoordeling: Te zwaar');
 await page.locator('#l39-activity-dialog [data-action=close-dialog]').first().click();await page.locator('[data-tab=plan]').click();await page.locator('#l39-feedback-details summary').click();await page.locator('#l39-analyze-feedback').click();await expect(page.locator('#l39-feedback-list')).toContainText('Laatste sessie als te zwaar beoordeeld');
});
test('multiple rides do not falsely map to planned intervals',async({page})=>{
 await login(page);await plan(page);await page.locator('.l39-week-card').first().locator('button[data-date="2026-11-25"]').click();await page.locator('#l39-workout-type').selectOption('endurance');await page.locator('#l39-workout-form button[type=submit]').click();await expect(page.locator('#l39-workout-dialog')).not.toBeVisible();
 await page.evaluate(()=>window.__testActivities=[{id:'a',start_date_local:'2026-11-25T08:00:00',name:'Ride A',type:'Ride',moving_time:3600,icu_training_load:40},{id:'b',start_date_local:'2026-11-25T10:00:00',name:'Ride B',type:'Ride',moving_time:3600,icu_training_load:40}]);await page.locator('[data-tab=calendar]').click();
 const list=page.locator('#l39-calendar-week-list');await expect(list.locator('.l39-calendar-entry.done.sport-bike')).toHaveCount(2);await expect(list.locator('.l39-calendar-entry.planned[data-date="2026-11-25"]')).toHaveCount(1);
 await list.locator('[data-activity-id="a"]').click();const card=page.locator('#l39-activity-details .l39-completed-card');await card.getByRole('button',{name:/Evalueer workout/}).click();await expect(card).toContainText('Geen niveauadvies mogelijk');await expect(card.getByRole('button',{name:'Evaluatie bewaren'})).toHaveCount(0);
});

test('five skills, paired bars, performance profile and legacy discipline migration',async({page})=>{
 await login(page);await plan(page);
 await expect(page.locator('#l39-discipline option')).toHaveCount(3);
 await expect(page.locator('#l39-skill-priorities .goal [role=meter]')).toHaveCount(5);
 await page.evaluate(()=>{window.__testSkillRecords=[{date:'2026-11-20',watts:{5:900,15:750,30:550,60:450,300:320,1200:270},weight:75,duration:8000,powerMeter:true,hr:130,ftp:280,avgPower:180,np:184,decoupling:4},{date:'2026-11-10',duration:8000,powerMeter:true,hr:130,ftp:280,avgPower:180,np:183,decoupling:5},{date:'2026-06-01',watts:{5:1000,15:800,30:600,60:500,300:340,1200:290},weight:75}];});
 await page.locator('#l39-edit-plan').click();await page.locator('#l39-analyze-limiters').click();await expect(page.locator('#l39-skill-priorities .current [role=meter]')).toHaveCount(5);await expect(page.locator('#l39-skill-priorities')).toContainText('decoupling');
 await page.locator('#l39-plan-dialog button[type=submit]').click();await page.locator('#l39-plan-save').click();await page.reload();await expect(page.locator('#l39-skill-priorities .current [role=meter]')).toHaveCount(5);
 await page.evaluate(()=>{const k='mtb-mesocycle:v2:synthetic-test-user',p=JSON.parse(localStorage.getItem(k));p.discipline='xcm';p.limiter='force';localStorage.setItem(k,JSON.stringify(p));});await page.reload();await expect(page.locator('#l39-discipline')).toHaveValue('gravel');await expect(page.locator('#l39-limiter')).toHaveValue('auto');
});

test('day cards edit only their own week and deleting a workout resets availability and allows replanning',async({page})=>{await login(page);await plan(page);await expect(page.locator('.l39-week-edit')).toHaveCount(0);await page.locator('.l39-week-card').nth(1).locator('.l39-week-day .minutes').first().click();await expect(page.locator('#l39-week-dialog')).toBeVisible();await expect(page.locator('#l39-week-sliders input[type=range]')).toHaveCount(7);await expect(page.locator('#l39-week-dialog-title')).toContainText('Week 49');await page.locator('#l39-week-sliders input[type=number][data-date="2026-12-01"]').fill('105');await page.locator('#l39-week-form button[type=submit]').click();await expect(page.locator('#l39-week-dialog')).toBeHidden();await expect.poll(()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('fake-availability-overrides')||'[]').find(([d])=>d==='2026-12-01')?.[1].available_minutes)).toBe(105);const workout=page.locator('button[data-date="2026-11-27"]').last();await workout.click();await page.locator('#l39-workout-type').selectOption('endurance');await page.locator('#l39-workout-duration').fill('60');await page.locator('#l39-workout-form button[type=submit]').click();await expect(page.locator('#l39-workout-dialog')).not.toBeVisible();await workout.click();await page.locator('#l39-delete-workout').click();await expect(workout).toContainText('+ Training');await expect(page.locator('.l39-week-day').filter({has:workout}).locator('.minutes')).toHaveText('0m');await expect.poll(()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('fake-availability-overrides')||'[]').find(([d])=>d==='2026-11-27')?.[1].available_minutes)).toBe(0);await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('mtb-workout-draft:v1:synthetic-test-user:2026-11-23')).manualRestDates||[])).not.toContain('2026-11-27');await page.locator('.l39-week-day').filter({has:workout}).locator('.minutes').click();await page.locator('#l39-week-sliders input[type=number][data-date="2026-11-27"]').fill('90');await page.locator('#l39-week-form button[type=submit]').click();await expect(page.locator('.l39-week-day').filter({has:workout}).locator('.minutes')).toHaveText('1u 30m');await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('trainingen voorgesteld');await page.locator('[data-tab=calendar]').click();const coords=await page.locator('.l39-month-nav').evaluate(el=>Array.from(el.children).map(c=>c.getBoundingClientRect().top+c.getBoundingClientRect().height/2));expect(Math.max(...coords)-Math.min(...coords)).toBeLessThan(3);});

test('mixed workout recipe, exact duration and test alternatives',async({page})=>{await login(page);await plan(page);const day=page.locator('.l39-week-card').first().locator('button[data-date="2026-11-27"]');await day.click();await page.locator('#l39-workout-type').selectOption('sweetspot');await page.locator('#l39-workout-template').selectOption('sprint-sweetspot-v1');await page.locator('#l39-workout-duration').fill('75');await expect(page.locator('#l39-workout-steps')).toContainText('150% FTP');await expect(page.locator('#l39-workout-steps')).toContainText('90% FTP');await page.locator('#l39-workout-form button[type=submit]').click();await expect(day).toContainText('Sprint Building Sweetspot');await day.click();await expect(page.locator('#l39-workout-template')).toHaveValue('sprint-sweetspot-v1');await page.locator('#l39-workout-type').selectOption('test');await expect(page.locator('#l39-workout-template option')).toHaveCount(6);await page.locator('#l39-workout-template').selectOption('test-ftp20-v1');await expect(page.locator('#l39-workout-steps')).toContainText('Maximaal');await expect(page.locator('#l39-export-workout')).toBeDisabled();await expect(page.locator('#l39-workout-duration')).toHaveValue('75');await page.locator('#l39-workout-dialog [data-action=close-dialog]').first().click();});

test('completed FTP test shows observed result only after expansion',async({page})=>{await login(page);await plan(page);await page.locator('.l39-week-card').first().locator('button[data-date="2026-11-25"]').click();await page.locator('#l39-workout-type').selectOption('test');await page.locator('#l39-workout-template').selectOption('test-ftp20-v1');await page.locator('#l39-workout-form button[type=submit]').click();await expect(page.locator('#l39-workout-dialog')).not.toBeVisible();await page.evaluate(()=>{window.__testActivities=[{id:'ftp-test',start_date_local:'2026-11-25T10:00:00',name:'FTP-test',type:'Ride',moving_time:4500,icu_training_load:80}];window.__testSkillRecords=[{date:'2026-11-25',powerMeter:true,watts:{1200:300}}];});await page.locator('[data-tab=calendar]').click();await page.locator('#l39-calendar-week-list [data-activity-id=ftp-test]').click();const card=page.locator('#l39-activity-details .l39-completed-card');await expect(card.locator('.l39-completed-expanded')).toBeHidden();await card.locator('.l39-completed-top').click();await expect(card).toContainText('FTP-indicatie (95%)');await expect(card).toContainText('285 W');await expect(card).toContainText('Geen automatische FTP-wijziging');});

test('changing recipe level automatically fits duration and keeps sweetspot before sprints',async({page})=>{await login(page);await plan(page);await page.locator('.l39-week-card').first().locator('button[data-date="2026-11-27"]').click();await page.locator('#l39-workout-type').selectOption('sweetspot');await page.locator('#l39-workout-template').selectOption('sprint-sweetspot-v1');await page.locator('#l39-workout-level').selectOption('1');await expect(page.locator('#l39-workout-duration')).toHaveValue('75');for(const [level,duration,sprints] of [['1','75',4],['2','75',5],['3','90',6]]){await page.locator('#l39-workout-level').selectOption(level);await expect(page.locator('#l39-workout-duration')).toHaveValue(duration);await expect(page.locator('#l39-workout-chart .bar-slot').first()).toBeVisible();const rows=await page.locator('#l39-workout-steps .l39-workout-step').allTextContents();const tempo=rows.map((r,i)=>r.startsWith('Sweet Spot')?i:-1).filter(i=>i>=0),sprint=rows.map((r,i)=>/Sprint \d+\//.test(r)?i:-1).filter(i=>i>=0);expect(tempo).toHaveLength(2);expect(sprint).toHaveLength(sprints);expect(tempo[1]).toBeLessThan(sprint[0]);await expect(page.locator('#l39-workout-tss')).not.toHaveText('—');}await expect(page.locator('#l39-workout-override')).toBeHidden();await page.locator('#l39-workout-form button[type=submit]').click();await expect(page.locator('#l39-workout-dialog')).toBeHidden();});

test('both weeks follow mesocycle instead of historical cap and display forecast',async({page})=>{await login(page);await plan(page);await page.evaluate(()=>{window.__testActivities=['2026-10-27','2026-11-03','2026-11-10','2026-11-17'].map((date,i)=>({id:'hist-'+i,start_date_local:date+'T10:00:00',name:'Ride',type:'Ride',moving_time:7200,icu_training_load:130}));});await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('Week 49:');await expect(page.locator('#l39-plan-status')).toContainText('automatisch restbudget');await expect(page.locator('#l39-plan-status')).toContainText('315 TSS automatisch restbudget');await expect(page.locator('#l39-fitness-forecast svg polyline')).toHaveCount(3);await expect(page.locator('#l39-fitness-forecast [data-series=ctl]')).toHaveAttribute('stroke','#4285df');const week=page.locator('.l39-week-card').nth(1);await expect(week.locator('button[data-date="2026-12-06"]')).toContainText('Groepsrit');await expect.poll(()=>week.locator('.l39-session-load').count()).toBeGreaterThan(1);});

test('fatigue forecast protects fixed group, removes hard additions and uses fallback if data absent',async({page})=>{await login(page);await plan(page);await page.evaluate(()=>{window.__testWellness=[{date:'2026-11-24',ctl:25,atl:80}];});await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('Fitness/Fatigue-prognose');await expect(page.locator('#l39-fitness-forecast svg polyline')).toHaveCount(3);await expect(page.locator('.l39-week-card').first().locator('button[data-date="2026-11-29"]')).toContainText('Groepsrit');await page.evaluate(()=>{window.__testWellness=[];});await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('Geen betrouwbare actuele Fitness/Fatigue');await expect(page.locator('#l39-fitness-forecast')).toContainText('Geen betrouwbare voorspelling');});

test('simplified editor shows only meaningful choices and preserves a saved legacy workout',async({page})=>{await login(page);await plan(page);await page.evaluate(()=>{const key='mtb-workout-draft:v1:synthetic-test-user:2026-11-23';localStorage.setItem(key,JSON.stringify({version:1,start:'2026-11-23',sessions:[{date:'2026-11-27',type:'vo2max',group:false,durationMinutes:60,protocol:'classic',level:3,prescribedPhase:'Opbouw',manual:true}]}));});await page.reload();const day=page.locator('.l39-week-card').first().locator('button[data-date="2026-11-27"]');await day.click();await expect(page.locator('#l39-workout-protocol')).toHaveCount(0);await expect(page.locator('#l39-workout-template')).toHaveValue('saved-legacy');await expect(page.locator('#l39-workout-level-field')).toBeHidden();const before=await page.locator('#l39-workout-steps').innerText();await page.locator('#l39-workout-form button[type=submit]').click();await expect(page.locator('#l39-workout-dialog')).toBeHidden();await day.click();await expect.poll(()=>page.locator('#l39-workout-steps').innerText()).toBe(before);await expect(page.locator('#l39-workout-level-field')).toBeHidden();await page.locator('#l39-workout-template').selectOption('vo2-3-v1');await expect(page.locator('#l39-workout-level-field')).toBeVisible();const profiles=[];for(const n of ['1','2','3']){await page.locator('#l39-workout-level').selectOption(n);profiles.push(await page.locator('#l39-workout-steps').innerText());await expect(page.locator('#l39-workout-tss')).not.toHaveText('—');}expect(new Set(profiles).size).toBe(3);await page.locator('#l39-workout-type').selectOption('endurance');await expect(page.locator('#l39-workout-template')).toHaveValue('steady-aerobic-v1');await expect(page.locator('#l39-workout-level-field')).toBeHidden();await page.locator('#l39-workout-type').selectOption('group');await expect(page.locator('#l39-workout-template-field')).toBeHidden();await expect(page.locator('#l39-workout-level-field')).toBeHidden();await page.locator('#l39-workout-type').selectOption('test');await expect(page.locator('#l39-workout-level-field')).toBeHidden();await expect(page.locator('#l39-workout-template option')).toHaveCount(6);await page.locator('#l39-workout-type').selectOption('rest');await expect(page.locator('#l39-workout-duration-field')).toBeHidden();});

test('strategy modal buffers edits, shows help and commits only on explicit save',async({page})=>{await login(page);await plan(page);const stored=()=>page.evaluate(()=>localStorage.getItem('mtb-mesocycle:v2:synthetic-test-user'));const before=await stored();await expect(page.locator('#l39-plan-dialog')).toBeHidden();await expect(page.locator('#l39-feedback-details')).not.toHaveAttribute('open','');await page.locator('#l39-edit-plan').click();await page.getByRole('button',{name:'Uitleg herstelreductie'}).click();await expect(page.locator('#l39-help-reduction')).toContainText('210 TSS');await expect(page.locator('#l39-help-reduction')).toBeVisible();await page.getByRole('button',{name:'Uitleg herstelreductie'}).click();await expect(page.locator('#l39-help-reduction')).toBeHidden();await page.getByRole('button',{name:'Uitleg plateau'}).click();await expect(page.locator('#l39-help-plateau')).toBeVisible();await page.locator('#l39-plan-base').fill('400');await page.locator('#l39-discipline').selectOption('gravel');await page.locator('#l39-plan-dialog [data-action=close-dialog]').last().click();expect(await stored()).toBe(before);await page.locator('#l39-edit-plan').click();await expect(page.locator('#l39-plan-base')).toHaveValue('300');await expect(page.locator('#l39-discipline')).toHaveValue('xco');await page.locator('#l39-discipline').selectOption('road');await page.locator('#l39-plan-dialog button[type=submit]').click();await expect(page.locator('#l39-plan-dialog')).toBeHidden();await expect(page.locator('#l39-plan-draft-actions')).toBeVisible();expect(await stored()).toBe(before);await page.locator('#l39-plan-save').click();const after=JSON.parse(await stored());expect(after.discipline).toBe('road');expect(after.weeks).toEqual(JSON.parse(before).weeks);await page.locator('#l39-new-plan').click();await expect(page.locator('#l39-plan-base')).toHaveValue('');await page.locator('#l39-plan-base').fill('250');await page.locator('#l39-plan-dialog button[type=submit]').click();await expect(page.locator('#l39-plan-draft-actions')).toBeVisible();await page.locator('#l39-plan-discard').click();expect(JSON.parse(await stored())).toEqual(after);await expect(page.locator('#l39-active-plan-meta')).toContainText('Wegwielrennen');await page.locator('#l39-feedback-details summary').click();await expect(page.locator('#l39-analyze-feedback')).toBeVisible();});
test('compact workout metrics retain the full detailed interval table',async({page})=>{await login(page);await plan(page);await page.locator('.l39-week-card').first().locator('button[data-date="2026-11-27"]').click();await page.locator('#l39-workout-type').selectOption('vo2max');await page.locator('#l39-workout-template').selectOption('vo2-3-v1');await expect(page.locator('#l39-workout-tss')).toBeVisible();await expect(page.locator('#l39-workout-hard')).toBeVisible();await expect(page.locator('#l39-workout-chart .bar-slot').first()).toBeVisible();await expect(page.locator('#l39-workout-steps')).toContainText('115% FTP');const info=await page.locator('.l39-workout-metrics').evaluate(el=>({height:el.getBoundingClientRect().height,display:getComputedStyle(el).display}));expect(info.display).toBe('flex');expect(info.height).toBeLessThan(45);if(await page.locator('#l39-workout-dialog').evaluate(el=>innerWidth<=780)){const box=await page.locator('#l39-workout-chart').boundingBox(),dialog=await page.locator('#l39-workout-dialog').boundingBox();expect(box.y+box.height).toBeLessThanOrEqual(dialog.y+dialog.height+1);}});

test('calendar retains original weekly summary column on desktop and dots on phone',async({page})=>{await login(page);await plan(page);await page.locator('[data-tab=calendar]').click();await expect(page.locator('#l39-calendar-grid .l39-week-meta').first()).toContainText('Uitgevoerd:');for(const width of [1280,768,390]){await page.setViewportSize({width,height:850});if(width>600){await expect(page.locator('.l39-week-summary-head')).toBeVisible();await expect(page.locator('#l39-mobile-calendar')).toBeHidden();await expect(page.locator('.l39-cal-row').first().locator(':scope > div')).toHaveCount(8);await expect(page.locator('.l39-week-meta').filter({hasText:'W48'})).toContainText('Doel: 300');}else{await expect(page.locator('#l39-mobile-calendar')).toBeVisible();await expect(page.locator('.l39-week-summary-head')).toBeHidden();}}});

test('month navigation buttons stay compact and month remains visible',async({page})=>{await login(page);await page.locator('[data-tab=calendar]').click();for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:850});const nav=page.locator('.l39-month-nav');await expect(nav).toBeVisible();const geometry=await nav.evaluate(el=>{const [a,b,c]=Array.from(el.children).map(x=>x.getBoundingClientRect());return {widths:[a.width,c.width],centers:[a,b,c].map(x=>x.top+x.height/2),fits:a.left>=0&&c.right<=innerWidth+1,monthFits:el.children[1].scrollWidth<=el.children[1].clientWidth+1}});expect(geometry.widths).toEqual([40,40]);expect(Math.max(...geometry.centers)-Math.min(...geometry.centers)).toBeLessThan(3);expect(geometry.fits).toBe(true);expect(geometry.monthFits).toBe(true);}const title=page.locator('#l39-month-title'),before=await title.innerText();await page.locator('#l39-month-next').click();await expect(title).not.toHaveText(before,{useInnerText:true});await page.locator('#l39-month-prev').click();await expect(title).toHaveText(before,{useInnerText:true});});

test('Sunday VO2 replacement and deletion cannot resurrect standard group ride in calendar or reload',async({page})=>{await login(page);await plan(page);const date='2026-11-29',day=page.locator('.l39-week-card').first().locator('button[data-date="'+date+'"]');await expect(day).toContainText('Groepsrit');await day.click();await page.locator('#l39-workout-type').selectOption('vo2max');await page.locator('#l39-workout-duration').fill('60');await page.locator('#l39-workout-form button[type=submit]').click();await expect(day).toContainText('VO₂max');await day.click();await page.locator('#l39-delete-workout').click();await expect(day).toContainText('+ Training');await expect.poll(()=>page.evaluate(d=>JSON.parse(sessionStorage.getItem('fake-availability-overrides')||'[]').find(([k])=>k===d)?.[1],date)).toMatchObject({available_minutes:0,fixed_workout:''});await page.locator('[data-tab=calendar]').click();await expect(page.locator('#l39-calendar-week-list')).toBeVisible();await expect(page.locator('#l39-calendar-week-list .l39-calendar-entry[data-date="'+date+'"]')).toHaveCount(0);await page.reload();await expect(page.locator('#l39-calendar-week-list')).toBeVisible();await expect(page.locator('#l39-calendar-week-list .l39-calendar-entry[data-date="'+date+'"]')).toHaveCount(0);});

test('repeated proposal preserves Wednesday duration after moving another day',async({page})=>{await login(page);await page.evaluate(()=>sessionStorage.setItem('fake-availability-overrides',JSON.stringify(['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06'].map((date,i)=>[date,{date,available_minutes:[0,60,150,0,0,0,150][i],fixed_workout:i===6?'Groepsrit':null}]))));await page.reload();await expect(page.locator('#l39-dashboard-body')).toBeVisible();await page.evaluate(()=>{window.__testWellness=[];localStorage.setItem('mtb-group-intensity:synthetic-test-user','easy');});await plan(page);await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('trainingen voorgesteld');const wed=page.locator('.l39-week-card').nth(1).locator('button[data-date="2026-12-02"]');await expect(wed.locator('.l39-session-load')).toContainText(/2u (00|15|30)m/);await page.locator('.l39-week-card').nth(1).locator('.l39-week-day .minutes').first().click();await page.locator('#l39-week-sliders input[type=number][data-date="2026-12-01"]').fill('0');await page.locator('#l39-week-sliders input[type=number][data-date="2026-11-30"]').fill('60');await page.locator('#l39-week-form button[type=submit]').click();await expect(page.locator('#l39-week-dialog')).toBeHidden();await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('trainingen voorgesteld');await expect(wed.locator('.l39-session-load')).toContainText(/2u (00|15|30)m/);});

test('v1.4 optimizer shows motivation, preserves identical proposal and short quality slots',async({page})=>{await login(page);await plan(page);await page.evaluate(()=>{window.__testWellness=[];localStorage.setItem('mtb-group-intensity:synthetic-test-user','easy');});await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('complete weekalternatieven vergeleken');const card=page.locator('.l39-week-card').nth(1);const selected=card.locator('button[aria-description]').first();await expect(selected).toBeVisible();const before=await card.locator('button[data-date]').allTextContents();await selected.click();await expect(page.locator('#l39-planning-reason')).toBeVisible();await page.locator('#l39-workout-dialog [data-action=close-dialog]').first().click();await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('complete weekalternatieven vergeleken');await expect.poll(()=>card.locator('button[data-date]').allTextContents()).toEqual(before);});

test('v1.5 two supplemental sessions alongside a bike workout persist through replanning and calendar',async({page})=>{await login(page);await plan(page);const card=page.locator('.l39-week-card').first(),d='2026-11-27';await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('trainingen voorgesteld');const day=card.locator('.l39-week-day').filter({has:page.locator('button[data-date="'+d+'"]')});const before=await day.locator('.minutes').innerText();await day.locator('[data-action=cross-add]').click();await expect(page.locator('#l39-cross-load')).toHaveValue('23');await page.locator('#l39-cross-form button[type=submit]').click();await expect(day.locator('.l39-cross-chip')).toHaveCount(1);await day.locator('[data-action=cross-add]').click();await page.locator('#l39-cross-sport').selectOption('strength');await expect(page.locator('#l39-cross-load')).toHaveValue('20');await page.locator('#l39-cross-form button[type=submit]').click();await expect(day.locator('.l39-cross-chip')).toHaveCount(2);await expect(day.locator('.minutes')).toHaveText(before);await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('trainingen voorgesteld');await expect(day.locator('.l39-cross-chip')).toHaveCount(2);await page.reload();await expect(day.locator('.l39-cross-chip')).toHaveCount(2);await page.locator('[data-tab=calendar]').click();await page.locator('.l39-calendar-sport-summary summary').click();await expect(page.locator('#l39-cross-dashboard .l39-sport-stat.sport-run')).toContainText('0 / 23 load');await expect(page.locator('#l39-cross-dashboard .l39-sport-stat.sport-strength')).toContainText('0 / 20 load');if(await page.locator('#l39-mobile-calendar').isVisible()){await page.locator('#l39-mobile-calendar .l39-mobile-day[data-date="'+d+'"]').click();await expect(page.locator('.l39-mobile-details .l39-cross-chip')).toHaveCount(2);}else await expect(page.locator('#l39-calendar-grid .l39-cross-chip')).toHaveCount(2);await page.locator('[data-tab=plan]').click();await day.locator('.l39-cross-chip.strength').click();await page.locator('#l39-cross-delete').click();await expect(day.locator('.l39-cross-chip')).toHaveCount(1);await expect(day.locator('.minutes')).toHaveText(before);});

test('v1.5 imported run and strength never count as completed cycling load or block cycling on the same day',async({page})=>{await login(page);await plan(page);await page.evaluate(()=>{window.__testActivities=[{id:'run-today',start_date_local:'2026-11-25T08:00:00',name:'Rustig joggen',type:'Run',moving_time:1800,icu_training_load:30},{id:'gym-today',start_date_local:'2026-11-25T09:00:00',name:'Kracht bovenlichaam',type:'WeightTraining',moving_time:2700,icu_training_load:20}];});await page.locator('[data-tab=dashboard]').click();await expect(page.locator('#l39-week-done')).toHaveText('0');await page.locator('[data-tab=calendar]').click();await page.locator('.l39-calendar-sport-summary summary').click();await expect(page.locator('#l39-cross-dashboard .l39-sport-stat.sport-run')).toContainText('30 / 0 load');await expect(page.locator('#l39-cross-dashboard .l39-sport-stat.sport-strength')).toContainText('20 / 0 load');await expect(page.locator('#l39-calendar-week-list')).toContainText('Rustig joggen');await expect(page.locator('#l39-calendar-week-list')).toContainText('Kracht bovenlichaam');await page.locator('[data-tab=plan]').click();await page.locator('#l39-propose').click();await expect(page.locator('#l39-plan-status')).toContainText('300 TSS automatisch restbudget');});

test('v1.5.1 unified add, sport cards, deduplicated actuals and mobile sport dots',async({page})=>{
 await login(page);await plan(page);const date='2026-11-25';
 await page.locator('[data-tab=calendar]').click();await expect(page.locator('#l39-calendar-grid')).not.toBeEmpty();
 const mobile=await page.locator('#l39-mobile-calendar').isVisible();
 const select=async()=>{if(mobile)await page.locator('#l39-mobile-calendar .l39-mobile-day[data-date="'+date+'"]').click();};
 await select();const day=()=>page.locator('#l39-calendar-week-list');
 await day().locator('[data-action=training-add]').click();await expect(page.locator('#l39-add-dialog')).toBeVisible();await page.locator('#l39-add-dialog [data-sport=run]').click();await expect(page.locator('#l39-cross-sport')).toHaveValue('run');await page.locator('#l39-cross-form button[type=submit]').click();
 await select();await expect(day().locator('.l39-cross-chip.sport-run')).toHaveCount(1);await day().locator('[data-action=training-add]').click();await page.locator('#l39-add-dialog [data-sport=strength]').click();await expect(page.locator('#l39-cross-load')).toHaveValue('20');await page.locator('#l39-cross-form button[type=submit]').click();
 await expect(day().locator('.l39-calendar-entry.planned.sport-run')).toHaveCount(1);await expect(day().locator('.l39-calendar-entry.planned.sport-strength')).toHaveCount(1);
 await page.evaluate(()=>{window.__testActivities=[{id:'actual-run',start_date_local:'2026-11-25T10:00:00',name:'Morning run',type:'Run',moving_time:1920,icu_training_load:27}];});
 await page.locator('[data-tab=dashboard]').click();await page.locator('#l39-dashboard-refresh').click();await expect(page.locator('#l39-week-done')).toHaveText('0');await page.locator('[data-tab=calendar]').click();await expect(day().locator('.l39-calendar-entry.planned.sport-run')).toHaveCount(0);await expect(day().locator('.l39-calendar-entry.done.sport-run')).toContainText('27 load');
 await day().locator('.l39-calendar-entry.done.sport-run').click();await expect(page.locator('#l39-activity-dialog')).toBeVisible();await expect(page.locator('#l39-activity-details')).toContainText('Gepland:');await page.locator('#l39-activity-dialog [data-action=close-dialog]').first().click();
 await select();await expect(day().locator('.l39-calendar-entry.sport-run')).toHaveCount(1);await expect(day().locator('.l39-calendar-entry.sport-run')).toHaveAttribute('data-status','done');await expect(day().locator('.l39-calendar-entry.sport-run')).toContainText('32m · 27 load');await expect(day().locator('.l39-calendar-entry.sport-strength')).toHaveAttribute('data-status','planned');
 if(mobile){const dateButton=page.locator('#l39-mobile-calendar .l39-mobile-day[data-date="'+date+'"]');await expect(dateButton.locator('.sport-run.done')).toHaveCount(1);await expect(dateButton.locator('.sport-run.planned')).toHaveCount(0);await expect(dateButton.locator('.sport-strength.planned')).toHaveCount(1);expect(await page.locator('.l39-calendar-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);}
 await page.locator('#theme-toggle').click();await expect(day().locator('.l39-calendar-entry.sport-run')).toBeVisible();
});

test('v1.5.1 calendar weekly TSS metrics use neutral text in both themes',async({page})=>{await login(page);await plan(page);await page.locator('[data-tab=calendar]').click();await page.setViewportSize({width:390,height:844});const stats=page.locator('.l39-mobile-week-stats');await expect(stats).toBeVisible();for(let i=0;i<2;i++){const colors=await stats.locator('div:not(.calendar-strength-stat) strong').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).color));expect(colors).toHaveLength(3);expect(new Set(colors).size).toBe(1);const textColor=await stats.evaluate(el=>{const probe=document.createElement('span');probe.style.color='var(--text)';el.append(probe);const value=getComputedStyle(probe).color;probe.remove();return value;});expect(colors[0]).toBe(textColor);await page.locator('#theme-toggle').click();}});

test('v1.5.1 compact mobile week summary and usable date targets',async({page})=>{await login(page);await plan(page);await page.locator('[data-tab=calendar]').click();for(const width of [320,390]){await page.setViewportSize({width,height:844});const stats=page.locator('.l39-mobile-week-stats');await expect(stats).toBeVisible();await expect(page.locator('.l39-mobile-week-heading')).toContainText('Fiets-TSS');await expect(stats.locator('small')).toHaveText(['Uitgevoerd','Nog gepland','Weekdoel','Kracht']);const sizes=await page.locator('#l39-mobile-calendar').evaluate(el=>({summary:document.querySelector('.l39-mobile-week-stats').getBoundingClientRect().height,date:el.querySelector('.l39-mobile-day').getBoundingClientRect().height,overflow:el.scrollWidth>el.clientWidth+1}));expect(sizes.summary).toBeLessThan(65);expect(sizes.date).toBeGreaterThanOrEqual(44);expect(sizes.overflow).toBe(false);}});

test('v1.5.2 Plan Overview shows actual HR and power types, original plan and totals',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await login(page);await plan(page);
 const card=page.locator('.l39-week-card').first();
 await card.locator('button[data-date="2026-11-25"]').click();
 await page.locator('#l39-workout-type').selectOption('endurance');
 await page.locator('#l39-workout-duration').fill('60');
 await page.locator('#l39-workout-form button[type=submit]').click();
 await expect(page.locator('#l39-workout-dialog')).not.toBeVisible();
 await page.locator('[data-tab=dashboard]').click();
 await page.evaluate(()=>{
  const hr={id:'hr-only',start_date_local:'2026-11-24T10:00:00',name:'HR ride',type:'Ride',moving_time:5400,icu_training_load:65,power_meter:false,icu_hr_zones:[125,145,155,165,175],icu_hr_zone_times:[600,4500,300,0,0]};
  const power={id:'vo2-today',start_date_local:'2026-11-25T10:00:00',name:'Actual intervals',type:'Ride',moving_time:3600,icu_training_load:78,power_meter:true,classification:'Polarized',icu_zone_times:[25,15,0,0,20,0,0].map((n,i)=>({id:'Z'+(i+1),secs:n*60})),icu_intervals:[{moving_time:240,intensity:115},{moving_time:240,intensity:112}]};
  window.__testActivities=[hr,power];window.__testDetails={'hr-only':hr,'vo2-today':power};
 });
 await page.locator('[data-tab=plan]').click();
 const hr=card.locator('[data-activity-id="hr-only"]'),power=card.locator('[data-activity-id="vo2-today"]');
 await expect(hr).toContainText('Duur (HR)');await expect(hr).toContainText('65 TSS');
 await expect(power).toContainText('VO₂max-prikkel');await expect(power).toContainText('78 TSS');
 await expect(power).toContainText('Polarized');
 await expect(card.locator('.l39-original-plan')).toContainText('Duur');
 await expect(card.locator('.l39-plan-done-total')).toHaveText('Uitgevoerd: 143 TSS');
 await expect(card.locator('.l39-plan-remaining-total')).toHaveText('Nog gepland: 0 TSS');
 await expect(card.locator('.l39-week-load-summary strong')).toHaveText('Verwacht totaal: 143 TSS');
 await expect(card.locator('button[data-action="workout"][data-date="2026-11-25"]')).toHaveCount(0);
 await power.click();await expect(page.locator('#l39-activity-dialog')).toBeVisible();
 await expect(page.locator('#l39-activity-details')).toContainText('Geen niveauadvies');
 expect(errors).toEqual([]);
});

test('built-in short and long VO2 workouts keep the same core without any import',async({page})=>{
 await login(page);await plan(page);
 const card=page.locator('.l39-week-card').first().locator('button[data-action=workout][data-date="2026-11-27"]');
 await card.click();
 await page.locator('#l39-workout-type').selectOption('vo2max');
 await page.locator('#l39-workout-template').selectOption('vo2-35-25-v1');
 await page.locator('#l39-workout-level').selectOption('1');
 const duration=page.locator('#l39-workout-duration'), hard=page.locator('#l39-workout-hard'),tss=page.locator('#l39-workout-tss');
 const rows=page.locator('#l39-workout-steps .l39-workout-step'),core=async()=> (await rows.allTextContents()).filter(x=>!x.startsWith('Rustig duurwerk '));
 await duration.fill('45');
 await expect(rows.first()).toBeVisible();
 const short=await core(),shortTss=Number(await tss.textContent()),hardValue=await hard.textContent();
 expect(short.filter(x=>x.startsWith('Aan'))).toHaveLength(14);
 expect(shortTss).toBeGreaterThan(0);
 await duration.fill('75');
 await expect.poll(async()=>Number(await tss.textContent())).toBeGreaterThan(shortTss);
 expect(await core()).toEqual(short);
 await expect(hard).toHaveText(hardValue);
 await page.locator('#l39-workout-form button[type=submit]').click();
 await expect(card).toContainText('35/25 in sets');
 await page.reload();await expect(card).toContainText('35/25 in sets');
});

test('dashboard shows the approved mesocycle ring in light and dark, calendar retains future load and never counts a planned ride twice',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const planFixture={version:2,name:'Voorbeeldblok',start:'2026-11-09',dateEnd:'2026-12-06',weeks:[
  {start:'2026-11-09',end:'2026-11-15',week:1,phase:'Base',targetLoad:560},
  {start:'2026-11-16',end:'2026-11-22',week:2,phase:'Base',targetLoad:560},
  {start:'2026-11-23',end:'2026-11-29',week:3,phase:'Build',targetLoad:560},
  {start:'2026-11-30',end:'2026-12-06',week:4,phase:'Recovery',targetLoad:360}
 ]};
 await page.addInitScript(p=>{
  const account='synthetic-test-user',today='2026-11-25';
  localStorage.setItem('mtb-mesocycle:v2:'+account,JSON.stringify(p));
  localStorage.setItem('mtb-workout-draft:v1:'+account+':2026-11-23',JSON.stringify({version:1,start:'2026-11-23',sessions:[
   {date:'2026-11-23',type:'endurance',protocol:'classic',durationMinutes:60},
   {date:today,type:'endurance',protocol:'classic',durationMinutes:60},
   {date:'2026-11-27',type:'endurance',durationMinutes:60,protocol:'library',level:1,templateId:'steady-aerobic-v1'}]}));
  window.__testWellness=[{date:'2026-11-08',ctl:48,atl:50},{date:today,ctl:56,atl:66}];
  window.__testActivities=[{id:'actual-today',start_date_local:today+'T10:00:00',name:'Uitgevoerde voorbeeldrit',type:'Ride',moving_time:3900,icu_training_load:64}];
 },planFixture);
 await login(page);
 await expect(page.locator('#l39-meso-week')).toHaveText('Week 3 van 4');
 await expect(page.locator('#l39-meso-weeks [aria-current=step]')).toHaveText('3W48');
 await expect(page.locator('#l39-current-phase')).toHaveText('Opbouw');
 await expect(page.locator('#l39-ctl')).toHaveText('56,0');
 await expect(page.locator('#l39-meso-gain')).toHaveText('(+8,0 sinds start)');
 await expect(page.locator('#l39-meso-percent')).toHaveText('75%');
 await expect(page.locator('#l39-meso-expected')).toContainText('58,7');
 await expect(page.locator('#l39-tsb')).toHaveText('−10,0');
 await expect(page.locator('#l39-week-done')).toHaveText('64');
 await expect(page.locator('#l39-dashboard .l39-calendar-entry')).toHaveCount(0);
 await expect(page.locator('#l39-bike-history [data-activity-id=actual-today]')).toBeVisible();
 await page.locator('[data-tab=calendar]').click();
 await expect(page.locator('#l39-calendar-done')).toHaveText('64');
 await expect(page.locator('#l39-calendar-week-list')).toContainText('Duur Z2');
 const remainingText=await page.locator('#l39-week-planned').innerText();const remaining=Number(remainingText);expect(remaining).toBeGreaterThan(30);
 await expect(page.locator('#l39-calendar-projected')).toContainText(String(64+remaining));
 await page.locator('.l39-calendar-sport-summary summary').click();await expect(page.locator('#l39-cross-dashboard .l39-sport-track')).toHaveCount(3);
 await page.locator('#l39-calendar-week-list [data-activity-id=actual-today]').click();const finished=page.locator('#l39-activity-details .l39-completed-top');await expect(finished).toContainText('Uitgevoerde voorbeeldrit');await finished.click();
 await expect(page.locator('#l39-activity-details .l39-completed-expanded')).toBeVisible();
 await page.locator('#l39-activity-dialog [data-action=close-dialog]').first().click();await page.locator('[data-tab=dashboard]').click();
 for(const requested of ['light','dark']){
  if(await page.locator('html').getAttribute('data-theme')!==requested)await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme',requested);
  expect(await page.locator('.l39-meso-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 }
 expect(errors).toEqual([]);
});

test('older mesocycle retrieves only its one-day start reference and can hide the ring percentage in recovery',async({page})=>{
 await page.route('**/supabase-client.js',async route=>{
  const body=mock.replace("if(body.action==='list-wellness')","if(body.action==='list-wellness')window.__wellnessRequests=(window.__wellnessRequests||[]).concat([[body.oldest,body.newest]]);if(body.action==='list-wellness')");
  return route.fulfill({contentType:'application/javascript',body});
 });
 await page.addInitScript(()=>{
  const weeks=Array.from({length:6},(_,i)=>{
   const start=Date.UTC(2026,9,19+i*7),date=x=>new Date(x).toISOString().slice(0,10);
   return {week:i+1,start:date(start),end:date(start+6*86400000),phase:i===5?'Recovery':'Base',targetLoad:250};
  });
  localStorage.setItem('mtb-mesocycle:v2:synthetic-test-user',JSON.stringify({version:2,start:weeks[0].start,dateEnd:weeks.at(-1).end,weeks}));
  window.__testWellness=[{date:'2026-10-18',ctl:56,atl:60},{date:'2026-11-24',ctl:51,atl:53}];
 });
 await login(page);
 await expect(page.locator('#l39-meso-week')).toHaveText('Week 6 van 6');
 await expect(page.locator('#l39-meso-delta')).toContainText('geen stijging volgens plan');
 await expect(page.locator('#l39-meso-percent')).toHaveText('—');
 await expect(page.locator('#l39-ctl')).toHaveText('51,0');
 expect(await page.evaluate(()=>window.__wellnessRequests)).toContainEqual(['2026-10-18','2026-10-18']);
 await page.evaluate(()=>{window.__testWellness=[{date:'2026-11-24',ctl:51,atl:53}];});
 await page.locator('#l39-dashboard-refresh').click();
 await expect(page.locator('#l39-meso-delta')).toContainText('dag vóór de start ontbreekt');
 await expect(page.locator('#l39-ctl')).toHaveText('51,0');
});

test.describe('touch phone month calendar',()=>{
 test.use({isMobile:true,hasTouch:true,viewport:{width:393,height:852}});
 test('landscape fills the display with eight equal columns and no extra edge padding',async({page})=>{
  await login(page);await plan(page);
  await page.evaluate(()=>{
   window.__testActivities=[{id:'long-bike-title',start_date_local:'2026-11-25T10:00:00',name:'Zeer lange naam voor een progressieve duurtraining over het hele parcours',type:'Ride',moving_time:5400,icu_training_load:64}];
  });
  await page.locator('[data-tab=calendar]').click();
  const panel=page.locator('.l39-calendar-panel'),full=page.locator('#l39-calendar-grid'),compact=page.locator('#l39-mobile-calendar');
  await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content',/viewport-fit=cover/);
  await expect(compact).toBeVisible();await expect(full).toBeHidden();
  await expect(panel.locator('.l39-mobile-day[data-date="2026-11-25"]')).toBeVisible();
  for(const [width,left,right] of [[852,59,59],[852,59,21],[852,21,59],[667,0,0],[568,0,0]]){
   await page.setViewportSize({width,height:width>=800?393:320});
   // The Linux browser runners do not have a physical cutout. Inject the
   // safe-area inputs, leaving the real responsive rules under test.
   await page.locator('.l39-root').evaluate((node,[left,right])=>{
    node.style.setProperty('--l39-safe-left',left+'px');node.style.setProperty('--l39-safe-right',right+'px');
   },[left,right]);
   await expect(compact).toBeHidden();await expect(full).toBeVisible();
   await expect(full).toContainText('Zeer lange naam');
   const geometry=await panel.evaluate(el=>{
    const rect=node=>node.getBoundingClientRect();
    const root=el.closest('.l39-root'),style=getComputedStyle(root),p=rect(el);
    const head=[...el.querySelector('.l39-cal-head').children].map(rect);
    const rows=[...el.querySelectorAll('.l39-cal-row')].map(row=>[...row.children].map(rect));
    return {
     coarse:matchMedia('(pointer:coarse)').matches,
     docWidth:document.documentElement.clientWidth,docScroll:document.documentElement.scrollWidth,
     scroll:el.scrollWidth,client:el.clientWidth,x:p.left,right:p.right,
     paddingLeft:parseFloat(style.paddingLeft),paddingRight:parseFloat(style.paddingRight),
     widths:head.map(box=>box.width),
     tracksUseFullWidth:[el.querySelector('.l39-cal-head'),...el.querySelectorAll('.l39-cal-row')].every(row=>
      [...row.children].every((cell,i)=>{
       const cellStyle=getComputedStyle(cell);
       return Math.abs(rect(cell).width-p.width/8)<1 &&
        Math.abs(rect(cell).left-i*p.width/8)<1 &&
        parseFloat(cellStyle.paddingLeft)===5 && parseFloat(cellStyle.paddingRight)===5;
      })),
     weekTextLeft:(()=>{
      const range=document.createRange(),label=el.querySelector('.l39-calendar-week-select');
      range.selectNodeContents(label);
      return range.getBoundingClientRect().left;
     })(),
     aligned:head.length===8&&rows.length>0&&rows.every(cells=>cells.length===8&&cells.every((box,i)=>
      box.width>0&&Math.abs(head[i].left-box.left)<1&&Math.abs(head[i].right-box.right)<1&&box.left>=p.left&&box.right<=p.right+1))
    };
   });
   expect(geometry.coarse).toBe(true);
   expect(geometry.docWidth).toBe(width);
   expect(geometry.paddingLeft).toBe(Math.max(6,left));expect(geometry.paddingRight).toBe(Math.max(6,right));
   expect(Math.abs(geometry.x)).toBeLessThan(1);expect(Math.abs(geometry.right-width)).toBeLessThan(1);
   expect(geometry.tracksUseFullWidth).toBe(true);
   expect(geometry.widths).toHaveLength(8);
   expect(Math.max(...geometry.widths)-Math.min(...geometry.widths)).toBeLessThan(1);
   expect(geometry.weekTextLeft).toBeGreaterThanOrEqual(4);
   expect(geometry.weekTextLeft).toBeLessThanOrEqual(6);
   expect(geometry.scroll).toBeLessThanOrEqual(geometry.client+1);expect(geometry.docScroll).toBeLessThanOrEqual(width+1);
   expect(geometry.aligned).toBe(true);
  }
  await page.setViewportSize({width:393,height:852});
  await page.locator('.l39-root').evaluate(node=>{
   node.style.removeProperty('--l39-safe-left');node.style.removeProperty('--l39-safe-right');
  });
  await expect(compact).toBeVisible();await expect(full).toBeHidden();
  await panel.locator('.l39-mobile-day[data-date="2026-11-25"]').click();
  await expect(page.locator('#l39-calendar-week-list')).toContainText('Zeer lange naam');
 });
});

test('v1.5.8 separate tempo sweet spot and threshold workout categories survive save/reopen',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await login(page);await plan(page);const day=page.locator('.l39-week-card').first().locator('button[data-date="2026-11-27"]');
 await day.click();
 for(const [focus,id,pct] of [['tempo','tempo-double-v1','82% FTP'],['sweetspot','sweetspot-15-v1','92% FTP'],['threshold','threshold-10-v1','100% FTP']]){
   await page.locator('#l39-workout-type').selectOption(focus);
   await page.locator('#l39-workout-template').selectOption(id);
   await expect(page.locator('#l39-workout-steps')).toContainText(pct);
   await expect(page.locator('#l39-workout-tss')).not.toHaveText('—');
   await expect(page.locator('#l39-workout-template option[value="tempo-double-v1"]')).toHaveCount(focus==='tempo'?1:0);
   await expect(page.locator('#l39-workout-template option[value="sweetspot-15-v1"]')).toHaveCount(focus==='sweetspot'?1:0);
   await expect(page.locator('#l39-workout-template option[value="threshold-10-v1"]')).toHaveCount(focus==='threshold'?1:0);
   await page.locator('#l39-workout-form button[type=submit]').click();
   await expect(page.locator('#l39-workout-dialog')).toBeHidden();
   await day.click();await expect(page.locator('#l39-workout-type')).toHaveValue(focus);await expect(page.locator('#l39-workout-template')).toHaveValue(id);
 }
 await page.locator('#l39-workout-dialog [data-action=close-dialog]').first().click();
 await page.reload();await day.click();await expect(page.locator('#l39-workout-type')).toHaveValue('threshold');await expect(page.locator('#l39-workout-template')).toHaveValue('threshold-10-v1');expect(errors).toEqual([]);
});

test('glass interface keeps dock, dashboard cards and both themes usable at desktop and phone widths',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await login(page);await plan(page);await page.locator('[data-tab=dashboard]').click();
 await expect(page.locator('#l39-dashboard-body')).toBeVisible();
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:844});
  const nav=page.locator('.l39-tabs');
  await expect(nav.getByRole('button',{name:'Fiets'})).toBeVisible();
  expect(await nav.evaluate(el=>{const r=el.getBoundingClientRect();return getComputedStyle(el).position==='fixed'&&r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1})).toBe(true);
  await expect(page.locator('.bike-kpi')).toHaveCount(4);await expect(page.locator('.bike-history-panel')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1)).toBe(true);
  for(const mode of ['light','dark']){
   if(await page.locator('html').getAttribute('data-theme')!==mode)await page.locator('#theme-toggle').click();
   await expect(page.locator('html')).toHaveAttribute('data-theme',mode);
   await expect(page.locator('#l39-ctl')).toBeVisible();
  }
  await nav.getByRole('button',{name:'Kalender'}).click();
  if(width<=600){await expect(page.locator('#l39-mobile-calendar')).toBeVisible();}
  else{await expect(page.locator('#l39-calendar-grid')).toBeVisible();}
  await nav.getByRole('button',{name:'Plan overview'}).click();
  await expect(page.locator('#l39-timeline')).toBeVisible();
  await nav.getByRole('button',{name:'Fiets'}).click();
 }
 expect(errors).toEqual([]);
});
