// Run after: php backend/tests/reportsReadOnly.php. Uses read-only MySQL snapshots for every statistic.
// Browser authentication is isolated here; this script never alters accounts or application auth.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
const output=path.resolve('backend/storage/framework/testing/reports-browser');await fs.mkdir(output,{recursive:true});
const snapshots=JSON.parse(await fs.readFile('backend/storage/framework/testing/reports-periods.json','utf8'));
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({acceptDownloads:true});const page=await context.newPage();
let fail=false;const requests=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/api/v1/**',async route=>{
  const url=new URL(route.request().url());requests.push(url.pathname+url.search);
  const fulfill=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  if(url.pathname.endsWith('/admin/me'))return fulfill({user:{id:1,name:'Browser verification',email:'verification@example.test',role:'admin',is_admin:true}});
  if(url.pathname.includes('/admin/reports/')){
    if(fail)return route.fulfill({status:500,contentType:'application/json',body:'{"message":"API unavailable"}'});
    const data=snapshots[url.searchParams.get('period') || '30days'];
    const section=url.pathname.split('/').at(-1);
    if(section==='overview')return fulfill({data});
    if(section==='export-data')return fulfill({data});
    const rows=data[section],size=Number(url.searchParams.get('per_page')||10),p=Number(url.searchParams.get('page')||1);
    return fulfill({data:rows.slice((p-1)*size,p*size),total:rows.length,current_page:p,last_page:Math.max(1,Math.ceil(rows.length/size)),per_page:size,from:rows.length?(p-1)*size+1:null,to:Math.min(p*size,rows.length)});
  }
  if(url.pathname.endsWith('/admin/categories'))return fulfill({data:[]});
  if(url.pathname.endsWith('/admin/products'))return fulfill({data:[],meta:{last_page:1}});
  return route.fulfill({status:404,contentType:'application/json',body:'{}'});
});
try{
  await page.goto('http://127.0.0.1:5173/admin/reports');
  await page.getByRole('heading',{name:'ملخص المخزون الحالي'}).waitFor();
  await page.getByRole('heading',{name:'الطلبات حسب المدينة',exact:true}).waitFor();
  assert.equal(await page.locator('main [role="alert"]').count(),0);
  const cards=page.getByRole('region',{name:'إحصائيات التقارير'});
  assert((await cards.innerText()).includes(String(snapshots['30days'].overview.orders)));
  assert.equal(await page.getByRole('button',{name:'العملاء',exact:true}).count(),0);
  const snapshotsBefore=await page.locator('aside').innerHTML();
  for(const [name,width,height] of [['desktop',1440,1050],['tablet',768,1024],['mobile',390,844]]){
    await page.setViewportSize({width,height});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${name}: page overflow`);
    await page.screenshot({path:path.join(output,`${name}.png`),fullPage:true});
    if(width<1024){await page.getByRole('button',{name:'فتح القائمة الإدارية'}).click();assert(await page.locator('dialog[open]').isVisible());await page.getByRole('button',{name:'إغلاق القائمة',exact:true}).click();}
  }
  await page.setViewportSize({width:1440,height:1050});
  assert.equal(snapshotsBefore,await page.locator('aside').innerHTML());
  for(const preset of ['today','7days','month','30days']){
    await page.getByLabel('الفترة',{exact:true}).selectOption(preset);
    await page.getByText('جارٍ تحميل التقارير...', {exact:true}).waitFor({state:'hidden'});
    assert(requests.some(q=>q.includes(`period=${preset}`)));
  }
  await page.getByLabel('الفترة',{exact:true}).selectOption('custom');
  await page.getByLabel('من',{exact:true}).fill(snapshots.custom.period.from);
  await page.getByLabel('إلى',{exact:true}).fill(snapshots.custom.period.to);
  await page.getByRole('heading',{name:'ملخص المخزون الحالي'}).waitFor();
  for(const [button,ext] of [['تصدير Excel','xlsx'],['تصدير PDF','pdf']]){
    const promise=page.waitForEvent('download',{timeout:90000});await page.getByRole('button',{name:button,exact:true}).click();const download=await promise;
    assert(download.suggestedFilename().endsWith(`.${ext}`));await download.saveAs(path.join(output,`actual.${ext}`));
  }
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.readFile(path.join(output,'actual.xlsx'));
  assert.equal(workbook.worksheets[0].getCell('B7').value,snapshots.custom.overview.orders);
  assert.equal(workbook.worksheets[0].getCell('B6').value,Number(snapshots.custom.overview.revenue));
  assert((await fs.readFile(path.join(output,'actual.pdf'))).subarray(0,5).toString()==='%PDF-');
  fail=true;await page.getByRole('button',{name:'تحديث التقارير'}).click();
  await page.getByRole('alert').first().waitFor();
  assert.equal(await page.getByRole('region',{name:'إحصائيات التقارير'}).count(),0,'API failure must hide statistics');
  assert(await page.getByRole('button',{name:'تصدير Excel'}).isDisabled());
  assert.deepEqual(errors,[]);
  console.log('Reports browser: real MySQL aggregates; desktop/tablet/mobile, no overflow, mobile sidebar, filters, XLSX/PDF downloads/readback, and API failure state passed.');
}catch(e){console.error('Browser diagnostics:',await page.locator('main').innerText(),errors);throw e;}finally{await browser.close();}
