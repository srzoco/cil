/* Armador: delivery por zona (18/12/2026). La lista va en Ajustes del mensaje; en $ y sin descuento.
   Con productos agrega «🚛 Delivery a …»; sin productos (o «Solo el delivery») arma «El muchacho nos cobra…».
   Uso: python3 -m http.server 8765 y luego: node pruebas/armador-delivery.js */
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const BASE = process.env.BASE || 'http://localhost:8765';
(async () => {
  const fallas = [];
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const p = await b.newPage({ viewport: { width: 360, height: 800 } });
  p.on('pageerror', e => fallas.push('JS: ' + e.message));
  let datos = { ajustes: {}, nuevos: [], productos: [
    { id: 'jamon', nombre: 'Jamón serrano', categoria: 'Charcutería', emoji: '🥩', presentaciones: [{ texto: 'loncheado', precio: 30, ref: 'J|||||', stock: 4 }] }] };
  let guardado = null;
  await p.route('**/config.js', r => r.fulfill({ contentType: 'application/javascript', body: 'window.BARQUERO_CONFIG={supabaseUrl:"http://sb.test",supabaseKey:"k"};' }));
  await p.route('http://sb.test/**', async r => {
    const u = r.request().url();
    if (u.includes('armador_datos')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ datos, editado_en: '2026-12-18T00:00:00Z', descuento_manual: 40, descuento_fecha: new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10), descuento_en: new Date().toISOString() }]) });
    if (u.includes('rpc/es_admin')) return r.fulfill({ contentType: 'application/json', body: 'true' });
    if (u.includes('rpc/guardar_armador')) { guardado = JSON.parse(r.request().postData()); datos = guardado.p_datos; return r.fulfill({ contentType: 'application/json', body: '"2026-12-18T13:00:00Z"' }); }
    return r.fulfill({ status: 400, contentType: 'application/json', body: '{"message":"no"}' });
  });
  await p.route('**/mensajesBF/tasas.json*', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ descuento: 40, actualizado: new Date().toISOString() }) }));
  await p.goto(BASE + '/mensajes/');
  await p.evaluate(() => localStorage.setItem('barquero_sesion', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id: 'u1' } })));
  await p.reload(); await p.waitForTimeout(1500);
  // 1) sin productos: «Solo delivery» → mensaje del muchacho, se puede copiar aunque no haya descuento confirmado
  await p.click('#ir-delivery'); await p.waitForTimeout(200);
  const zonas = async q => { await p.fill('#dz', q); await p.waitForTimeout(100); return p.locator('#dz-res .dz-op').allInnerTexts(); };
  if ((await zonas('santa paula')).join('|') !== 'Santa Paula · $6') fallas.push('Buscar «santa paula»');
  if ((await zonas('california sur')).join('|') !== 'La California Sur · $6') fallas.push('Buscar «california sur»');
  if ((await zonas('dos caminos')).join('|') !== 'Los Dos Caminos · $4') fallas.push('Buscar «dos caminos»');
  if ((await zonas('chaguaramos')).join('|') !== 'Colinas de Los Chaguaramos · $4') fallas.push('Buscar «chaguaramos»');
  if (!(await zonas('miranda')).some(o => o.startsWith('La Miranda · $1 los jueves'))) fallas.push('Buscar «miranda»');
  if (!/No está en la lista/.test(await (await zonas('zzz'), p.locator('#dz-res').innerText()))) fallas.push('Sin resultados no avisa');
  await zonas('chac');
  await p.click('#dz-res [data-zona="Chacao"]'); await p.waitForTimeout(150);
  if (await p.locator('#dz-txt').innerText() !== 'Chacao · $4') fallas.push('Zona elegida: ' + await p.locator('#dz-txt').innerText());
  let m = await p.inputValue('#msg');
  if (m !== 'El muchacho nos cobra $4 por el delivery a Chacao.') fallas.push('Solo delivery: ' + m);
  if (await p.locator('#copy').isDisabled()) fallas.push('No deja copiar el delivery solo');
  // 2) con un producto: la línea del delivery va con el mensaje, sin descuento
  await p.click('#back'); await p.waitForTimeout(150);
  await p.click('.prod[data-id="jamon"]'); await p.waitForTimeout(200);
  await p.click('#bar-open'); await p.waitForTimeout(200);
  m = await p.inputValue('#msg');
  if (!/Jamón serrano/.test(m) || !/🚛 Delivery a Chacao: \$4/.test(m)) fallas.push('Con productos: ' + m);
  // 3) «Solo el delivery» con productos elegidos
  await p.check('#dz-solo'); await p.waitForTimeout(150);
  if (await p.inputValue('#msg') !== 'El muchacho nos cobra $4 por el delivery a Chacao.') fallas.push('Solo el delivery con productos: ' + await p.inputValue('#msg'));
  // 4) la lista se edita en Ajustes y se guarda
  await p.click('#tab-catalogo'); await p.waitForTimeout(200);
  await p.locator('#ajustes summary').click();
  const lista = await p.inputValue('#deliv-lista');
  if (!/\$10 · Colinas de La Tahona/.test(lista)) fallas.push('Lista por defecto: ' + lista);
  await p.fill('#deliv-lista', '$9 · Baruta');
  await p.click('#save-ajustes'); await p.waitForTimeout(900);
  if (!guardado || guardado.p_datos.ajustes.delivery !== '$9 · Baruta') fallas.push('No guardó la lista');
  await p.click('#tab-armar'); await p.waitForTimeout(200);
  // la zona elegida (Chacao) ya no está en la lista nueva: se quita sola
  if (!(await p.locator('#dz-elegida').isHidden())) fallas.push('Quedó una zona que ya no está');
  if ((await zonas('bar')).join('|') !== 'Baruta · $9') fallas.push('Zonas después de guardar');
  const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 361) fallas.push('Se sale de la pantalla: ' + w);
  await b.close();
  if (fallas.length) { console.error('FALLAS (' + fallas.length + '):\n- ' + fallas.join('\n- ')); process.exit(1); }
  console.log('OK: delivery por zona (solo delivery, con productos, lista editable)');
})();
