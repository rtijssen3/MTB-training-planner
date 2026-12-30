import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const mock=await readFile(new URL('./mock-supabase.js',import.meta.url),'utf8');
test.beforeEach(async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-30T20:00:00+01:00'));
 await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!=='http://127.0.0.1:5173')return route.abort();if(u.pathname==='/supabase-client.js')return route.fulfill({contentType:'application/javascript',body:mock});return route.continue();});
 await page.goto('/');await page.locator('#email').fill('test@example.invalid');await page.locator('#password').fill('test-password');await page.locator('#login-form button').click();await expect(page.locator('#l39-dashboard-body')).toBeVisible();
});
const sets=(n,kg,rpe=8)=>Array.from({length:n},()=>({type:'normal',reps:10,kg,rpe}));
const exercise=(name,muscles,secondary,n,kg,rpe)=>({name,muscles,secondary,measure:'weight_reps',sets:sets(n,kg,rpe)});
const fixture=[
 {id:'push',type:'WeightTraining',name:'Upper body • Push',start_date_local:'2026-12-29T18:00:00',moving_time:3600,strength:{source:'HEVY',external_id:'push',exercises:[exercise('Bench press',['chest'],['triceps','shoulders'],4,60,8),exercise('Shoulder press',['shoulders'],['triceps'],3,22,9),exercise('Cable triceps',['triceps'],[],3,20,8)]}},
 {id:'pull',type:'WeightTraining',name:'Upper body • Pull',start_date_local:'2026-12-28T18:00:00',moving_time:3600,strength:{source:'HEVY',external_id:'pull',exercises:[exercise('Lat pulldown',['lats'],['biceps'],4,55,8),exercise('Row',['traps','lats'],['biceps','forearms'],3,50,8),exercise('Biceps curl',['biceps'],[],3,14,9)]}},
 {id:'legs',type:'WeightTraining',name:'Legs & core',start_date_local:'2026-12-30T15:00:00',moving_time:3600,strength:{source:'HEVY',external_id:'legs',exercises:[exercise('Squat',['quads','glutes'],['hamstrings','lower-back'],4,70,9),exercise('Romanian deadlift',['hamstrings','glutes'],['lower-back'],3,60,8),exercise('Calf raise',['calves'],[],3,22,8),exercise('Cable crunch',['abs'],['obliques'],3,20,8)]}}
];
test('strength view renders native sets, clickable muscles, mode and no horizontal overflow',async({page},testInfo)=>{
 await page.evaluate(f=>sessionStorage.setItem('fake-strength',JSON.stringify(f)),fixture);
 await page.locator('[data-tab=strength]').click();await expect(page.locator('.strength-map>svg')).toBeVisible();await expect(page.locator('.strength-kpis')).toContainText('33');
 await expect(page.locator('.strength-group').filter({hasText:'Quadriceps'})).toBeVisible();
 await page.locator('.strength-group').filter({hasText:'Quadriceps'}).click();await expect(page.locator('.strength-selected')).toContainText('Quadriceps');
 await page.getByRole('button',{name:'Sets',exact:true}).click();await expect(page.locator('.strength-selected')).toContainText('4 gewogen sets');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.getByRole('button',{name:'Herstel',exact:true}).click();
 await page.locator('.strength-group').filter({hasText:'Quadriceps'}).click();
 if(await page.locator('html').getAttribute('data-theme')==='light')await page.locator('#theme-toggle').click();
 await page.locator('#l39-strength-status').evaluate(e=>e.textContent='Voorbeeldgegevens · geen persoonlijke trainingsdata');
 await page.waitForTimeout(3000);
 await page.screenshot({path:'../mtb-strength-preview-'+testInfo.project.name+'.png',fullPage:true});
 await page.reload();await expect(page.locator('#l39-strength-page')).toBeVisible();await expect(page.locator('.strength-map>svg')).toBeVisible();await page.locator('[data-tab=dashboard]').click();await expect(page.locator('#l39-dashboard-body')).toBeVisible();
});
test('strength empty state never invents recovery',async({page})=>{await page.locator('[data-tab=strength]').click();await expect(page.locator('#l39-strength-status')).toContainText('Geen krachttraining gevonden');await expect(page.locator('.strength-group')).toHaveCount(0);await expect(page.locator('.strength-groups')).toContainText('geen spieren');});
