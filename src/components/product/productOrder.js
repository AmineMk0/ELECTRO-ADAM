import { validateOrder, normalizeOrderPhone } from './orderValidation.js';
import { orderRequest } from '../../services/orderApi.js';
import { metaTracking } from '../../services/metaTracking.js';

export { ORDER_UNAVAILABLE_MESSAGE } from '../../services/orderApi.js';

export async function saveProductOrder(product, values, submissionId, options) {
  const validationErrors = validateOrder(values, options);
  if (Object.keys(validationErrors).length) throw new Error(Object.values(validationErrors)[0]);
  if (!/^\d+$/.test(String(product.id)) || product.isSample) throw new Error('هذا المنتج غير متاح للطلب حالياً.');
  return orderRequest('orders', { body: {
    product_id: Number(product.id), name: values.name.trim(), phone: normalizeOrderPhone(values.phone),
    city: values.city.trim(), neighborhood: values.neighborhood.trim(), quantity: values.quantity,
    submission_id: submissionId,
    ...metaTracking.metadata(),
  } });
}
