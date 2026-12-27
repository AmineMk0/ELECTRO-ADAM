import MetaSettingsPanel from '../components/admin/MetaSettingsPanel';
import {useEffect,useRef,useState} from 'react';
import {Settings,Store,ShoppingCart,Truck,ShieldCheck,Upload} from 'lucide-react';
import AdminLayout from '../components/admin/AdminLayout';
import BrandLogo from '../components/common/BrandLogo';
import {catalogRequest} from '../services/catalogApi';
import {saveSettingsRequest} from '../services/settingsApi';

const panel='min-w-0 rounded-2xl border border-[#e9edf5] bg-white p-4 shadow-[0_3px_12px_#123a7010] sm:p-5';
const input='mt-2 min-h-11 w-full min-w-0 rounded-xl border border-[#d5dce8] bg-white px-3 py-2 text-sm font-normal';
const button='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-orange px-5 py-2 text-sm font-bold text-white disabled:opacity-50';
const tabs=[['store','معلومات المتجر',Store],['orders','إعدادات الطلبات',ShoppingCart],['delivery','التوصيل والدفع',Truck],['account','الحساب والأمان',ShieldCheck],['meta','Meta Pixel',ShieldCheck]];
const storeFields=[['name','اسم المتجر','text',100],['phone','رقم الهاتف','tel',24],['whatsapp','رقم واتساب (دولي دون + أو مسافات)','tel',15],['email','البريد الإلكتروني للتواصل','email',254],['address','عنوان المتجر (اختياري)','text',500],['facebook_url','رابط Facebook','url',500],['instagram_url','رابط Instagram','url',500],['tiktok_url','رابط TikTok','url',500]];
const sections={store:storeFields.map(f=>f[0]),orders:['orders_enabled','max_quantity','confirmation_message'],delivery:['cod_enabled','delivery_fee','free_shipping','free_shipping_threshold','delivery_estimate']};
// In-memory unsaved store fields only. Passwords, files and profile fields are never cached.
const drafts=new Map();

