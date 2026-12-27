import { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { fetchCatalog, publicProduct, catalogRequest, categoryRecord } from '../services/catalogApi';

const Context = createContext({ products: [], categories: [], loading: true, error: '' });
export function PublicCatalogProvider({ children }) {
  const location = useLocation();
  const [state, setState] = useState({ products: [], categories: [], loading: true, error: '' });
  useEffect(() => {
    const controller = new AbortController();
    let generation = 0;
    setState({ products: [], categories: [], loading: true, error: '' });
    const load = () => {
      const request = ++generation;
      return Promise.all([fetchCatalog(false, controller.signal), catalogRequest('categories', { signal: controller.signal })])
        .then(([rows, result]) => { if (!controller.signal.aborted && generation === request) setState({ products: rows.map(publicProduct), categories: result.data.map(categoryRecord), loading: false, error: '' }); })
        .catch(error => { if (!controller.signal.aborted && generation === request) setState({ products: [], categories: [], loading: false, error: error.message }); });
    };
    load(); window.addEventListener('focus', load); window.addEventListener('stock-updated', load);
    const timer = window.setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => { controller.abort(); window.removeEventListener('focus', load); window.removeEventListener('stock-updated', load); window.clearInterval(timer); };
  }, [location.key]);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
export const usePublicCatalog = () => useContext(Context);
export function CatalogStatus() {
  const { loading, error, products } = usePublicCatalog();
  return loading ? <p role="status">جارٍ تحميل المنتجات...</p> : error ? <p role="alert" className="text-red-600">{error}</p> : !products.length ? <p>لا توجد منتجات متاحة حالياً.</p> : null;
}
