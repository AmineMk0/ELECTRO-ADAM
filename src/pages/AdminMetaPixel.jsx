import {useEffect,useState} from 'react';
import {Radar} from 'lucide-react';
import AdminLayout from '../components/admin/AdminLayout';
import MetaSettingsPanel from '../components/admin/MetaSettingsPanel';
import {catalogRequest} from '../services/catalogApi';

export default function AdminMetaPixel({preview,user}){
  const [newOrderCount,setNewOrderCount]=useState('—');
  useEffect(()=>{
    const title=document.title;
    document.title='Meta Pixel | إلكترو آدم';
    const controller=new AbortController();
    catalogRequest('admin/settings',{admin:true,signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setNewOrderCount(result.new_order_count ?? '—');})
      .catch(()=>{/* The shared badge must not prevent access to Meta configuration. */});
    return()=>{controller.abort();document.title=title;};
  },[]);
  return <AdminLayout preview={preview} user={user} active="meta-pixel" newOrderCount={newOrderCount}>
    {({logoutError})=><main className="mx-auto max-w-[1500px] space-y-5 p-3 sm:p-5">
      <section><h1 className="flex items-center gap-3 text-xl font-bold leading-9 sm:text-2xl"><Radar size={28}/>Meta Pixel</h1><p className="text-xs font-semibold leading-7 text-slate-500 sm:text-sm">إدارة التتبع والأحداث وإعدادات Conversions API</p></section>
      {logoutError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{logoutError}</p>}
      <section className="min-w-0 rounded-2xl border border-[#e9edf5] bg-white p-4 shadow-[0_3px_12px_#123a7010] sm:p-5"><MetaSettingsPanel/></section>
    </main>}
  </AdminLayout>;
}
