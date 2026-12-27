import {resolveAdminApiOrigin} from './adminApi.js';

export async function metaRequest(path,{body,signal}={}){
  const configured=import.meta.env?.VITE_API_BASE_URL || import.meta.env?.VITE_ADMIN_API_BASE_URL;
  const base=configured?resolveAdminApiOrigin(configured.trim()):window.location.origin;
  const headers={Accept:'application/json'};
  if(body){
    const csrf=await fetch(`${base}/sanctum/csrf-cookie`,{credentials:'include',signal,headers});
    if(!csrf.ok)throw new Error('تعذر بدء جلسة آمنة.');
    const token=document.cookie.split(';').map(v=>v.trim()).find(v=>v.startsWith('XSRF-TOKEN='));
    if(!token)throw new Error('تعذر تأكيد الجلسة الآمنة.');
    headers['X-XSRF-TOKEN']=decodeURIComponent(token.slice(11));headers['Content-Type']='application/json';
  }
  const response=await fetch(`${base}/api/v1/store/${path}`,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers,credentials:'include',cache:'no-store',signal});
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw new Error('تعذر تحميل تفضيلات الخصوصية.');
  return result;
}

const eventFields={PageView:'event_pageview_enabled',ViewContent:'event_viewcontent_enabled',InitiateCheckout:'event_initiatecheckout_enabled',Purchase:'event_purchase_enabled'};

export class MetaTracker{
  constructor({request=metaRequest,browser=()=>window}={}){
    this.request=request;this.browser=browser;this.config=null;this.active=false;this.seen=new Set();this.logical=new Map();this.initialized=new Set();this.revision=0;this.privacyEpoch=0;this.deniedLocally=false;
  }
  allowed(name){return this.active&&this.config?.consent==='granted'&&this.config?.tracking_enabled&&this.config?.[eventFields[name]]&&/^[1-9][0-9]{4,24}$/.test(this.config.pixel_id||'');}
  apply(config){
    if(config&&this.deniedLocally)config={...config,consent:'denied'};
    this.config=config;this.revision++;
    if(!this.active||config?.consent!=='granted'||!config.tracking_enabled||!config.pixel_enabled){this.revokePixel();return;}
    this.ensurePixel(config.pixel_id);
  }
  ensurePixel(id){
    if(!/^[1-9][0-9]{4,24}$/.test(id||''))return;
    const w=this.browser(),d=w.document;
    if(!w.fbq){const q=function(){q.callMethod?q.callMethod.apply(q,arguments):q.queue.push(arguments);};q.push=q;q.loaded=true;q.version='2.0';q.queue=[];w.fbq=q;w._fbq ||= q;}
    w.fbq('consent','grant');
    if(!this.initialized.has(id)){w.fbq('set','autoConfig',false,id);w.fbq('init',id);this.initialized.add(id);}
    if(!d.getElementById('electro-adam-meta-pixel')){const script=d.createElement('script');script.id='electro-adam-meta-pixel';script.async=true;script.src='https://connect.facebook.net/en_US/fbevents.js';d.head.appendChild(script);}
  }
  revokePixel(){const w=this.browser();if(w.fbq)w.fbq('consent','revoke');}
  stop(){this.active=false;this.revision++;this.privacyEpoch++;this.revokePixel();}
  async refresh(){const epoch=this.privacyEpoch;const {data}=await this.request('meta-config');if(epoch===this.privacyEpoch&&this.active)this.apply(data);return this.config;}
  revokeNow(){this.deniedLocally=true;this.privacyEpoch++;this.config={...this.config,consent:'denied'};this.revision++;this.revokePixel();this.clearMetaCookies();}
  acceptSavedConsent(){this.deniedLocally=false;this.privacyEpoch++;}
  clearMetaCookies(){const w=this.browser();for(const name of ['_fbp','_fbc']){w.document.cookie=`${name}=; Max-Age=0; Path=/; SameSite=Lax`;const parts=w.location.hostname.split('.');for(let i=0;i<parts.length-1;i++)w.document.cookie=`${name}=; Max-Age=0; Path=/; Domain=.${parts.slice(i).join('.')}; SameSite=Lax`;}}
  metadata(){
    if(!this.active||this.config?.consent!=='granted'||!this.config?.tracking_enabled)return {};
    const w=this.browser(),result={marketing_consent:true,meta_source_path:w.location.pathname};
    for(const key of ['fbp','fbc']){const value=w.document.cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith(`_${key}=`))?.slice(5);if(value&&/^fb\.[0-9]{1,3}\.[0-9]{10,16}\.[A-Za-z0-9_-]{1,300}$/.test(value))result[`meta_${key}`]=value;}
    return result;
  }
  pixel(descriptor){
    if(!descriptor||!this.allowed(descriptor.event_name)||!this.config.pixel_enabled||!descriptor.pixel_enabled||descriptor.pixel_id!==this.config.pixel_id)return false;
    const key=`${descriptor.pixel_id}:${descriptor.event_name}:${descriptor.event_id}`,w=this.browser();
    if(this.seen.has(key))return false;
    try{if(w.sessionStorage.getItem(`ea-meta:${key}`))return false;}catch{/* memory deduplication remains available */}
    this.ensurePixel(descriptor.pixel_id);this.seen.add(key);
    // The event ID is a fourth-argument Pixel option, never a custom-data field.
    w.fbq('trackSingle',descriptor.pixel_id,descriptor.event_name,descriptor.custom_data,{eventID:descriptor.event_id});
    try{w.sessionStorage.setItem(`ea-meta:${key}`,'1');}catch{/* storage may be unavailable */}
    return true;
  }
  async event(name,key,product,quantity=1){
    if(!this.allowed(name)||(!this.config.pixel_enabled&&!this.config.capi_enabled))return;
    const logical=`${this.config.pixel_id}:${name}:${key}`;
    if(this.logical.has(logical))return this.logical.get(logical);
    const eventId=this.browser().crypto.randomUUID();
    const promise=(async()=>{
      try{
        const metadata=this.metadata();
        const {tracking}=await this.request('meta-events',{body:{event_name:name,event_id:eventId,source_path:this.browser().location.pathname,
          ...(product?{product_id:Number(product.id),quantity:Math.min(9999,Math.max(1,Number(quantity)||1))}:{}),
          ...(metadata.meta_fbp?{meta_fbp:metadata.meta_fbp}:{}),...(metadata.meta_fbc?{meta_fbc:metadata.meta_fbc}:{})}});
        this.pixel(tracking);
      }catch{/* Analytics must not interfere with navigation, input or ordering. */}
    })();
    this.logical.set(logical,promise);return promise;
  }
  async purchase(descriptor){
    if(!descriptor||descriptor.event_name!=='Purchase')return;
    try{await this.refresh();this.pixel(descriptor);}catch{/* CAPI delivery is independent from browser response handling. */}
  }
}

export const metaTracking=new MetaTracker();
