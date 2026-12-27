import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOrder, normalizeOrderPhone } from '../src/components/product/orderValidation.js';
import { ORDER_UNAVAILABLE_MESSAGE, saveProductOrder } from '../src/components/product/productOrder.js';
import { suggestMoroccanCities, moroccanCities } from '../src/data/moroccanCities.js';

const values = { name: 'عميل تجريبي', phone: '0612345678', city: 'الرباط', neighborhood: 'حي الرياض', quantity: 2 };
const product = { id: 'e88-drone', name: 'درون', price: 399 };

test('all delivery fields are required, including neighborhood; Moroccan phones and quantity remain validated', () => {
  assert.deepEqual(validateOrder(values), {});
  for (const field of ['name', 'phone', 'city', 'neighborhood']) {
    assert(validateOrder({ ...values, [field]: ' ' })[field], field);
  }
  assert(validateOrder({ ...values, neighborhood: undefined }).neighborhood);
  for (const phone of ['0612345678', '0712345678', '06 12 34 56 78', '07 12 34 56 78']) assert.deepEqual(validateOrder({ ...values, phone }), {});
  for (const phone of ['0512345678', '٠٦١٢٣٤٥٦٧٨', '+212612345678', '00212612345678', '06-12-34-56-78', '061234567', '06123456789', '0612345678x']) assert(validateOrder({ ...values, phone }).phone, phone);
  assert.equal(normalizeOrderPhone('06 12 34 56 78'), '0612345678');
  for (const quantity of [0, 100, 1.5, '', NaN]) assert(validateOrder({ ...values, quantity }).quantity);
});

test('city suggestions match French, Arabic, aliases, case and accents without restricting free input', () => {
  for (const query of ['ca', 'CASA', 'Casablanca', 'الدار البيضاء', 'dar el beida']) assert.equal(suggestMoroccanCities(query)[0].fr, 'Casablanca');
  for (const query of ['fes', 'FÈS', 'فاس', 'fez']) assert.equal(suggestMoroccanCities(query)[0].fr, 'Fès');
  assert.equal(suggestMoroccanCities('tétouan')[0].fr, 'Tétouan');
  assert.equal(suggestMoroccanCities('marrakesh')[0].fr, 'Marrakech');
  assert.deepEqual(suggestMoroccanCities(''), []);
  assert.deepEqual(suggestMoroccanCities('Paris'), []);
  assert.equal(new Set(moroccanCities.map(city => city.ar)).size, moroccanCities.length);
  assert(moroccanCities.length >= 150);
  for (const city of ['Casablanka', 'الربااط', 'X']) assert.deepEqual(validateOrder({ ...values, city }), {});
});

test('missing real catalogue/API blocks orders explicitly and never simulates a local success', async () => {
  await assert.rejects(saveProductOrder(product, values), /هذا المنتج غير متاح/);
  await assert.rejects(saveProductOrder({ ...product, isSample: true }, values), /هذا المنتج غير متاح/);
  await assert.rejects(saveProductOrder(product, { ...values, phone: '0512345678' }), /06 أو 07/);
});

test('product form renders required RTL fields in order and three illustrated benefits', async () => {
  const { createServer } = await import('vite');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { default: OrderForm } = await server.ssrLoadModule('/src/components/product/OrderForm.jsx');
    const { default: OrderBenefits } = await server.ssrLoadModule('/src/components/product/OrderBenefits.jsx');
    const html = renderToStaticMarkup(createElement(OrderForm, { product }));
    assert(html.includes('dir="rtl"'));
    assert(html.includes('شراء الآن'));
    assert(!html.includes('أضف إلى السلة'));
    const fields = [...html.matchAll(/<input\b[^>]*\bname="([^"]+)"[^>]*>/g)];
    assert.deepEqual(fields.map(match => match[1]), ['name', 'phone', 'city', 'neighborhood', 'quantity']);
    for (const field of fields.slice(0, 4)) assert(field[0].includes('required=""'));
    const benefits = renderToStaticMarkup(createElement(OrderBenefits));
    assert.equal((benefits.match(/<svg /g) || []).length, 3);
    assert(benefits.includes('grid-cols-3'));
    assert(benefits.includes('h-[48px] w-[48px]'));
  } finally { await server.close(); }
});
