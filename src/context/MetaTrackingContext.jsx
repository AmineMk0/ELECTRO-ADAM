import {createContext,useContext,useEffect,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {metaTracking,metaRequest} from '../services/metaTracking';

const Context=createContext(null);
export const useMetaTracking=()=>useContext(Context);

export function MetaTrackingProvider({children}){
  const location=useLocation(),[config,setConfig]=useState(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const lock=useRef(false),channel=useRef(null);
  const reload=async()=>{try{const data=await metaTracking.refresh();setConfig(data);}catch{metaTracking.apply(null);setConfig(null);}};
  useEffect(()=>{
    metaTracking.active=true;
    reload();
    const focus=()=>{if(!document.hidden)reload();};window.addEventListener('focus',focus);
    const timer=setInterval(focus,30000);
    if(typeof BroadcastChannel!=='undefined'){channel.current=new BroadcastChannel('ea-meta-consent');channel.current.onmessage=e=>{if(e.data?.granted)metaTracking.acceptSavedConsent();else metaTracking.revokeNow();reload();};}
    return()=>{metaTracking.stop();clearInterval(timer);window.removeEventListener('focus',focus);channel.current?.close();};
  },[]);
  useEffect(()=>{reload();},[location.key,location.pathname]);
  useEffect(()=>{if(config?.consent==='granted')metaTracking.event('PageView',`${location.key}:${location.pathname}`);},[config,location.key,location.pathname]);
  async function choose(granted){
    if(lock.current)return;lock.current=true;setBusy(true);setOpen(true);setError('');
    if(!granted){metaTracking.revokeNow();setConfig(c=>({...c,consent:'denied'}));}
    try{await metaRequest('marketing-consent',{body:{granted}});if(granted)metaTracking.acceptSavedConsent();await reload();setOpen(false);channel.current?.postMessage({granted});}
    catch{setError(granted?'تعذر حفظ تفضيل الخصوصية. يرجى إعادة المحاولة. لن يُفعّل التتبع دون موافقة محفوظة.':'توقف تتبع المتصفح، لكن تعذر تأكيد تفضيل الرفض على الخادم. أعد المحاولة لإلغاء الإرسالات المعلقة.');}
    finally{lock.current=false;setBusy(false);}
  }
  const show=(config?.tracking_enabled&&(config.pixel_enabled||config.capi_enabled)&&config.pixel_id&&(config.consent==='unknown'||open))||open;
  return <Context.Provider value={{config,tracker:metaTracking}}>{children}
    {(config?.tracking_enabled||config?.consent==='granted'||config?.consent==='denied') && <button type="button" onClick={()=>setOpen(true)} className="fixed bottom-5 left-4 z-30 min-h-10 rounded-xl border border-blue-100 bg-white px-3 py-2 text-xs font-bold text-brand shadow-sm">تفضيلات الخصوصية</button>}
    {show && <section dir="rtl" aria-label="الموافقة على التتبع التسويقي" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-4xl rounded-2xl border border-[#d5dce8] bg-white p-4 text-brand shadow-xl sm:p-5"><h2 className="text-sm font-bold">خصوصيتك واختيارك</h2><p className="mt-2 text-xs leading-7">بعد موافقتك، نستخدم Meta لقياس الصفحات والمنتجات وبدء الطلب والشراء. قد نرسل عنوان IP ومعلومات المتصفح ورقم الهاتف بعد تجزئته لتسجيل الشراء. يمكنك الرفض أو سحب الموافقة في أي وقت دون التأثير على الطلب.</p><Link to="/info/privacy" className="text-xs underline">سياسة الخصوصية</Link><div className="mt-3 flex flex-wrap gap-3"><button type="button" disabled={busy} onClick={()=>choose(true)} className="min-h-11 rounded-xl bg-orange px-5 py-2 text-sm font-bold text-white disabled:opacity-50">الموافقة على التتبع</button><button type="button" disabled={busy} onClick={()=>choose(false)} className="min-h-11 rounded-xl border border-brand bg-white px-5 py-2 text-sm font-bold disabled:opacity-50">{config?.consent==='granted'?'سحب الموافقة':'رفض التتبع'}</button>{config?.consent!=='unknown' && <button type="button" disabled={busy} onClick={()=>setOpen(false)} className="min-h-11 px-3 text-sm underline">إغلاق</button>}</div>{error && <p role="alert" className="mt-2 text-xs leading-6 text-red-700">{error}</p>}</section>}
  </Context.Provider>;
}
