/* Armador: lo nuevo de Yobel no se crea solo; queda en «Nuevos por aprobar» con el motivo, y gerencia decide:
   agregar, juntar con el viejo (cambio de nombre) o no agregar (no vuelve). El CSV manual tampoco crea productos.
   Uso: python3 -m http.server 8765 y luego: node pruebas/armador-cola.js */
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const BASE = process.env.BASE || 'http://localhost:8765';
(async () => {
  const fallas = [];
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const p = await b.newPage({ viewport: { width: 360, height: 800 } });
  p.on('pageerror', e => fallas.push('JS: ' + e.message));
  p.on('dialog', d => d.accept());
  let datos = { ajustes: {}, productos: [
    { id: 'vainilla', nombre: 'Vaina vainilla Madagascar', categoria: 'Especias', emoji: '🌿', ficha: 'Origen Madagascar', presentaciones: [{ texto: '', precio: 0.5, medida: 'g', ref: 'Vaina vainilla Madagascar|||||', stock: 10, sin_actualizar: '2026-11-09T12:00:00Z' }] },
    { id: 'jamon', nombre: 'Jamón serrano', categoria: 'Charcutería', emoji: '🥭', presentaciones: [{ texto: 'loncheado', precio: 30, medida: 'kg', kilo: true, ref: 'Jamón serrano|||||', stock: 4 }] } ],
    nuevos: [
      { ref: 'Vaina de vainilla Madagascar|||||', producto: 'Vaina de vainilla Madagascar', categoria: 'Especias', precio: 0.55, stock: 40 },
      { ref: 'Aceite de oliva Jaén|||1L||', producto: 'Aceite de oliva Jaén', categoria: 'Grasas', precio: 12, stock: 6 },
      { ref: 'Cosa rara|||||', producto: 'Cosa rara', categoria: '', precio: 3, stock: 0 } ] };
  let guardado = null;
  await p.route('**/config.js', r => r.fulfill({ contentType: 'application/javascript', body: 'window.BARQUERO_CONFIG={supabaseUrl:"http://sb.test",supabaseKey:"k"};' }));
  await p.route('http://sb.test/**', async r => {
    const u = r.request().url();
    if (u.includes('armador_datos')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ datos, editado_en: '2026-11-09T00:00:00Z' }]) });
    if (u.includes('rpc/es_admin')) return r.fulfill({ contentType: 'application/json', body: 'true' });
    if (u.includes('rpc/guardar_armador')) { guardado = JSON.parse(r.request().postData()); datos = guardado.p_datos; return r.fulfill({ contentType: 'application/json', body: '"2026-11-09T13:00:00Z"' }); }
    return r.fulfill({ status: 400, contentType: 'application/json', body: '{"message":"no"}' });
  });
  await p.route('**/mensajesBF/tasas.json*', r => r.fulfill({ contentType: 'application/json', body: '{"descuento":40}' }));
  await p.goto(BASE + '/mensajes/');
  await p.evaluate(() => localStorage.setItem('barquero_sesion', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id: 'u1' } })));
  await p.reload(); await p.waitForTimeout(1500);
  await p.click('#tab-catalogo'); await p.waitForTimeout(300);
  const txt = await p.locator('#cola').innerText().catch(() => '');
  if (!/Nuevos de Yobel por aprobar/.test(txt)) fallas.push('No sale la fila «Nuevos por aprobar»');
  if (!/Parece «Vaina vainilla Madagascar» con otro nombre/.test(txt)) fallas.push('Motivo del cambio de nombre: ' + txt);
  if (!/Producto nuevo en Yobel/.test(txt)) fallas.push('Motivo de producto nuevo: ' + txt);
  if (!/sin stock en Yobel/.test(txt)) fallas.push('No avisa «sin stock»');
  if (process.env.FOTOS) await p.locator('#cola').screenshot({ path: process.env.FOTOS + '/cola.png' });
  // 1) cambio de nombre: «Es el mismo: juntar»
  await p.locator('.cola-item', { hasText: 'Vaina de vainilla Madagascar' }).locator('[data-cola="mismo-sug"]').click(); await p.waitForTimeout(900);
  let v = guardado && guardado.p_datos.productos.find(x => x.id === 'vainilla');
  if (!v || v.nombre !== 'Vaina de vainilla Madagascar' || v.ficha !== 'Origen Madagascar' || v.presentaciones[0].medida !== 'g' || v.presentaciones[0].ref !== 'Vaina de vainilla Madagascar|||||') fallas.push('No juntó bien: ' + JSON.stringify(v));
  if (guardado && guardado.p_datos.nuevos.some(f => f.producto.startsWith('Vaina'))) fallas.push('El juntado sigue en la fila');
  // 2) producto nuevo de verdad: «Agregar»
  await p.locator('.cola-item', { hasText: 'Aceite de oliva Jaén' }).locator('[data-cola="agregar"]').click(); await p.waitForTimeout(900);
  const a = guardado.p_datos.productos.find(x => x.nombre === 'Aceite de oliva Jaén');
  if (!a || a.presentaciones[0].precio !== 12 || a.presentaciones[0].ref !== 'Aceite de oliva Jaén|||1L||' || a.presentaciones[0].texto !== '1L') fallas.push('No agregó bien: ' + JSON.stringify(a));
  // 3) «No agregar»: no vuelve
  await p.locator('.cola-item', { hasText: 'Cosa rara' }).locator('[data-cola="no"]').click(); await p.waitForTimeout(900);
  if (!(guardado.p_datos.descartados || []).includes('Cosa rara|||||') || guardado.p_datos.productos.some(x => x.nombre === 'Cosa rara')) fallas.push('No descartó');
  if (guardado.p_datos.nuevos.length) fallas.push('La fila no quedó vacía: ' + JSON.stringify(guardado.p_datos.nuevos));
  if (!(await p.locator('#cola').isHidden())) fallas.push('La fila vacía sigue a la vista');
  // 4) el CSV manual no crea productos: los nuevos van a la fila (y lo descartado no vuelve)
  const csv = 'Producto,Categoría,Precio,Stock\nJamón serrano,Charcutería,31,4\nQueso nuevo,Quesos,9,3\nCosa rara,,3,1\n';
  await p.setInputFiles('#csv', { name: 'yobel.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await p.waitForTimeout(400);
  await p.click('#imp-ok'); await p.waitForTimeout(1000);
  if (guardado.p_datos.productos.some(x => x.nombre === 'Queso nuevo')) fallas.push('El CSV creó un producto sin aprobación');
  const q = guardado.p_datos.nuevos.map(f => f.producto).join(',');
  if (q !== 'Queso nuevo') fallas.push('La fila después del CSV: ' + q);
  // 5) «¿Es el mismo que…?» con buscador: escribir parte del nombre y elegir
  const item = p.locator('.cola-item', { hasText: 'Queso nuevo' });
  await item.locator('[data-cola-buscar]').fill('serra'); await p.waitForTimeout(200);
  const ops = await item.locator('.cola-res').innerText();
  if (!/Jamón serrano/.test(ops)) fallas.push('El buscador no encuentra «serra»: ' + ops);
  await item.locator('[data-cola-buscar]').fill('zzz'); await p.waitForTimeout(200);
  if (!/Ningún producto/.test(await item.locator('.cola-res').innerText())) fallas.push('Buscar sin resultados no lo dice');
  await item.locator('[data-cola-buscar]').fill('jamon'); await p.waitForTimeout(200);
  await item.locator('[data-cola="mismo-elegir"]').first().click(); await p.waitForTimeout(900);
  const j = guardado.p_datos.productos.find(x => x.id === 'jamon');
  if (!j || j.nombre !== 'Queso nuevo' || guardado.p_datos.nuevos.length) fallas.push('No juntó desde el buscador: ' + JSON.stringify(j));
  // 5b) variantes (1/12/2026): «+ Variante» conserva lo que tenía y agrega la presentación nueva; nombre = lo común
  datos.productos.push({ id: 'bacalao', nombre: 'Bacalao Gadus Morhua', categoria: 'Pescados', emoji: '🐟', ficha: 'Noruega', presentaciones: [{ texto: '1kg', precio: 12, ref: 'Bacalao Gadus Morhua||||1kg|', stock: 3 }] });
  datos.productos.push({ id: 'bacalao-2', nombre: 'Bacalao Gadus Macrocephalus', categoria: 'Pescados', emoji: '🐟', presentaciones: [{ texto: '', precio: 15, ref: 'Bacalao Gadus Macrocephalus|||||', stock: 2 }] });
  datos.nuevos = [{ ref: 'Bacalao Molva|||||', producto: 'Bacalao Molva', categoria: 'Pescados', precio: 9, stock: 5 }];
  await p.reload(); await p.waitForTimeout(1500);
  await p.click('#tab-catalogo'); await p.waitForTimeout(300);
  const bit = p.locator('.cola-item', { hasText: 'Bacalao Molva' });
  await bit.locator('[data-cola-buscar]').fill('morhua'); await p.waitForTimeout(200);
  await bit.locator('[data-cola="var-elegir"]').first().click(); await p.waitForTimeout(900);
  let bac = guardado.p_datos.productos.find(x => x.id === 'bacalao');
  const txts = bac ? bac.presentaciones.map(v => v.texto).join('|') : '';
  if (!bac || bac.nombre !== 'Bacalao' || bac.ficha !== 'Noruega' || txts !== 'Gadus Morhua 1kg|Molva' || bac.presentaciones[1].ref !== 'Bacalao Molva|||||') fallas.push('Variante desde la fila: ' + JSON.stringify(bac));
  if (guardado.p_datos.nuevos.length) fallas.push('La variante sigue en la fila');
  // otra variante más sobre el mismo (antes no se podía: ya no salía en la búsqueda) desde el editor, con uno que ya estaba aparte
  await p.locator('[data-edit="bacalao"]').click(); await p.waitForTimeout(300);
  await p.locator('#var-box summary').click();
  await p.selectOption('#var-sel', 'bacalao-2'); await p.waitForTimeout(100);
  if (!/Gadus Macrocephalus/.test(await p.locator('#var-prev').innerText())) fallas.push('Vista previa de la variante: ' + await p.locator('#var-prev').innerText());
  await p.click('#var-ok'); await p.waitForTimeout(900);
  bac = guardado.p_datos.productos.find(x => x.id === 'bacalao');
  if (!bac || bac.presentaciones.length !== 3 || guardado.p_datos.productos.some(x => x.id === 'bacalao-2') || !bac.presentaciones.some(v => v.texto === 'Gadus Macrocephalus' && v.ref === 'Bacalao Gadus Macrocephalus|||||')) fallas.push('Variante desde el editor: ' + JSON.stringify(guardado.p_datos.productos.filter(x => x.id.startsWith('bacalao'))));
  if (await p.locator('#f-nombre').inputValue() !== 'Bacalao') fallas.push('No volvió a abrir el producto juntado');
  const w0 = await p.evaluate(() => document.documentElement.scrollWidth); if (w0 > 361) fallas.push('Editor se sale de la pantalla: ' + w0);
  await p.click('#ed-cancel'); await p.waitForTimeout(200);
  // 5c) Yobel cambió el nombre de una presentación («750ml» → «750 ml»): reemplaza la vieja, no la repite
  datos.productos.push({ id: 'ts', nombre: 'Aceite de Oliva - Tierra Santa', categoria: 'Grasas', emoji: '🫒', presentaciones: [
    { texto: '1L', precio: 20, ref: 'Aceite de Oliva - Tierra Santa|||1L||', stock: 4 },
    { texto: '750ml', precio: 15, ref: 'Aceite de Oliva - Tierra Santa|||750ml||', stock: 2, medida: 'l', sin_actualizar: '2026-11-30T12:00:00Z' } ] });
  datos.nuevos = [{ ref: 'Aceite de Oliva - Tierra Santa|||750 ml||', producto: 'Aceite de Oliva - Tierra Santa', categoria: 'Grasas', precio: 16, stock: 9, texto: '750 ml' }];
  await p.reload(); await p.waitForTimeout(1500);
  await p.click('#tab-catalogo'); await p.waitForTimeout(300);
  const tit = p.locator('.cola-item', { hasText: 'Tierra Santa' });
  await tit.locator('[data-cola-buscar]').fill('tierra'); await p.waitForTimeout(200);
  await tit.locator('[data-cola="var-elegir"]').first().click(); await p.waitForTimeout(900);
  const ts = guardado.p_datos.productos.find(x => x.id === 'ts');
  const tsp = ts ? ts.presentaciones.map(v => v.texto + '=' + v.precio + (v.sin_actualizar ? '⏸' : '') + (v.medida ? '/' + v.medida : '')).join('|') : '';
  if (tsp !== '1L=20|750 ml=16/l' || ts.nombre !== 'Aceite de Oliva - Tierra Santa') fallas.push('Presentación repetida: ' + tsp + ' · ' + (ts && ts.nombre));
  // 6) emojis: 🌰 y 🥑 fijos, y el que ya usa un producto (🥭, escrito con el teclado) sale como botón
  await p.locator('[data-edit="jamon"]').click(); await p.waitForTimeout(300);
  const ems = await p.locator('#emojis button').evaluateAll(bs => bs.map(x => x.dataset.em));
  for (const e of ['🌰', '🥑', '🥭']) if (!ems.includes(e)) fallas.push('Falta el botón ' + e + ': ' + ems.join(''));
  if (ems[ems.length - 1] !== '🔹') fallas.push('🔹 debe ir de último');
  if (ems.filter(e => e === '🥭').length !== 1) fallas.push('🥭 repetido');
  if (ems.some(e => /[a-z]/i.test(e))) fallas.push('Un texto salió como emoji: ' + ems.join(' '));
  const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 361) fallas.push('Se sale de la pantalla: ' + w);
  await b.close();
  if (fallas.length) { console.error('FALLAS (' + fallas.length + '):\n- ' + fallas.join('\n- ')); process.exit(1); }
  console.log('OK: nuevos de Yobel en la fila de aprobar (motivo, juntar, agregar, descartar; el CSV tampoco crea).');
})();
