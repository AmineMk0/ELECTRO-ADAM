import { createContext, useContext, useEffect, useState } from 'react';
import { catalogRequest } from '../services/catalogApi';

const StoreSettingsContext=createContext(null);
export const useStoreSettings=()=>useContext(StoreSettingsContext);

export function StoreSettingsProvider({children}){
  const [settings,setSettings]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    catalogRequest('store/settings',{signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setSettings(r.data);})
      .catch(()=>{if(!controller.signal.aborted){setSettings(null);setError('تعذر تحميل إعدادات المتجر. يرجى إعادة المحاولة.');}})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[revision]);
  useEffect(()=>{const refresh=()=>{if(!document.hidden)setRevision(r=>r+1);};window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[]);
  return <StoreSettingsContext.Provider value={{settings,loading,error,refresh:()=>setRevision(r=>r+1)}}>{children}</StoreSettingsContext.Provider>;
}

export function shippingDescription(settings){
  if(!settings?.configured)return 'التوصيل بالمجان، و الدفع عند الاستلام';
  const shipping=settings.free_shipping || Number(settings.delivery_fee)===0?'التوصيل بالمجان':settings.free_shipping_threshold!==null?`توصيل مجاني ابتداءً من ${settings.free_shipping_threshold} DH`:`التوصيل: ${settings.delivery_fee} DH`;
  return `${shipping}${settings.cod_enabled?'، و الدفع عند الاستلام':' — الدفع عند الاستلام غير متاح مؤقتاً'}`;
}
