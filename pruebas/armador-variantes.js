/* Armador: «Posibles variantes» (1/12/2026). Sugiere grupos (misma categoría, misma marca o sin marca, nombre parecido),
   uno a la vez: Juntar (los marcados), No son variantes (no vuelve) o Después.
   Uso: python3 -m http.server 8765 y luego: node pruebas/armador-variantes.js */
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const BASE = process.env.BASE || 'http://localhost:8765';
(async () => {
  const fallas = [];
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const p = await b.newPage({ viewport: { width: 360, height: 800 } });
  p.on('pageerror', e => fallas.push('JS: ' + e.message));
  const pr = (id, nombre, cat, precio, extra) => Object.assign({ id, nombre, categoria: cat, emoji: '🔹', presentaciones: [{ texto: '', precio, ref: nombre + '|||||', stock: 2 }] }, extra || {});
  let datos = { ajustes: {}, nuevos: [], productos: [
    pr('bac-macro', 'Bacalao Noruego Gadus Macrocephalus 4/6 - Jangaard', 'Pescados', 20),
    pr('bac-morhua', 'Bacalao Noruego Gadus Morhua', 'Pescados', 18, { ficha: 'De Noruega', emoji: '🐟' }),
    pr('bac-molva', 'Bacalao Noruego Molva 7/9 - Jangaard', 'Pescados', 14),
    pr('q-cabra-14', 'Queso de Cabra 1/4 Torta - García Baquero', 'Quesos', 25),
    pr('q-cabra-3', 'Queso de Cabra 3 Kg - García Baquero', 'Quesos', 90),
    pr('q-semi', 'Queso Semicurado 3 Kg - García Baquero', 'Quesos', 80),
    pr('ruota-a', 'Parmesano Rueda - Castelli', 'Al Mayor', 900),
    pr('ruota-b', 'Parmesano Rueda - Fratelli', 'Al Mayor', 850),
    pr('jamon', 'Jamón serrano', 'Charcutería', 30),
    pr('vin-viejo', 'Vinagre de vino tinto 1L - Rioja Vina', 'Vinagres', 8, { notas: 'Va con ensaladas' }),
    pr('vin-nuevo', 'Vinagre de Vino Tinto 1L - Rioja Vina', 'Vinagres', 8),
    { id: 'vainilla', nombre: 'Vainilla', categoria: 'Condimentos', emoji: '🌿', presentaciones: [{ texto: '1 unidad', precio: 4000, medida: 'g', ref: 'Vainilla 1 unidad|||||', stock: 0.04 }] } ] };
  datos.productos[9].presentaciones[0].sin_actualizar = '2026-10-29T15:18:38Z';
  let guardado = null;
  await p.route('**/config.js', r => r.fulfill({ contentType: 'application/javascript', body: 'window.BARQUERO_CONFIG={supabaseUrl:"http://sb.test",supabaseKey:"k"};' }));
  await p.route('http://sb.test/**', async r => {
    const u = r.request().url();
    if (u.includes('armador_datos')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ datos, editado_en: '2026-12-01T00:00:00Z' }]) });
    if (u.includes('rpc/es_admin')) return r.fulfill({ contentType: 'application/json', body: 'true' });
    if (u.includes('rpc/guardar_armador')) { guardado = JSON.parse(r.request().postData()); datos = guardado.p_datos; return r.fulfill({ contentType: 'application/json', body: '"2026-12-01T13:00:00Z"' }); }
    return r.fulfill({ status: 400, contentType: 'application/json', body: '{"message":"no"}' });
  });
  await p.route('**/mensajesBF/tasas.json*', r => r.fulfill({ contentType: 'application/json', body: '{"descuento":40}' }));
  await p.goto(BASE + '/mensajes/');
  await p.evaluate(() => localStorage.setItem('barquero_sesion', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id: 'u1' } })));
  await p.reload(); await p.waitForTimeout(1500);
  await p.click('#tab-catalogo'); await p.waitForTimeout(300);
  const box = p.locator('#variantes');
  // 2 grupos: bacalao y García Baquero; marcas distintas (Castelli/Fratelli) no; un producto solo, no
  // vainilla: Yobel da $4000 el kilo y se vende por gramo → $4 el gramo (con 40 % de descuento, $2.40)
  const cat = await p.locator('#clist').innerText();
  if (!/\$4\/g web/.test(cat) || /4000/.test(cat)) fallas.push('Vainilla por gramo: ' + (cat.match(/.*Vainilla[\s\S]{0,80}/) || [''])[0]);
  if (await box.locator('.pill').innerText() !== '3') fallas.push('Grupos: ' + await box.locator('.pill').innerText());
  let t = await box.innerText();
  if (!/Morhua/.test(t) || !/Macrocephalus/.test(t) || !/Molva/.test(t)) fallas.push('Primer grupo (con ficha primero): ' + t);
  if (!/Queda: Bacalao Noruego - Jangaard/.test(t)) fallas.push('Nombre que queda: ' + t);
  // 1) Juntar los 3: queda el que tiene ficha (su id), con las 3 opciones
  await box.locator('[data-var="juntar"]').click(); await p.waitForTimeout(900);
  const bac = guardado && guardado.p_datos.productos.find(x => x.id === 'bac-morhua');
  const tx = bac ? bac.presentaciones.map(v => v.texto).join('|') : '';
  if (!bac || bac.nombre !== 'Bacalao Noruego - Jangaard' || bac.ficha !== 'De Noruega' || bac.emoji !== '🐟' || tx !== 'Gadus Morhua|Gadus Macrocephalus 4/6|Molva 7/9') fallas.push('Juntar: ' + JSON.stringify(bac));
  if (guardado.p_datos.productos.some(x => x.id === 'bac-macro' || x.id === 'bac-molva')) fallas.push('Los juntados siguen aparte');
  // 2) Desmarcar uno y juntar: Cabra 1/4 + 3 Kg; el Semicurado vuelve a salir con el juntado
  t = await box.innerText();
  if (!/García Baquero/.test(t)) fallas.push('Segundo grupo: ' + t);
  await box.locator('[data-var-p="q-semi"]').uncheck(); await p.waitForTimeout(100);
  if (!/Queda: Queso de Cabra - García Baquero/.test(await box.innerText())) fallas.push('Vista previa al desmarcar: ' + await box.innerText());
  await box.locator('[data-var="juntar"]').click(); await p.waitForTimeout(900);
  const cabra = guardado.p_datos.productos.find(x => x.id === 'q-cabra-14');
  if (!cabra || cabra.presentaciones.map(v => v.texto).join('|') !== '1/4 Torta|3 Kg' || !guardado.p_datos.productos.some(x => x.id === 'q-semi')) fallas.push('Juntar marcados: ' + JSON.stringify(cabra));
  // 3) «Después» lo esconde por ahora; al recargar vuelve; «No son variantes» no vuelve más
  if (!/Semicurado/.test(await box.innerText())) fallas.push('El desmarcado no volvió a salir con el juntado');
  await box.locator('[data-var="luego"]').click(); await p.waitForTimeout(100);
  if (/García Baquero/.test(await box.innerText().catch(() => ''))) fallas.push('«Después» no lo escondió');
  await p.reload(); await p.waitForTimeout(1500); await p.click('#tab-catalogo'); await p.waitForTimeout(300);
  if (!/García Baquero/.test(await box.innerText().catch(() => ''))) fallas.push('Al recargar no volvió');
  await box.locator('[data-var="no"]').click(); await p.waitForTimeout(900);
  if (!(guardado.p_datos.no_variantes || []).some(g => g.includes('q-semi') && g.includes('q-cabra-14'))) fallas.push('No guardó «No son variantes»: ' + JSON.stringify(guardado.p_datos.no_variantes));
  await p.reload(); await p.waitForTimeout(1500); await p.click('#tab-catalogo'); await p.waitForTimeout(300);
  // 4) duplicado: queda el que sigue en Yobel y se lleva las notas del viejo
  t = await box.innerText();
  if (!/Vinagre/.test(t) || !/Ya no está en Yobel/.test(t)) fallas.push('Grupo del vinagre: ' + t);
  await box.locator('[data-var="dup"]').click(); await p.waitForTimeout(100);
  if (!(await box.locator('[data-var-queda="vin-nuevo"]').isChecked())) fallas.push('No eligió solo el que sigue en Yobel');
  await box.locator('[data-var="dup-ok"]').click(); await p.waitForTimeout(900);
  const vin = guardado.p_datos.productos.filter(x => x.id.startsWith('vin-'));
  if (vin.length !== 1 || vin[0].id !== 'vin-nuevo' || vin[0].notas !== 'Va con ensaladas' || vin[0].presentaciones.length !== 1) fallas.push('Duplicado: ' + JSON.stringify(vin));
  if ((guardado.p_datos.descartados || []).length) fallas.push('Descartó el código de uno que ya no está en Yobel');
  await p.reload(); await p.waitForTimeout(1500); await p.click('#tab-catalogo'); await p.waitForTimeout(300);
  if (!(await box.isHidden())) fallas.push('«No son variantes» o el duplicado volvió a salir');
  const w = await p.evaluate(() => document.documentElement.scrollWidth); if (w > 361) fallas.push('Se sale de la pantalla: ' + w);
  await b.close();
  if (fallas.length) { console.error('FALLAS (' + fallas.length + '):\n- ' + fallas.join('\n- ')); process.exit(1); }
  console.log('OK: posibles variantes (sugerir, juntar todos o los marcados, después, no son variantes)');
})();