function Field({label,name,value,onChange,type='text',...props}){
  return <label className="block min-w-0 text-xs font-bold">{label}<input name={name} className={input} type={type} value={value??''} onInvalid={e=>e.target.setCustomValidity('يرجى التحقق من هذا الحقل.')} onChange={e=>{e.target.setCustomValidity('');onChange(e.target.value);}} {...props}/></label>;
}
function Toggle({label,name,checked,onChange}){
  return <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-[#f7f9fd] px-3 py-2 text-sm font-bold"><span>{label}</span><input name={name} type="checkbox" className="size-5 accent-[#ff8a00]" checked={Boolean(checked)} onChange={e=>onChange(e.target.checked)}/></label>;
}

export default function AdminSettings({preview,user}){
  const [tab,setTab]=useState('store'),[draft,setDraft]=useState(null),[saved,setSaved]=useState(null),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState('');
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[success,setSuccess]=useState(''),[revision,setRevision]=useState(0);
  const [account,setAccount]=useState(user),[profile,setProfile]=useState({name:user?.name || '',email:user?.email || ''});
  const [password,setPassword]=useState({current_password:'',password:'',password_confirmation:''});
  const [logo,setLogo]=useState(null),[logoPreview,setLogoPreview]=useState('');
  const [orderCount,setOrderCount]=useState('—');
  const lock=useRef(false),fileInput=useRef(null),draftKey=String(user?.id || '');
  useEffect(()=>{const old=document.title;document.title='الإعدادات | إلكترو آدم';return()=>{document.title=old;};},[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setLoadError('');
    catalogRequest('admin/settings',{admin:true,signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted){setSaved(r.data);setDraft({...r.data,...drafts.get(draftKey)});setOrderCount(r.new_order_count ?? '—');}})
      .catch(()=>{if(!controller.signal.aborted)setLoadError('تعذر تحميل الإعدادات. يرجى إعادة المحاولة.');})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[revision,draftKey]);
  useEffect(()=>{
    const warn=e=>{if(Object.keys(drafts.get(draftKey)||{}).length){e.preventDefault();e.returnValue='';}};
    window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
  },[draftKey]);
  useEffect(()=>{if(!logo){setLogoPreview('');return;}const url=URL.createObjectURL(logo);setLogoPreview(url);return()=>URL.revokeObjectURL(url);},[logo]);
  function change(key,value){setDraft(d=>({...d,[key]:value}));drafts.set(draftKey,{...drafts.get(draftKey),[key]:value});setSuccess('');}
  async function run(action,work){
    if(lock.current)return;lock.current=true;setBusy(action);setError('');setSuccess('');
    try{await work();}catch(e){setError(e.errors?Object.values(e.errors).join(' '):e.status===401?'انتهت الجلسة. يرجى تسجيل الدخول مجدداً.':e.status===429?'تمت محاولات كثيرة. يرجى الانتظار دقيقة والمحاولة مجدداً.':'تعذر حفظ التغييرات. يرجى المحاولة مجدداً.');}
    finally{lock.current=false;setBusy('');}
  }
  function saveSection(event,section){
    event.preventDefault();run(section,async()=>{
      const payload=Object.fromEntries(sections[section].map(key=>[key,draft[key]]));
      const result=await saveSettingsRequest('settings',payload);setSaved(result.data);
      setDraft(d=>({...d,...Object.fromEntries(sections[section].map(key=>[key,result.data[key]]))}));
      const cache={...drafts.get(draftKey)};sections[section].forEach(k=>delete cache[k]);drafts.set(draftKey,cache);setSuccess(result.message);
    });
  }
  const saving=Boolean(busy);
  return <AdminLayout preview={preview} user={account} active="settings" newOrderCount={orderCount}>{({logoutError})=><main className="mx-auto max-w-[1500px] space-y-5 p-3 sm:p-5">
    <section><h1 className="flex items-center gap-3 text-xl font-bold leading-9 sm:text-2xl"><Settings size={28}/>الإعدادات</h1><p className="text-xs font-semibold leading-7 text-slate-500 sm:text-sm">إدارة المتجر والطلبات والتوصيل وأمان الحساب</p></section>
    <div role="tablist" aria-label="أقسام الإعدادات" className="grid grid-cols-2 gap-2 lg:grid-cols-5">{tabs.map(([id,label,Icon])=><button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={tab===id} aria-controls={`panel-${id}`} disabled={saving} onClick={()=>{setTab(id);setError('');setSuccess('');}} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold transition-colors sm:text-sm ${tab===id?'border-orange bg-orange text-white':'border-[#e9edf5] bg-white hover:bg-blue-50'}`}><Icon size={19}/>{label}</button>)}</div>
    {loading && <p role="status" className="text-sm text-slate-500">جارٍ تحميل الإعدادات...</p>}
    {(loadError || error || logoutError) && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm leading-7 text-red-700">{loadError || error || logoutError}{loadError && <button type="button" onClick={()=>setRevision(r=>r+1)} className="mr-3 underline">إعادة المحاولة</button>}</p>}
    {success && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{success}</p>}
    {draft && !loading && !loadError && <>
    <section id="panel-store" role="tabpanel" aria-labelledby="tab-store" hidden={tab!=='store'} className={panel}>
      <h2 className="mb-5 text-base font-bold">معلومات المتجر</h2>
      <form onSubmit={e=>saveSection(e,'store')}><fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">{storeFields.map(([name,label,type,maxLength])=><Field key={name} name={name} label={label} type={type} maxLength={maxLength} required={name==='name'} value={draft[name]} onChange={v=>change(name,v)}/>)}</fieldset><button className={`${button} mt-5`} disabled={saving}>{busy==='store'?'جارٍ الحفظ...':'حفظ التغييرات'}</button></form>
      <form className="mt-7 border-t border-slate-100 pt-5" onSubmit={e=>{e.preventDefault();if(!logo)return;run('logo',async()=>{const body=new FormData();body.append('logo',logo);const r=await catalogRequest('admin/settings/logo',{method:'POST',admin:true,body});setSaved(r.data);setLogo(null);if(fileInput.current)fileInput.current.value='';setSuccess(r.message);});}}>
        <h3 className="mb-3 text-sm font-bold">شعار المتجر</h3><div className="flex flex-wrap items-center gap-5"><div className="grid size-24 place-items-center rounded-xl border border-slate-200 bg-white p-2">{logoPreview || saved?.logo_url?<img src={logoPreview || saved.logo_url} alt="شعار المتجر" className="h-full w-full object-contain"/>:<BrandLogo className="h-20 w-20"/>}</div><div className="min-w-0 flex-1"><label className="block text-xs font-bold">اختيار شعار جديد<input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" disabled={saving} onChange={e=>{setError('');const f=e.target.files?.[0];if(f&&f.size>2*1024*1024){setError('حجم الشعار يجب ألا يتجاوز 2 ميغابايت.');e.target.value='';setLogo(null);}else setLogo(f||null);}} className="peer sr-only"/><span className={`${input} flex cursor-pointer items-center gap-2 peer-focus-visible:ring-2 peer-focus-visible:ring-orange`}><Upload size={17}/><span className="truncate">{logo?.name || 'اختيار صورة الشعار'}</span></span></label><p className="mt-2 text-xs leading-6 text-slate-500">PNG أو JPG أو WebP، حتى 2 ميغابايت. يبقى الشعار الحالي حتى حفظ الشعار الجديد.</p></div></div><button className={`${button} mt-4`} disabled={saving || !logo}><Upload size={17}/>{busy==='logo'?'جارٍ رفع الشعار...':'حفظ الشعار'}</button>
      </form>
    </section>
    <section id="panel-orders" role="tabpanel" aria-labelledby="tab-orders" hidden={tab!=='orders'} className={panel}><h2 className="mb-5 text-base font-bold">إعدادات الطلبات</h2><form onSubmit={e=>saveSection(e,'orders')}><fieldset disabled={saving} className="space-y-4"><Toggle name="orders_enabled" label="استقبال طلبات جديدة" checked={draft.orders_enabled} onChange={v=>change('orders_enabled',v)}/><p className="text-xs leading-6 text-slate-500">عند الإيقاف يمكن للعملاء تصفح المنتجات، لكن لا يمكنهم إرسال طلبات جديدة.</p><Field name="max_quantity" label="الكمية القصوى في الطلب" type="number" min="1" max="9999" step="1" required value={draft.max_quantity} onChange={v=>change('max_quantity',v)}/><label className="block text-xs font-bold">رسالة تأكيد الطلب<textarea name="confirmation_message" className={input} rows="3" required maxLength={1000} value={draft.confirmation_message} onChange={e=>change('confirmation_message',e.target.value)}/></label></fieldset><button className={`${button} mt-5`} disabled={saving}>{busy==='orders'?'جارٍ الحفظ...':'حفظ التغييرات'}</button></form></section>
    <section id="panel-delivery" role="tabpanel" aria-labelledby="tab-delivery" hidden={tab!=='delivery'} className={panel}><h2 className="mb-5 text-base font-bold">التوصيل والدفع</h2><form onSubmit={e=>saveSection(e,'delivery')}><fieldset disabled={saving} className="space-y-4"><Toggle name="cod_enabled" label="الدفع عند الاستلام" checked={draft.cod_enabled} onChange={v=>change('cod_enabled',v)}/><p className="text-xs leading-6 text-slate-500">الدفع عند الاستلام هو وسيلة الدفع الوحيدة المتاحة. تعطيله يمنع إرسال طلبات جديدة.</p><div className="grid gap-4 sm:grid-cols-2"><Field name="delivery_fee" label="رسوم التوصيل الافتراضية (DH)" type="number" min="0" max="999999.99" step="0.01" required value={draft.delivery_fee} onChange={v=>change('delivery_fee',v)}/><Field name="free_shipping_threshold" label="حد التوصيل المجاني (DH، اختياري)" type="number" min="0" max="9999999999.99" step="0.01" value={draft.free_shipping_threshold} onChange={v=>change('free_shipping_threshold',v)}/></div><Toggle name="free_shipping" label="توصيل مجاني لجميع الطلبات" checked={draft.free_shipping} onChange={v=>change('free_shipping',v)}/><p className="text-xs leading-6 text-slate-500">تُطبّق الرسوم عند إيقاف التوصيل المجاني، إلا إذا بلغ مجموع المنتجات الحد الاختياري. لا تتغير مبالغ الطلبات السابقة.</p><Field name="delivery_estimate" label="مدة التوصيل المتوقعة" required maxLength={300} value={draft.delivery_estimate} onChange={v=>change('delivery_estimate',v)}/></fieldset><button className={`${button} mt-5`} disabled={saving}>{busy==='delivery'?'جارٍ الحفظ...':'حفظ التغييرات'}</button></form></section>
    <section id="panel-meta" role="tabpanel" aria-labelledby="tab-meta" hidden={tab!=='meta'} className={panel}>{tab==='meta' && <MetaSettingsPanel/>}</section><section id="panel-account" role="tabpanel" aria-labelledby="tab-account" hidden={tab!=='account'} className={panel}><h2 className="mb-2 text-base font-bold">الحساب والأمان</h2><p className="mb-5 text-sm text-slate-500">المسؤول المتصل: <b>{account?.name}</b></p><form onSubmit={e=>{e.preventDefault();run('profile',async()=>{const r=await saveSettingsRequest('profile',profile);setAccount(r.user);setProfile({name:r.user.name,email:r.user.email});setSuccess(r.message);});}}><fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2"><Field name="admin_name" label="اسم المسؤول" required maxLength={100} value={profile.name} onChange={v=>setProfile(p=>({...p,name:v}))}/><Field name="admin_email" label="البريد الإلكتروني للمسؤول" type="email" required maxLength={254} value={profile.email} onChange={v=>setProfile(p=>({...p,email:v}))}/></fieldset><button className={`${button} mt-5`} disabled={saving}>{busy==='profile'?'جارٍ الحفظ...':'حفظ التغييرات'}</button></form>
      <form className="mt-7 border-t border-slate-100 pt-5" onSubmit={e=>{e.preventDefault();run('password',async()=>{const r=await saveSettingsRequest('profile/password',password);setPassword({current_password:'',password:'',password_confirmation:''});setSuccess(r.message);});}}><h3 className="mb-3 text-sm font-bold">تغيير كلمة المرور</h3><p className="mb-4 text-xs leading-6 text-slate-500">12 حرفاً على الأقل، مع حرف كبير وصغير ورقم ورمز، وبحد أقصى 72 بايت UTF-8. ستنتهي صلاحية الجلسات الأخرى.</p><fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">{[['current_password','كلمة المرور الحالية'],['password','كلمة المرور الجديدة'],['password_confirmation','تأكيد كلمة المرور الجديدة']].map(([name,label])=><Field key={name} name={name} label={label} type="password" autoComplete={name==='current_password'?'current-password':'new-password'} required value={password[name]} onChange={v=>setPassword(p=>({...p,[name]:v}))}/>)}</fieldset><button className={`${button} mt-5`} disabled={saving}>{busy==='password'?'جارٍ الحفظ...':'تغيير كلمة المرور'}</button></form>
    </section>
    </>}
  </main>}</AdminLayout>;
}
