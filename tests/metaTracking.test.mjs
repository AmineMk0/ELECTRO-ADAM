import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {webcrypto} from 'node:crypto';
import {MetaTracker} from '../src/services/metaTracking.js';

const config={pixel_id:'123456789012345',tracking_enabled:true,pixel_enabled:true,capi_enabled:true,consent:'granted',event_pageview_enabled:true,event_viewcontent_enabled:true,event_initiatecheckout_enabled:true,event_purchase_enabled:true};
function harness(initial=config){
  const dom=new JSDOM('<head></head><body></body>',{url:'http://127.0.0.1:5173/products/drone?q=never-send-this'}),w=dom.window;
  Object.defineProperty(w,'crypto',{value:webcrypto});const calls=[],requests=[];w.fbq=(...args)=>calls.push(args);
  const tracker=new MetaTracker({browser:()=>w,request:async(path,options={})=>{requests.push({path,options});if(path==='meta-config')return {data:initial};return {tracking:{event_name:options.body.event_name,event_id:options.body.event_id,pixel_id:config.pixel_id,pixel_enabled:true,custom_data:{currency:'MAD',value:100,content_ids:['7']}}};}});
  tracker.active=true;return {dom,w,calls,requests,tracker};
}

test('unknown/denied consent, global disable and browser disable never inject a Pixel or track before consent',async()=>{
  for(const settings of [{...config,consent:'unknown'},{...config,consent:'denied'},{...config,tracking_enabled:false},{...config,pixel_enabled:false}]){
    const h=harness(settings);h.tracker.apply(settings);await h.tracker.event('PageView','route');
    assert.equal(h.w.document.querySelectorAll('script').length,0);assert.equal(h.calls.filter(c=>c[0]==='trackSingle').length,0);
    if(settings.consent!=='granted'||!settings.tracking_enabled){assert.equal(h.requests.length,0);assert.deepEqual(h.tracker.metadata(),{});}
    h.dom.window.close();
  }
});

test('one Pixel script/init and one logical event across rerenders; IDs are passed as eventID options and source URLs exclude queries',async()=>{
  const h=harness();h.tracker.apply(config);h.tracker.apply(config);
  await Promise.all([h.tracker.event('PageView','route1'),h.tracker.event('PageView','route1')]);
  assert.equal(h.requests.filter(r=>r.path==='meta-events').length,1);
  assert.equal(h.calls.filter(c=>c[0]==='init').length,1);assert.equal(h.w.document.querySelectorAll('#electro-adam-meta-pixel').length,1);
  const event=h.calls.find(c=>c[0]==='trackSingle'),sent=h.requests[0].options.body;
  assert.equal(event[2],'PageView');assert.equal(event[4].eventID,sent.event_id);assert.equal(sent.source_path,'/products/drone');
  assert.equal(JSON.stringify(sent).includes('never-send-this'),false);assert.equal('event_id' in event[3],false);
  await h.tracker.event('PageView','route2');assert.equal(h.calls.filter(c=>c[0]==='trackSingle').length,2);h.dom.window.close();
});

test('ViewContent and InitiateCheckout are emitted once per semantic key and respect independent switches',async()=>{
  const h=harness();h.tracker.apply(config);
  await h.tracker.event('ViewContent','route:7',{id:'7'});await h.tracker.event('ViewContent','route:7',{id:'7'});
  for(let i=0;i<10;i++)await h.tracker.event('InitiateCheckout','form1',{id:'7'},2);
  assert.deepEqual(h.calls.filter(c=>c[0]==='trackSingle').map(c=>c[2]),['ViewContent','InitiateCheckout']);
  assert.equal(h.requests[1].options.body.quantity,2);
  h.tracker.apply({...config,event_viewcontent_enabled:false,event_initiatecheckout_enabled:false});
  await h.tracker.event('ViewContent','route:new',{id:'7'});await h.tracker.event('InitiateCheckout','form2',{id:'7'},3);
  assert.equal(h.requests.length,2);h.dom.window.close();
});

test('Purchase requires a server descriptor, is stable across retries/remounts, and a deliberate new order has a new event',async()=>{
  const h=harness();h.tracker.apply(config);
  await h.tracker.purchase(null);assert.equal(h.calls.filter(c=>c[0]==='trackSingle').length,0);
  const descriptor={event_name:'Purchase',event_id:webcrypto.randomUUID(),pixel_id:config.pixel_id,pixel_enabled:true,custom_data:{value:151,currency:'MAD',content_ids:['7'],content_type:'product',num_items:2}};
  await h.tracker.purchase(descriptor);await h.tracker.purchase(descriptor);
  assert.equal(h.calls.filter(c=>c[0]==='trackSingle').length,1);
  const another=new MetaTracker({browser:()=>h.w,request:async()=>({data:config})});another.active=true;another.apply(config);await another.purchase(descriptor);
  assert.equal(h.calls.filter(c=>c[0]==='trackSingle').length,1);
  await another.purchase({...descriptor,event_id:webcrypto.randomUUID()});
  assert.equal(h.calls.filter(c=>c[0]==='trackSingle').length,2);
  assert.deepEqual(h.calls.find(c=>c[0]==='trackSingle')[3],descriptor.custom_data);h.dom.window.close();
});

test('withdrawal is immediate and stale config/event responses cannot re-enable Pixel or send pending Purchase',async()=>{
  const h=harness();h.tracker.apply(config);let release;
  h.tracker.request=async()=>new Promise(resolve=>{release=resolve;});
  const refresh=h.tracker.refresh();h.tracker.revokeNow();release({data:config});await refresh;
  assert.equal(h.tracker.config.consent,'denied');assert.deepEqual(h.tracker.metadata(),{});
  h.tracker.apply(config);assert.equal(h.tracker.config.consent,'denied');
  h.tracker.pixel({event_name:'Purchase',event_id:webcrypto.randomUUID(),pixel_id:config.pixel_id,pixel_enabled:true,custom_data:{}});
  assert.equal(h.calls.filter(c=>c[0]==='trackSingle').length,0);
  h.tracker.acceptSavedConsent();h.tracker.apply(config);assert.equal(h.tracker.allowed('Purchase'),true);
  h.tracker.stop();assert.equal(h.tracker.allowed('Purchase'),false);h.dom.window.close();
});

test('Meta/adblock/network errors never reject checkout tracking callers and CAPI-only mode sends no browser Pixel',async()=>{
  const h=harness({...config,pixel_enabled:false});h.tracker.apply({...config,pixel_enabled:false});
  await h.tracker.event('PageView','route');assert.equal(h.requests.length,1);assert.equal(h.w.document.querySelectorAll('script').length,0);
  h.tracker.request=async()=>{throw new Error('offline');};
  await assert.doesNotReject(()=>h.tracker.event('ViewContent','route2',{id:'7'}));
  await assert.doesNotReject(()=>h.tracker.purchase({event_name:'Purchase'}));h.dom.window.close();
});
