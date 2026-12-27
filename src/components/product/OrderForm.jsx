import { useRef, useState } from 'react';
import { Minus, Plus, ShoppingBag, UserRound, Phone, MapPin, MapPinned, LoaderCircle } from 'lucide-react';
import { validateOrder } from './orderValidation';
import { saveProductOrder, ORDER_UNAVAILABLE_MESSAGE } from './productOrder';
import CityField from './CityField';
import { useStoreSettings } from '../../context/StoreSettingsContext';
import { metaTracking } from '../../services/metaTracking';

const fields = [{ name: 'name', label: 'الاسم الكامل', autoComplete: 'name', Icon: UserRound }, { name: 'phone', label: 'رقم الهاتف', autoComplete: 'tel', type: 'tel', Icon: Phone }, { name: 'city', label: 'المدينة', autoComplete: 'address-level2', Icon: MapPin }, { name: 'neighborhood', label: 'الحي', autoComplete: 'address-level3', Icon: MapPinned }];

export default function OrderForm({ product }) {
  const store=useStoreSettings(),settings=store?.settings,maxQuantity=settings?.max_quantity ?? 99;
  const unavailable=store?.loading || store?.error || settings?.orders_enabled===false || settings?.cod_enabled===false;
  const [values, setValues] = useState({ name: '', phone: '', city: '', neighborhood: '', quantity: 1 });
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const submissionId = useRef(null);
  const form = useRef(null);
  const sending = useRef(false);
  const checkoutKey=useRef(null);
  function beginCheckout(){checkoutKey.current ||= crypto.randomUUID();metaTracking.event('InitiateCheckout',checkoutKey.current,product,values.quantity);}

  function changeValues(update) {
    submissionId.current = null;
    setConfirmation('');
    setErrors({});
    setValues(update);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending.current || product.stock === 0 || unavailable) return;
    beginCheckout();
    setConfirmation('');
    const nextErrors = validateOrder(values,{maxQuantity});
    setErrors(nextErrors);
    const firstInvalid = Object.keys(nextErrors)[0];
    if (firstInvalid) { form.current.elements.namedItem(firstInvalid)?.focus(); return; }
    sending.current = true;
    setPending(true);
    try {
      submissionId.current ||= crypto.randomUUID();
      const result=await saveProductOrder(product, values, submissionId.current,{maxQuantity});
      void metaTracking.purchase(result.tracking);
      checkoutKey.current=null;
      submissionId.current = null;
      setValues(current => ({ ...current, quantity: 1 }));
      setConfirmation(result.message || 'تم تسجيل طلبك بنجاح، سنتصل بك لتأكيده.');
    } catch (error) {
      setErrors({ submission: error.message || ORDER_UNAVAILABLE_MESSAGE });
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  return (
    <form ref={form} dir="rtl" aria-busy={pending} noValidate onSubmit={handleSubmit} onKeyDown={e=>{if(e.key==='Enter'&&e.repeat)e.preventDefault();}} onFocusCapture={e=>{if(e.target.name && !unavailable)beginCheckout();}} aria-labelledby="order-heading" className="rounded-md border border-[#65aadd] bg-[#f1f8ff] p-3">
      <h2 id="order-heading" className="mb-2 text-center text-lg font-bold text-brand">اطلب الآن</h2>
      {product.stock === 0 && <p role="status" className="mb-2 text-center text-sm font-bold text-red-700">نفد المخزون</p>}
      {unavailable && <p role="status" className="mb-2 text-sm leading-6 text-red-700">{store?.loading?'جارٍ تحميل إعدادات الطلب...':store?.error?store.error:settings?.orders_enabled===false?'استقبال الطلبات متوقف مؤقتاً. يمكنك تصفح المنتجات والعودة لاحقاً.':'الدفع عند الاستلام غير متاح مؤقتاً. لا يمكن إرسال طلب جديد حالياً.'}{store?.error && <button type="button" onClick={store.refresh} className="mr-2 underline">إعادة المحاولة</button>}</p>}
      <fieldset disabled={pending || product.stock === 0 || Boolean(unavailable)} className="contents">
      <div className="space-y-2">
        {fields.map(({ name, label, autoComplete, type = 'text', Icon }) => name === 'city' ? <CityField key={name} value={values.city} error={errors.city} onChange={city => changeValues(current => ({ ...current, city }))}/> : <div key={name}><label className="relative block"><span className="sr-only">{label}</span><Icon aria-hidden="true" size={16} className="pointer-events-none absolute top-3 right-3 text-brand"/><input name={name} type={type} autoComplete={autoComplete} required maxLength={name === 'phone' ? 24 : 100} value={values[name]} onChange={event => changeValues(current => ({ ...current, [name]: event.target.value }))} placeholder={label} aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `error-${name}` : undefined} className="h-11 w-full min-w-0 rounded border border-[#e0e7ef] bg-white pr-9 pl-3 text-right text-sm text-brand placeholder:text-gray-500"/></label>{errors[name] && <p id={`error-${name}`} className="mt-1 text-xs text-red-700">{errors[name]}</p>}</div>)}
      </div>
      <div className="mt-3 flex flex-col gap-3 min-[420px]:flex-row-reverse min-[420px]:items-center">
        <div className="flex items-center gap-2 self-start" dir="ltr">
          <button type="button" aria-label="تقليل الكمية" disabled={values.quantity <= 1} onClick={() => changeValues(current => ({ ...current, quantity: current.quantity - 1 }))} className="grid h-10 w-10 place-items-center rounded bg-brand text-white disabled:opacity-40"><Minus size={16}/></button>
          <input name="quantity" aria-label="الكمية" aria-invalid={Boolean(errors.quantity)} aria-describedby={errors.quantity ? 'error-quantity' : undefined} type="number" min="1" max={maxQuantity} step="1" value={values.quantity} onChange={event => changeValues(current => ({ ...current, quantity: event.target.value === '' ? '' : Number(event.target.value) }))} className="h-10 w-12 rounded border border-blue-100 bg-white text-center text-sm text-brand"/>
          <button type="button" aria-label="زيادة الكمية" disabled={values.quantity >= maxQuantity} onClick={() => changeValues(current => ({ ...current, quantity: Number(current.quantity) + 1 }))} className="grid h-10 w-10 place-items-center rounded bg-brand text-white disabled:opacity-40"><Plus size={16}/></button>
        </div>
        <button type="submit" disabled={pending} onClick={e=>{if(e.detail>1)e.preventDefault();}} className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded bg-orange px-3 py-2 text-sm font-bold text-white hover:bg-[#ed7b00] disabled:opacity-70">{pending ? <LoaderCircle aria-hidden="true" size={19} className="animate-spin"/> : <ShoppingBag aria-hidden="true" size={19}/>} {pending ? 'جارٍ تسجيل الطلب...' : 'شراء الآن'}</button>
      </div>
      </fieldset>
      {settings?.configured && <div className="mt-3 space-y-1 text-xs leading-6 text-brand"><p>{settings.delivery_estimate}</p>{Number.isInteger(values.quantity) && values.quantity>0 && <OrderEstimate product={product} quantity={values.quantity} settings={settings}/>}</div>}
      {errors.quantity && <p id="error-quantity" className="mt-1 text-xs text-red-700">{errors.quantity}</p>}
      {errors.submission && <p role="alert" className="mt-2 text-xs leading-5 text-red-700">{errors.submission}</p>}
      {confirmation && <p role="status" className="mt-2 text-xs leading-5 text-green-800">{confirmation}</p>}
    </form>
  );
}

function OrderEstimate({product,quantity,settings}){
  const subtotal=Math.round(Number(product.price)*100)*quantity;
  if(!Number.isFinite(subtotal))return null;
  const free=settings.free_shipping || (settings.free_shipping_threshold!==null && subtotal>=Math.round(Number(settings.free_shipping_threshold)*100));
  const fee=free?0:Math.round(Number(settings.delivery_fee)*100);
  return <p>رسوم التوصيل: <bdi>{(fee/100).toFixed(2)} DH</bdi> · المجموع التقديري: <bdi>{((subtotal+fee)/100).toFixed(2)} DH</bdi></p>;
}
