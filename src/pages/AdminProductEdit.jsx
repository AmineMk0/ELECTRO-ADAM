import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AdminLayout from '../components/admin/AdminLayout';
import AdminProductAdd from './AdminProductAdd';
import { catalogRequest } from '../services/catalogApi';

export default function AdminProductEdit(props) {
  const { id } = useParams();
  const [state, setState] = useState({ id: null, product: null, error: '' });
  useEffect(() => {
    const controller = new AbortController();
    catalogRequest(`admin/products/${encodeURIComponent(id)}`, { admin: true, signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setState({ id, product: result.data, error: '' }); })
      .catch(error => { if (!controller.signal.aborted) setState({ id, product: null, error: error.status === 404 ? 'المنتج غير موجود.' : error.message }); });
    return () => controller.abort();
  }, [id]);
  if (state.id === id && state.product) return <AdminProductAdd key={id} {...props} product={state.product} />;
  return <AdminLayout {...props} active="products"><main className="mx-auto max-w-[1500px] space-y-4 p-3 sm:p-5"><h1 className="text-xl font-bold sm:text-2xl">تعديل المنتج</h1>{state.id === id && state.error ? <p role="alert" className="text-red-600">{state.error}</p> : <p role="status">جارٍ تحميل المنتج...</p>}<Link to="/admin/products">العودة إلى المنتجات</Link></main></AdminLayout>;
}
