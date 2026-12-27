// UI checks use the real MySQL settings snapshot. Writes are intercepted and never change the shop or Admin credentials.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
const actual=JSON.parse(await fs.readFile('backend/storage/framework/testing/settings-actual.json','utf8'));
const output=path.resolve('backend/storage/framework/testing/settings-browser');await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();
const errors=[];page.on('pageerror',e=>errors.push(e.message));
let settings={...actual},account={id:1,name:'Browser verification',email:'verification@example.test',role:'admin',is_admin:true},writes=0,fail=false;
await page.route('**/api/v1/**',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  const send=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p.endsWith('/admin/me'))return send({user:account});
  if(p.endsWith('/store/settings'))return send({data:settings});
  if(p.endsWith('/admin/settings')){
    if(request.method()==='GET')return send({data:settings});
    writes++;if(fail)return send({errors:{name:['تعذر حفظ الإعدادات.']}},422);
    // Multipart standard method override; the browser sends exactly the form's visible section.
    const body=request.postData() || '';
    for(const key of Object.keys(settings)){
      const match=body.match(new RegExp(`name="${key}"\\r\\n\\r\\n([^]*?)(?:\\r\\n--|$)`));
      if(match){const v=match[1];settings[key]=typeof settings[key]==='boolean'?v==='1':v===''?null:v;}
    }
    settings.configured=true;return send({data:settings,message:'تم حفظ الإعدادات بنجاح.'});
  }
  if(p.endsWith('/admin/settings/logo')){writes++;settings.logo_url='/assets/logo-transparent.png';return send({data:settings,message:'تم حفظ الشعار بنجاح.'});}
  if(p.endsWith('/admin/profile/password'))return send({message:'تم تغيير كلمة المرور بنجاح.'});
  if(p.endsWith('/admin/profile')){account={...account,name:'Browser verification updated'};return send({user:account,message:'تم تحديث الحساب بنجاح.'});}
  if(p.endsWith('/admin/products')||p.endsWith('/products'))return send({data:[],meta:{last_page:1}});
  if(p.endsWith('/admin/categories')||p.endsWith('/categories'))return send({data:[]});
  return send({},404);
});
await page.route('**/sanctum/csrf-cookie',async route=>{await page.context().addCookies([{name:'XSRF-TOKEN',value:'browser-verification',domain:'127.0.0.1',path:'/'}]);return route.fulfill({status:204});});
try{
  await page.goto('http://127.0.0.1:5173/admin/settings');
  await page.locator('[name="name"]').waitFor();assert.equal(await page.locator('[name="name"]').inputValue(),actual.name);
  for(const [label,width,height] of [['desktop',1440,1000],['tablet',768,1024],['mobile',390,844]]){
    await page.setViewportSize({width,height});
    for(const [tab,id] of [['معلومات المتجر','store'],['إعدادات الطلبات','orders'],['التوصيل والدفع','delivery'],['الحساب والأمان','account']]){
      await page.getByRole('tab',{name:tab,exact:true}).click();assert(await page.locator(`#panel-${id}`).isVisible());
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${label}/${id}: page overflow`);
      await page.screenshot({path:path.join(output,`${label}-${id}.png`),fullPage:true});
    }
    if(width<1024){await page.getByRole('button',{name:'فتح القائمة الإدارية'}).click();assert(await page.locator('dialog[open]').isVisible());await page.getByRole('button',{name:'إغلاق القائمة',exact:true}).click();}
  }
  await page.setViewportSize({width:1440,height:1000});await page.getByRole('tab',{name:'معلومات المتجر',exact:true}).click();
  await page.locator('[name="name"]').fill(actual.name+' مراجعة');
  await page.locator('aside').getByRole('button',{name:'المنتجات',exact:true}).click();await page.waitForURL('**/admin/products');
  await page.locator('aside').getByRole('button',{name:'الإعدادات',exact:true}).click();await page.waitForURL('**/admin/settings');
  await page.locator('[name="name"]').waitFor();assert.equal(await page.locator('[name="name"]').inputValue(),actual.name+' مراجعة');
  await page.locator('#panel-store').getByRole('button',{name:'حفظ التغييرات',exact:true}).click();
  await page.getByText('تم حفظ الإعدادات بنجاح.',{exact:true}).waitFor();assert.equal(writes,1);assert.equal(settings.name,actual.name+' مراجعة');
  await page.locator('input[type="file"]').setInputFiles('public/assets/logo-transparent.png');
  await page.getByRole('button',{name:'حفظ الشعار',exact:true}).click();await page.getByText('تم حفظ الشعار بنجاح.',{exact:true}).waitFor();
  await page.getByRole('tab',{name:'الحساب والأمان',exact:true}).click();
  await page.locator('[name="admin_name"]').fill('Browser verification updated');
  await page.locator('#panel-account').getByRole('button',{name:'حفظ التغييرات',exact:true}).click();await page.getByText('تم تحديث الحساب بنجاح.',{exact:true}).waitFor();
  for(const name of ['current_password','password','password_confirmation'])await page.locator(`[name="${name}"]`).fill('BrowserTest!123456');
  await page.getByRole('button',{name:'تغيير كلمة المرور',exact:true}).click();await page.getByText('تم تغيير كلمة المرور بنجاح.',{exact:true}).waitFor();
  for(const name of ['current_password','password','password_confirmation'])assert.equal(await page.locator(`[name="${name}"]`).inputValue(),'');
  await page.getByRole('tab',{name:'معلومات المتجر',exact:true}).click();fail=true;await page.locator('[name="phone"]').fill('+212611223344');
  await page.locator('#panel-store').getByRole('button',{name:'حفظ التغييرات',exact:true}).click();await page.getByRole('alert').waitFor();assert.equal(await page.locator('[name="phone"]').inputValue(),'+212611223344');
  await page.goto('http://127.0.0.1:5173/info/contact');
  await page.locator('footer').getByText(settings.name,{exact:false}).waitFor();
  assert(await page.locator('header a[aria-label]').filter({has:page.locator('img')}).count()>0);
  await page.screenshot({path:path.join(output,'public-contact.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('Settings browser: actual MySQL defaults, four tabs at desktop/tablet/mobile, no page overflow, mobile sidebar, unsaved navigation drafts, save/logo/profile/password UI, clear passwords, Arabic errors and public refresh passed. All writes intercepted.');
}catch(e){console.error('Browser errors:',errors);throw e;}finally{await browser.close();}
