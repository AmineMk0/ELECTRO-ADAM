// Browser contract test: actual product/settings snapshots, isolated identity, intercepted orders and Meta SDK.
// No shop write and no request to Meta is permitted by this harness.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const initial=JSON.parse(await fs.readFile('backend/storage/framework/testing/meta-public-actual.json','utf8'));
const products=JSON.parse(await fs.readFile('backend/storage/framework/testing/meta-products-actual.json','utf8'));
const store=JSON.parse(await fs.readFile('backend/storage/framework/testing/settings-actual.json','utf8'));
assert(products.length,'At least one real catalogue product is required for the browser test');
const product=products.find(p=>p.is_active&&p.stock>=2);assert(product,'A real available product is required');
const price=Number(product.promotional_price??product.price);
const output=path.resolve('backend/storage/framework/testing/meta-browser');await fs.mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true}),context=await browser.newContext(),page=await context.newPage();
const errors=[],pixelCalls=[],events=[],orders=new Map();let consent='unknown',pixelScripts=0,failOrder=false,saveCount=0,diagnosticPolls=0;
const secret='browser-only-isolated-fixture-token';
let admin={...initial,token_present:false,access_token_masked:null,test_event_code:null,last_test_at:null,last_test_result:null,last_test_error:null,graph_version:'v26.0'};
const publicConfig=()=>Object.fromEntries(Object.entries(admin).filter(([k])=>['pixel_id','tracking_enabled','pixel_enabled','capi_enabled'].includes(k)||k.startsWith('event_')));
await page.exposeFunction('captureMeta',args=>{pixelCalls.push(args);});page.on('pageerror',e=>errors.push(e.message));
await page.route('https://connect.facebook.net/**',async route=>{pixelScripts++;return route.fulfill({contentType:'application/javascript',body:"{const q=window.fbq;window.fbq=(...a)=>{window.captureMeta(a);};for(const args of q?.queue||[])window.fbq(...Array.from(args));}"});});
await page.route('https://*.facebook.com/**',route=>route.abort()); // SDK route above must take priority below.
await page.unroute('https://connect.facebook.net/**');
await page.route('https://connect.facebook.net/**',async route=>{pixelScripts++;return route.fulfill({contentType:'application/javascript',body:"{const q=window.fbq;window.fbq=(...a)=>{window.captureMeta(a);};for(const args of q?.queue||[])window.fbq(...Array.from(args));}"});});
await page.route('**/sanctum/csrf-cookie',async route=>{await context.addCookies([{name:'XSRF-TOKEN',value:'isolated-meta-csrf',domain:'127.0.0.1',path:'/'}]);return route.fulfill({status:204});});
const readForm=body=>{const result={};for(const match of body.matchAll(/name="([^"]+)"\r\n\r\n([^]*?)(?=\r\n--)/g))result[match[1]]=match[2];return result;};
await page.route('**/api/v1/**',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname,method=request.method();
  const send=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p.endsWith('/admin/me'))return send({user:{id:1,name:'Isolated Meta verification',email:'isolated@example.test',role:'admin',is_admin:true}});
  if(p.endsWith('/admin/settings/meta/test')){diagnosticPolls=0;admin={...admin,last_test_at:new Date().toISOString(),last_test_result:'pending:'+randomUUID()};return send({data:admin,message:'تم طلب الاختبار.'},202);}
  if(p.endsWith('/admin/settings/meta')){
    if(method==='GET'){if(admin.last_test_result?.startsWith('pending:')&&++diagnosticPolls>=2)admin.last_test_result='access_verified';assert(!JSON.stringify(admin).includes(secret));return send({data:admin});}
    const fields=readForm(request.postData()||'');assert.equal(fields._method,'PUT');saveCount++;
    for(const [key,value] of Object.entries(fields)){if(key==='access_token'){assert.equal(value,secret);admin.token_present=true;admin.access_token_masked='••••••••';}else if(key!=='_method'&&key!=='remove_token')admin[key]=key.endsWith('_enabled')?value==='1':value||null;}
    if(fields.remove_token==='1'){admin.token_present=false;admin.access_token_masked=null;}
    return send({data:admin,message:'تم حفظ إعدادات Meta.'});
  }
  if(p.endsWith('/admin/settings')||p.endsWith('/store/settings'))return send({data:store,new_order_count:0});
  if(p.endsWith('/store/meta-config'))return send({data:{...publicConfig(),consent}});
  if(p.endsWith('/store/marketing-consent')){consent=request.postDataJSON().granted?'granted':'denied';return send({consent});}
  if(p.endsWith('/store/meta-events')){
    const body=request.postDataJSON();assert.notEqual(body.event_name,'Purchase');
    if(consent!=='granted'||!admin.tracking_enabled)return send({tracking:null},202);
    const custom=body.event_name==='PageView'?{}:{content_ids:[String(product.id)],content_name:product.name,value:price*(body.event_name==='ViewContent'?1:body.quantity),currency:'MAD',content_type:'product',num_items:body.quantity||1};
    const descriptor={event_name:body.event_name,event_id:body.event_id,pixel_id:admin.pixel_id,pixel_enabled:admin.pixel_enabled,custom_data:custom};
    events.push(descriptor);return send({tracking:descriptor},202);
  }
  if(p==='/api/v1/orders'){
    const body=request.postDataJSON();
    if(failOrder)return send({errors:{phone:['رفض اختباري معزول دون تسجيل طلب.']}},422);
    let descriptor=orders.get(body.submission_id);
    if(!descriptor){descriptor={event_name:'Purchase',event_id:randomUUID(),pixel_id:admin.pixel_id,pixel_enabled:admin.pixel_enabled,custom_data:{value:price*body.quantity,currency:'MAD',content_type:'product',content_ids:[String(product.id)],num_items:body.quantity}};orders.set(body.submission_id,descriptor);}
    return send({message:'تم تسجيل طلبك بنجاح.',data:{id:orders.size},tracking:consent==='granted'&&body.marketing_consent&&admin.tracking_enabled?descriptor:null},201);
  }
  if(p.endsWith('/admin/products')||p==='/api/v1/products')return send({data:products,meta:{last_page:1}});
  if(p.includes('/products/'))return send({data:product});
  if(p.endsWith('/categories'))return send({data:[]});
  return send({},404);
});
const tracks=name=>pixelCalls.filter(a=>a[0]==='trackSingle'&&a[2]===name);
const until=async check=>{for(let i=0;i<100;i++){if(check())return;await page.waitForTimeout(100);}assert(check(),'Expected tracking action did not occur');};
try{
  await page.goto('http://127.0.0.1:5173/admin/settings');await page.locator('aside').getByRole('button',{name:'Meta Pixel',exact:true}).click();await page.waitForURL('**/admin/meta-pixel');await page.getByRole('heading',{name:'Meta Pixel',exact:true}).waitFor();await page.locator('[name="pixel_id"]').waitFor();assert.equal(await page.locator('aside').getByRole('button',{name:'Meta Pixel',exact:true}).getAttribute('aria-current'),'page');
  await page.locator('[name="pixel_id"]').fill('123456789012345');await page.locator('[name="access_token"]').fill(secret);
  for(const flag of ['tracking_enabled','pixel_enabled','capi_enabled'])await page.locator(`main [name="${flag}"]`).check();
  await page.getByRole('button',{name:'حفظ الإعدادات',exact:true}).click();await page.getByText('تم حفظ إعدادات Meta.',{exact:true}).waitFor();
  assert.equal(saveCount,1);assert.equal(await page.locator('[name="access_token"]').inputValue(),'');assert.equal(admin.token_present,true);
  await page.reload();await page.locator('[name="pixel_id"]').waitFor();
  assert.equal(await page.locator('[name="pixel_id"]').inputValue(),'123456789012345');assert.equal(await page.locator('[name="access_token"]').inputValue(),'');
  await page.locator('[name="event_purchase_enabled"]').uncheck();
  await page.getByRole('button',{name:'حفظ الإعدادات',exact:true}).click();await page.getByText('تم حفظ إعدادات Meta.',{exact:true}).waitFor();
  await page.reload();await page.locator('[name="pixel_id"]').waitFor();assert.equal(await page.locator('[name="event_purchase_enabled"]').isChecked(),false);
  await page.locator('[name="event_purchase_enabled"]').check();
  await page.getByRole('button',{name:'حفظ الإعدادات',exact:true}).click();await page.getByText('تم حفظ إعدادات Meta.',{exact:true}).waitFor();
  for(const [label,width,height] of [['desktop',1440,1100],['tablet',768,1024],['mobile',390,844]]){
    await page.setViewportSize({width,height});if(width<1024){await page.getByRole('button',{name:'فتح القائمة الإدارية'}).click();await page.locator('dialog[open]').getByRole('button',{name:'الإعدادات',exact:true}).click();await page.waitForURL('**/admin/settings');await page.getByRole('button',{name:'فتح القائمة الإدارية'}).click();await page.locator('dialog[open]').getByRole('button',{name:'Meta Pixel',exact:true}).click();await page.waitForURL('**/admin/meta-pixel');await page.locator('[name="pixel_id"] ').waitFor();}assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' overflow');await page.screenshot({path:path.join(output,`${label}-meta.png`),fullPage:true});
  }
  await page.getByRole('button',{name:'اختبار الاتصال',exact:true}).click();await page.getByText('تم التحقق من الوصول للمعرّف فقط.',{exact:false}).waitFor();
  assert.equal(events.length,0);assert.equal(orders.size,0);assert.equal(pixelScripts,0);
  await page.goto(`http://127.0.0.1:5173/products/${product.slug}`);
  await page.getByRole('region',{name:'الموافقة على التتبع التسويقي'}).waitFor();await page.getByRole('button',{name:'شراء الآن',exact:true}).waitFor();
  assert.equal(pixelScripts,0);assert.equal(tracks('PageView').length,0);assert.equal(events.length,0);
  await page.screenshot({path:path.join(output,'mobile-consent.png'),fullPage:true});
  await page.getByRole('button',{name:'الموافقة على التتبع',exact:true}).click();await until(()=>tracks('PageView').length===1&&tracks('ViewContent').length===1);assert.equal(pixelScripts,1);
  await page.locator('[name="name"]').fill('Browser isolated verification');await page.locator('[name="phone"]').fill('0612345678');await page.locator('[name="city"]').fill('الرباط');await page.locator('[name="neighborhood"]').fill('أكدال');
  await until(()=>tracks('InitiateCheckout').length===1);assert.equal(tracks('Purchase').length,0);
  failOrder=true;await page.getByRole('button',{name:'شراء الآن',exact:true}).click();await page.getByRole('alert').waitFor();assert.equal(tracks('Purchase').length,0);assert.equal(orders.size,0);
  failOrder=false;await page.getByRole('button',{name:'شراء الآن',exact:true}).dblclick({delay:120});await until(()=>tracks('Purchase').length===1);assert.equal(orders.size,1,'An involuntary double click must create only one order');
  const first=tracks('Purchase')[0];assert.equal(first[4].eventID,[...orders.values()][0].event_id);assert.equal(first[3].currency,'MAD');assert.equal(first[3].value,price);
  await page.getByRole('button',{name:'شراء الآن',exact:true}).click();await until(()=>tracks('Purchase').length===2);assert.equal(orders.size,2);assert.notEqual(tracks('Purchase')[0][4].eventID,tracks('Purchase')[1][4].eventID);
  const purchaseCount=tracks('Purchase').length;await page.reload();await page.getByRole('button',{name:'شراء الآن',exact:true}).waitFor();await page.waitForTimeout(500);assert.equal(tracks('Purchase').length,purchaseCount);
  await page.getByRole('button',{name:'تفضيلات الخصوصية',exact:true}).click();await page.getByRole('button',{name:'سحب الموافقة',exact:true}).click();
  await until(()=>consent==='denied');assert(pixelCalls.some(a=>a[0]==='consent'&&a[1]==='revoke'));
  await page.locator('[name="name"]').fill('Browser isolated verification');await page.locator('[name="phone"]').fill('0612345678');await page.locator('[name="city"]').fill('الرباط');await page.locator('[name="neighborhood"]').fill('أكدال');
  await page.getByRole('button',{name:'شراء الآن',exact:true}).click();await until(()=>orders.size===3);await page.waitForTimeout(300);assert.equal(tracks('Purchase').length,purchaseCount);
  assert.deepEqual(errors,[]);
  console.log('Meta browser contract passed: standalone /admin/meta-pixel Sidebar navigation (desktop/mobile), active state, persisted reload, shared RTL form, token cleared/masked, no fake diagnostic event, consent gating, PageView/ViewContent/InitiateCheckout, Purchase only on order success, separate voluntary orders, IDs matched, reload deduplication and withdrawal with checkout still working. All writes and Meta SDK traffic intercepted.');
}catch(e){console.error('Browser diagnostics:',errors,events.map(e=>e.event_name),pixelCalls.map(a=>a[0]+':'+a[2]));throw e;}finally{await browser.close();}
