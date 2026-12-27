// Real React -> HTTP -> Laravel -> isolated MariaDB. No writes in electro_adam.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import React, { act } from 'react';

const backend=fileURLToPath(new URL('../backend/',import.meta.url));
const suffix=randomBytes(6).toString('hex'), database=`electro_adam_auth_test_${suffix}`;
const base='http://127.0.0.1:18081', origin='http://127.0.0.1:5173';
const email=`catalog-${suffix}@example.test`, password=randomBytes(24).toString('base64url')+'Aa9!';
const env={...process.env,APP_ENV:'testing',APP_DEBUG:'false',DB_DATABASE:database,APP_URL:base,
  BCRYPT_ROUNDS:'4',SESSION_DRIVER:'file',CACHE_STORE:'file',LOG_CHANNEL:'stderr',SESSION_COOKIE:`catalog_${suffix}`};
if (process.env.PRODUCT_TEST_SQLITE === '1') env.DB_CONNECTION='sqlite';
const setup=spawnSync('php',[path.join(backend,'tests/Support/product-catalog-mariadb.php')],{
  cwd:backend,env,input:JSON.stringify({action:'setup',database,email,password,member_email:`member-${suffix}@example.test`,member_password:randomBytes(24).toString('hex')}),encoding:'utf8',timeout:60000,
});
assert.equal(setup.status,0,setup.stderr);
assert.equal(JSON.parse(setup.stdout).products,0);
console.log(`Isolated ${env.DB_CONNECTION === 'sqlite' ? 'SQLite' : 'MariaDB'}: ${database}`);
const uploadDirectory=path.join(backend,'storage/framework/testing',database,'upload-tmp');
fs.mkdirSync(uploadDirectory,{recursive:true});
const server=spawn('php',['-d',`upload_tmp_dir=${uploadDirectory}`,'-d','display_errors=0','-S','127.0.0.1:18081',path.join(backend,'tests/Support/product-catalog-server.php')],{cwd:backend,env,stdio:'ignore'});
const nativeFetch=globalThis.fetch, jar=new Map();
let root,vite,dom,failApi=false;
async function request(route,options={}) {
  const headers=new Headers(options.headers); headers.set('Origin',origin); headers.set('Accept','application/json');
  if (options.credentials!=='omit' && jar.size) headers.set('Cookie',[...jar].map(([k,v])=>`${k}=${v}`).join('; '));
  const response=await nativeFetch(base+route,{...options,headers,signal:AbortSignal.timeout(10000)});
  if (route === '/api/v1/admin/products' && options.method === 'POST' && ![201,419].includes(response.status)) {
    console.log('Product response:', response.status, (await response.clone().text()).slice(0,1200));
  }
  for (const cookie of options.credentials === 'omit' ? [] : response.headers.getSetCookie()) {
    const pair=cookie.split(';')[0], equal=pair.indexOf('='); jar.set(pair.slice(0,equal),pair.slice(equal+1));
    if (dom && pair.startsWith('XSRF-TOKEN=')) document.cookie=pair+'; path=/';
  }
  return response;
}
async function until(predicate) {
  for(let i=0;i<150;i++) { await act(async()=>delay(25)); if(predicate()) return; }
  throw new Error('React state timeout: '+document.body.textContent.slice(-1200));
}
try {
  for(let i=0;i<60;i++) { try { if((await request('/up')).ok) break; } catch {} await delay(100); }
  assert.equal((await request('/api/v1/admin/products')).status,401);
  assert.equal((await request('/api/v1/admin/products',{method:'POST'})).status,419);
  await request('/sanctum/csrf-cookie');
  assert.equal((await request('/api/v1/admin/login',{method:'POST',headers:{'Content-Type':'application/json','X-XSRF-TOKEN':decodeURIComponent(jar.get('XSRF-TOKEN'))},body:JSON.stringify({email,password})})).status,200);
  dom=new JSDOM('<!doctype html><div id="root"></div>',{url:origin});
  globalThis.window=dom.window; globalThis.document=dom.window.document; globalThis.localStorage=dom.window.localStorage;
  Object.defineProperty(globalThis,'navigator',{value:window.navigator,configurable:true});
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  window.scrollTo=()=>{}; window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  globalThis.fetch=async(url,options)=>{
    assert.equal(new URL(url).origin,base);
    if(failApi && new URL(url).pathname==='/api/v1/products') return new Response('{}',{status:503,headers:{'Content-Type':'application/json'}});
    return request(new URL(url).pathname+new URL(url).search,options);
  };
  const {createRoot}=await import('react-dom/client');
  const {MemoryRouter,useLocation}=await import('react-router-dom');
  vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]},define:{'import.meta.env.VITE_ADMIN_API_BASE_URL':JSON.stringify(base)}});
  const {default:App}=await vite.ssrLoadModule('/src/App.jsx');
  function Location(){return React.createElement('output',{id:'location'},useLocation().pathname);}
  async function render(route){
    if(root) await act(async()=>root.unmount());
    root=createRoot(document.getElementById('root'));
    await act(async()=>root.render(React.createElement(MemoryRouter,{initialEntries:[route]},React.createElement(App),React.createElement(Location))));
  }
  async function type(selector,value){
    const input=document.querySelector(selector); assert(input,selector);
    await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new window.Event('input',{bubbles:true}));});
  }
  async function click(element){ assert(element); await act(async()=>element.dispatchEvent(new window.MouseEvent('click',{bubbles:true,cancelable:true}))); }
  async function createProduct(name,reference,active){
    reference=reference.toUpperCase();
    await render('/admin/products/add');
    await until(()=>document.querySelector('#product-category_id option') && !document.querySelector('button[type="submit"]').disabled);
    assert.equal(document.querySelectorAll('#product-category_id option').length,1);
    assert(document.querySelector('#product-category_id').value);
    await type('#product-name',name); await type('#product-reference',reference); await type('#product-brand','Integration');
    await type('#product-price','1400.50'); await type('#product-promotional_price','1200.25'); await type('#product-stock','12');
    if(!active) await click(document.querySelector('#product-is_active'));
    const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
    const input=document.querySelector('input[type="file"]');
    Object.defineProperty(input,'files',{configurable:true,value:[new File([image],'one.png',{type:'image/png'}),new File([image],'two.png',{type:'image/png'}),new File([image],'remove.png',{type:'image/png'})]});
    await act(async()=>input.dispatchEvent(new window.Event('change',{bubbles:true})));
    assert.equal(document.querySelectorAll('[aria-label^="تعيين الصورة"]').length,3);
    await click(document.querySelector('[aria-label="حذف الصورة 3"]'));
    assert.equal(document.querySelectorAll('[aria-label^="تعيين الصورة"]').length,2);
    await click(document.querySelector('[aria-label="تعيين الصورة 2 كرئيسية"]'));
    await type('#description_points-text','وصف محفوظ من النموذج');
    await type('#specifications-name','الوزن'); await type('#specifications-value','250 g');
    await type('#package_contents-text','كابل الشحن');
    await act(async()=>document.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
    await until(()=>document.getElementById('location').textContent==='/admin/products' && document.querySelector('tbody')?.textContent.includes(reference));
    const result=await (await request('/api/v1/admin/products?search='+reference)).json();
    assert.equal(result.data.length,1);
    const product=result.data[0]; assert.equal(product.name,name); assert.equal(product.images.length,2);
    assert.equal(product.price,'1400.50'); assert.equal(product.promotional_price,'1200.25');
    assert.deepEqual(product.description_points,['وصف محفوظ من النموذج']); assert.deepEqual(product.package_contents,['كابل الشحن']);
    assert.deepEqual(product.specifications,[{name:'الوزن',value:'250 g'}]);
    for(const img of product.images) assert.equal((await nativeFetch(img.url)).status,200);
    return product;
  }
  const active=await createProduct('درون اختبار معزول','UI-ACTIVE-'+suffix,true);
  await click([...document.querySelectorAll('tbody button')].find(button=>button.getAttribute('aria-label')?.includes('تعديل')));
  await until(()=>document.querySelector('h1')?.textContent.includes('تعديل المنتج') && document.querySelector('#product-name'));
  assert.equal(document.getElementById('location').textContent,`/admin/products/${active.id}/edit`);
  for(const key of ['name','reference','brand','category_id','price','promotional_price','stock']) assert.equal(document.getElementById('product-'+key).value,String(active[key]));
  for(const text of ['وصف محفوظ من النموذج','250 g','كابل الشحن']) assert(document.body.textContent.includes(text));
  await type('#product-name','اسم معدل محفوظ');
  await act(async()=>document.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  await until(()=>document.getElementById('location').textContent==='/admin/products' && document.body.textContent.includes('تم تحديث المنتج بنجاح'));
  let saved=(await (await request('/api/v1/admin/products/'+active.id)).json()).data;
  assert.equal(saved.name,'اسم معدل محفوظ'); assert.deepEqual(saved.images,active.images); assert.equal(saved.id,active.id);
  await render(`/admin/products/${active.id}/edit`); await until(()=>document.querySelector('#product-name'));
  assert.equal(document.querySelector('#product-name').value,saved.name);
  await type('#product-price','1600.50'); await type('#product-stock','19');
  await click(document.querySelector('[aria-label="تعيين الصورة 2 كرئيسية"]'));
  await click(document.querySelector('[aria-label="حذف الصورة 2"]'));
  const fileInput=document.querySelector('input[type="file"]');
  Object.defineProperty(fileInput,'files',{configurable:true,value:[new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')],'added.png',{type:'image/png'})]});
  await act(async()=>fileInput.dispatchEvent(new window.Event('change',{bubbles:true})));
  await type('#description_points-text','وصف إضافي بعد التعديل');
  await type('#specifications-name','البطارية'); await type('#specifications-value','5000 mAh');
  await type('#package_contents-text','ملحق جديد');
  await act(async()=>{const form=document.querySelector('form');form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));});
  await until(()=>document.getElementById('location').textContent==='/admin/products');
  saved=(await (await request('/api/v1/admin/products/'+active.id)).json()).data;
  assert.equal(saved.stock,19); assert.equal(saved.price,'1600.50'); assert.equal(saved.images.length,2);
  assert.equal(saved.images[0].id,active.images[1].id); assert.equal(saved.images[0].is_primary,true);
  assert(!saved.images.some(image=>image.id===active.images[0].id));
  assert.equal(saved.description_points.at(-1),'وصف إضافي بعد التعديل'); assert.equal(saved.specifications.at(-1).value,'5000 mAh');
  assert.equal((await (await request('/api/v1/admin/products')).json()).meta.total,1);
  Object.assign(active,saved);
  console.log('PASS edit button, authenticated ID load, all fields, name-only image preservation, price, stock, lists, add/remove/primary image, double submit, reload and unchanged product count');
  console.log('PASS Admin form -> multipart upload -> isolated SQL database -> redirect -> Admin table; images served by HTTP; all lists preserved');
  const inactive=await createProduct('درون غير نشط معزول','UI-INACTIVE-'+suffix,false);
  assert(document.querySelector('tbody').textContent.includes('غير نشط'));
  await render('/products');
  await until(()=>document.querySelector(`a[href="/products/${active.slug}"]`));
  assert(!document.querySelector(`a[href="/products/${inactive.slug}"]`));
  await click(document.querySelector(`a[href="/products/${active.slug}"]`));
  await until(()=>document.querySelector('h1')?.textContent===active.name);
  assert(document.body.textContent.includes('وصف محفوظ من النموذج')); assert(document.body.textContent.includes('250 g')); assert(document.body.textContent.includes('كابل الشحن'));
  for(const name of ['name','phone','city','neighborhood']) assert(document.querySelector(`input[name="${name}"]`));
  assert(document.querySelector('input[name="quantity"]') || document.querySelector('[aria-label*="الكمية"]'));
  await render('/'); await until(()=>document.querySelector(`a[href="/products/${active.slug}"]`));
  assert(!document.querySelector(`a[href="/products/${inactive.slug}"]`));
  await render('/search?q='+encodeURIComponent(active.reference)); await until(()=>document.querySelector(`a[href="/products/${active.slug}"]`));
  await render('/products/'+active.slug); await until(()=>document.querySelector('h1')?.textContent===active.name);
  const deactivate=Object.fromEntries(['name','reference','brand','category_id','price','promotional_price','stock'].map(key=>[key,active[key]]));
  assert.equal((await request('/api/v1/admin/products/'+active.id,{method:'PUT',headers:{'Content-Type':'application/json','X-XSRF-TOKEN':decodeURIComponent(jar.get('XSRF-TOKEN'))},body:JSON.stringify({...deactivate,is_active:false})})).status,200);
  await act(async()=>window.dispatchEvent(new window.Event('focus')));
  await until(()=>document.querySelector('h1')?.textContent==='المنتج غير موجود');
  await render('/admin/products/999999999/edit');
  await until(()=>document.querySelector('[role="alert"]')?.textContent==='المنتج غير موجود.');
  assert(!document.querySelector('#product-name'));
  await render('/products/'+inactive.slug); await until(()=>document.querySelector('[role="alert"]'));
  failApi=true; await render('/products'); await until(()=>document.querySelector('[role="alert"]'));
  assert.equal(document.querySelectorAll('article').length,0);
  console.log('PASS public catalogue, slug navigation, details, purchase fields, home offers, search, inactive 404 and API errors without fictitious fallback');
  console.log(`Test database retained for inspection: ${database}. Main catalogue unchanged.`);
} finally {
  if(root) await act(async()=>root.unmount());
  globalThis.fetch=nativeFetch;
  if(vite) await vite.close(); if(dom) dom.window.close(); server.kill();
}
