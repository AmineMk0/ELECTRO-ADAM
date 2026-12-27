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
const base='http://127.0.0.1:18082', origin='http://127.0.0.1:5173';
const email=`catalog-${suffix}@example.test`, password=randomBytes(24).toString('base64url')+'Aa9!';
const env={...process.env,APP_ENV:'testing',APP_DEBUG:'false',DB_DATABASE:database,APP_URL:base,
  BCRYPT_ROUNDS:'4',SESSION_DRIVER:'file',CACHE_STORE:'file',LOG_CHANNEL:'stderr',SESSION_COOKIE:`catalog_${suffix}`};
const setup=spawnSync('php',[path.join(backend,'tests/Support/product-catalog-mariadb.php')],{
  cwd:backend,env,input:JSON.stringify({action:'setup',database,email,password,member_email:`member-${suffix}@example.test`,member_password:randomBytes(24).toString('hex')}),encoding:'utf8',timeout:60000,
});
assert.equal(setup.status,0,setup.stderr);
assert.equal(JSON.parse(setup.stdout).products,0);
console.log(`Isolated MariaDB: ${database}`);
const uploadDirectory=path.join(backend,'storage/framework/testing',database,'upload-tmp');
fs.mkdirSync(uploadDirectory,{recursive:true});
const server=spawn('php',['-d',`upload_tmp_dir=${uploadDirectory}`,'-d','display_errors=0','-S','127.0.0.1:18082',path.join(backend,'tests/Support/product-catalog-server.php')],{cwd:backend,env,stdio:'ignore'});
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
  let selectedCategory;
  async function createProduct(name,reference,active){
    reference=reference.toUpperCase();
    await render('/admin/products/add');
    await until(()=>document.querySelector('#product-category_id option') && !document.querySelector('button[type="submit"]').disabled);
    assert(document.querySelectorAll('#product-category_id option').length >= 3);
    await select('#product-category_id',selectedCategory);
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
  async function select(selector,value) {
    const input=document.querySelector(selector); assert(input,selector);
    await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype,'value').set.call(input,String(value)); input.dispatchEvent(new window.Event('change',{bubbles:true}));});
  }
  async function submit(selector) {
    await act(async()=>document.querySelector(selector).dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  }
  async function createCategory(name) {
    await render('/admin/categories');
    await until(()=>document.querySelector('tbody')?.textContent.includes('Drones'));
    await click([...document.querySelectorAll('button')].find(button=>button.textContent==='إضافة تصنيف جديد'));
    await type('dialog[open] input[name="name"]',name);
    await submit('dialog[open] form');
    await until(()=>!document.querySelector('dialog[open]') && document.querySelector('tbody')?.textContent.includes(name));
    const response=await request('/api/v1/admin/categories'); assert.equal(response.status,200);
    const category=(await response.json()).data.find(c=>c.name===name); assert(category);
    assert.equal(category.status,'active'); assert.equal(category.image_path,null);
    return category;
  }
  const a=await createCategory('الدرونات — Électronique '+suffix);
  const b=await createCategory('Accessoires '+suffix);
  console.log('PASS React Admin category forms -> Laravel -> isolated MySQL persistence -> Admin list');
  await render('/catalogue');
  await until(()=>document.querySelector(`a[href="/category/${encodeURIComponent(a.slug)}"]`));
  await click(document.querySelector(`a[href="/category/${encodeURIComponent(a.slug)}"]`));
  await until(()=>document.body.textContent.includes('لا توجد منتجات في هذا التصنيف حالياً'));
  assert(!document.querySelector('article'));
  console.log('PASS public navigation and empty category message without fictional products');
  selectedCategory=a.id;
  const p=await createProduct('E88 Drone 4K — isolated UI test','CAT-'+suffix,true);
  assert.equal(p.category_id,a.id);
  await render('/category/'+encodeURIComponent(a.slug));
  await until(()=>document.querySelector(`a[href="/products/${p.slug}"]`));
  await render('/products'); await until(()=>document.querySelector(`a[href="/products/${p.slug}"]`));
  await render('/admin/products'); await until(()=>document.querySelector('tbody')?.textContent.includes(p.reference));
  await click(document.querySelector(`[aria-label="تعديل المنتج ${p.reference}"]`));
  await select('dialog[open] select[name="category_id"]',b.id);
  await submit('dialog[open] form');
  await until(()=>!document.querySelector('dialog[open]') && document.querySelector('tbody')?.textContent.includes(b.name));
  const moved=(await (await request('/api/v1/admin/products/'+p.id)).json()).data;
  assert.equal(moved.category_id,b.id);
  await render('/category/'+encodeURIComponent(a.slug));
  await until(()=>document.body.textContent.includes('لا توجد منتجات في هذا التصنيف حالياً'));
  await render('/category/'+encodeURIComponent(b.slug));
  await until(()=>document.querySelector(`a[href="/products/${p.slug}"]`));
  console.log('PASS Admin product creation and category edit; product moves between public category pages and remains in general catalogue');
  async function editCategory(category,name,status) {
    await render('/admin/categories');
    await until(()=>document.querySelector(`[aria-label="تعديل التصنيف ${category.display_id}"]`));
    await click(document.querySelector(`[aria-label="تعديل التصنيف ${category.display_id}"]`));
    await type('dialog[open] input[name="name"]',name);
    await select('dialog[open] select[name="is_active"]',status);
    await submit('dialog[open] form');
    await until(()=>!document.querySelector('dialog[open]') && document.querySelector('tbody')?.textContent.includes(name));
  }
  const renamed='ملحقات جديدة '+suffix;
  await editCategory(b,renamed,'active');
  await render('/catalogue'); await until(()=>document.body.textContent.includes(renamed));
  await editCategory(b,renamed,'inactive');
  await render('/catalogue'); await until(()=>document.querySelector(`a[href="/category/${encodeURIComponent(a.slug)}"]`));
  assert(!document.querySelector(`a[href="/category/${encodeURIComponent(b.slug)}"]`));
  await render('/category/'+encodeURIComponent(b.slug)); await until(()=>document.querySelector('[role="alert"]'));
  assert(!document.querySelector('article'));
  assert.equal((await request('/api/v1/admin/products/'+p.id)).status,200);
  await editCategory(b,renamed,'active');
  await render('/category/'+encodeURIComponent(b.slug)); await until(()=>document.querySelector(`a[href="/products/${p.slug}"]`));
  await request('/sanctum/csrf-cookie');
  const blocked=await request('/api/v1/admin/categories/'+b.id,{method:'DELETE',headers:{'X-XSRF-TOKEN':decodeURIComponent(jar.get('XSRF-TOKEN'))}});
  assert.equal(blocked.status,422);
  console.log('PASS Admin rename, disable, reactivate; inactive public URL blocked; associated product retained; linked deletion denied');
  console.log(`Isolated database retained: ${database}. Main electro_adam data unchanged.`);
} finally {
  if(root) await act(async()=>root.unmount());
  globalThis.fetch=nativeFetch;
  if(vite) await vite.close(); if(dom) dom.window.close(); server.kill();
}
