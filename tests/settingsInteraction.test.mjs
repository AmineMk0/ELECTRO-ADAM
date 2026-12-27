import test,{before,after,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import React,{act} from 'react';

const dom=new JSDOM('<div id="root"></div>',{url:'http://127.0.0.1:5173',pretendToBeVisual:true});
globalThis.window=dom.window;globalThis.document=dom.window.document;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
window.HTMLDialogElement.prototype.close=function(){this.open=false;};window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
const {createRoot}=await import('react-dom/client');const {MemoryRouter}=await import('react-router-dom');
let server,AdminSettings,Provider,OrderForm,Header,Footer,Contact,root,settings,calls,fail,release;
const originalFetch=globalThis.fetch;
// Isolated API contract, not an application data source or a persisted shop record.
const defaults={configured:false,name:'إلكترو آدم',phone:'+212703505900',whatsapp:'212703505900',email:'elhoudjiadam@gmail.com',address:null,
  facebook_url:null,instagram_url:null,tiktok_url:null,logo_url:null,orders_enabled:true,max_quantity:99,confirmation_message:'تم التسجيل',
  cod_enabled:true,delivery_fee:'0.00',free_shipping:true,free_shipping_threshold:null,delivery_estimate:'24 إلى 72 ساعة'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
before(async()=>{
  server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
  ({default:AdminSettings}=await server.ssrLoadModule('/src/pages/AdminSettings.jsx'));
  ({StoreSettingsProvider:Provider}=await server.ssrLoadModule('/src/context/StoreSettingsContext.jsx'));
  ({default:OrderForm}=await server.ssrLoadModule('/src/components/product/OrderForm.jsx'));
  ({default:Header}=await server.ssrLoadModule('/src/components/layout/Header.jsx'));
  ({default:Footer}=await server.ssrLoadModule('/src/components/layout/Footer.jsx'));
  ({default:Contact}=await server.ssrLoadModule('/src/pages/Contact.jsx'));
});
afterEach(async()=>{if(root){await act(async()=>root.unmount());root=null;}globalThis.fetch=originalFetch;});
after(async()=>{await server.close();dom.window.close();});
async function setup(publicPage=false){
  calls=[];fail=false;release=null;settings={...defaults};
  document.cookie='XSRF-TOKEN=test-token; path=/';
  globalThis.fetch=async(url,options={})=>{
    const path=new URL(url).pathname;calls.push({path,options});
    if(path==='/sanctum/csrf-cookie')return new Response(null,{status:204});
    if(path.endsWith('/store/settings')){assert.equal(options.credentials,'omit');return fail?json({},503):json({data:settings});}
    if(path.endsWith('/admin/settings')){
      if(options.method==='POST'){
        assert.equal(options.credentials,'include');assert.equal(options.headers['X-XSRF-TOKEN'],'test-token');
        assert.equal(options.body.get('_method'),'PUT');
        if(release)await new Promise(resolve=>{release.resolve=resolve;});
        if(fail)return json({errors:{name:['تعذر الحفظ']}},422);
        Object.entries(Object.fromEntries(options.body)).forEach(([k,v])=>{if(k!=='_method')settings[k]=v;});settings.configured=true;
        return json({data:settings,message:'تم حفظ الإعدادات بنجاح.'});
      }
      return json({data:settings});
    }
    throw new Error('Unexpected request: '+path);
  };
  root=createRoot(document.getElementById('root'));
  const page=publicPage?React.createElement(Provider,null,React.createElement(Header,{count:0,onCart(){}}),React.createElement(Contact),React.createElement(OrderForm,{product:{id:'7',price:50,stock:10}}),React.createElement(Footer)):React.createElement(AdminSettings,{user:{id:101,name:'Memory Admin',email:'admin@example.test'}});
  await act(async()=>root.render(React.createElement(MemoryRouter,null,page)));
}
async function type(name,value){const el=document.querySelector(`[name="${name}"]`);const setter=Object.getOwnPropertyDescriptor(el.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype,'value').set;await act(async()=>{setter.call(el,value);el.dispatchEvent(new window.Event('input',{bubbles:true}));});}
async function clickTab(id){await act(async()=>document.getElementById(`tab-${id}`).click());}

test('settings load, preserve drafts across tabs and prevent double submission while saving only the selected section',async()=>{
  await setup();assert.equal(document.querySelector('[name="name"]').value,defaults.name);
  await type('name','اسم محفوظ');await clickTab('delivery');await type('delivery_fee','20.00');await clickTab('store');
  assert.equal(document.querySelector('[name="name"]').value,'اسم محفوظ');
  release={};const form=document.querySelector('#panel-store form');
  await act(async()=>{form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));});
  assert.equal(calls.filter(c=>c.path.endsWith('/admin/settings')&&c.options.method==='POST').length,1);
  assert(document.querySelector('#panel-store button').disabled);
  await act(async()=>{release.resolve();release=null;await new Promise(r=>setTimeout(r,20));});
  const write=calls.find(c=>c.options.method==='POST');assert.equal(write.options.body.get('name'),'اسم محفوظ');assert.equal(write.options.body.has('delivery_fee'),false);
  assert(document.querySelector('main').textContent.includes('تم حفظ الإعدادات بنجاح.'));
  await clickTab('delivery');assert.equal(document.querySelector('[name="delivery_fee"]').value,'20.00');
  fail=true;await act(async()=>document.querySelector('#panel-delivery form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  assert(document.querySelector('[role="alert"]').textContent.includes('تعذر الحفظ'));assert.equal(document.querySelector('[name="delivery_fee"]').value,'20.00');
});

test('public components refresh real API settings, disable checkout without hiding products, and show delivery estimates',async()=>{
  await setup(true);
  settings={...settings,configured:true,name:'اسم عام',phone:'+212611223344',whatsapp:'212611223344',email:'contact@example.test',address:'عنوان محفوظ',orders_enabled:false,
    facebook_url:'https://facebook.com/shop',instagram_url:'https://instagram.com/shop',delivery_fee:'20.00',free_shipping:false,delivery_estimate:'يومان إلى أربعة أيام'};
  await act(async()=>{window.dispatchEvent(new window.Event('focus'));});
  assert(document.querySelector('footer').textContent.includes('اسم عام'));assert(document.querySelector('a[href="mailto:contact@example.test"]'));
  assert(document.querySelector('a[href="https://wa.me/212611223344"]'));assert(document.querySelector('a[href="https://facebook.com/shop"]'));
  assert(document.querySelector('form[aria-labelledby="order-heading"] fieldset').disabled);
  assert(document.body.textContent.includes('استقبال الطلبات متوقف مؤقتاً'));
  assert(document.body.textContent.includes('يومان إلى أربعة أيام'));assert(document.body.textContent.includes('70.00 DH'));
  settings={...settings,orders_enabled:true,max_quantity:3};await act(async()=>{window.dispatchEvent(new window.Event('focus'));});
  assert.equal(document.querySelector('form[aria-labelledby="order-heading"] fieldset').disabled,false);
  assert.equal(document.querySelector('[name="quantity"]').max,'3');
  fail=true;await act(async()=>{window.dispatchEvent(new window.Event('focus'));});
  assert(document.querySelector('form[aria-labelledby="order-heading"] fieldset').disabled);
  assert(document.body.textContent.includes('تعذر تحميل إعدادات المتجر'));
});
