export const normalizeOrderPhone = phone => String(phone ?? '').replace(/\s/g, '');

export function validateOrder(values, { maxQuantity = 99 } = {}) {
  const errors = {};
  if (values.name.trim().length < 3) errors.name = 'يرجى إدخال الاسم الكامل (3 أحرف على الأقل).';
  const phone = normalizeOrderPhone(values.phone);
  if (!/^0[67][0-9]{8}$/.test(phone)) errors.phone = 'يرجى إدخال رقم هاتف محمول مغربي من 10 أرقام يبدأ بـ 06 أو 07.';
  if (!values.city.trim()) errors.city = 'يرجى إدخال اسم المدينة.';
  if (!values.neighborhood?.trim()) errors.neighborhood = 'يرجى إدخال اسم الحي.';
  if (!Number.isInteger(values.quantity) || values.quantity < 1 || values.quantity > maxQuantity) errors.quantity = `الكمية المتاحة بين 1 و${maxQuantity}.`;
  return errors;
}
