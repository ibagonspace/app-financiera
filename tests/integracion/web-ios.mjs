// Pruebas de integración web ↔ iOS sobre la MISMA base de datos.
// La web corre con `next start` (APP_URL) y la app iOS corre su mismo código
// exportado para navegador (IOS_URL, `npx expo export --platform web`) en un
// "teléfono" de 390×844. Cada contexto del navegador es un dispositivo distinto.
// Uso: CHROME=... APP_URL=http://localhost:3000 IOS_URL=http://localhost:8081 node tests/integracion/web-ios.mjs
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const W = process.env.APP_URL ?? "http://localhost:3000";
const M = process.env.IOS_URL ?? "http://localhost:8081";
const out = process.env.CAPTURAS ?? "capturas/integracion";
mkdirSync(out, { recursive: true });
const suf = Date.now().toString(36);
const S = { nombre: "Samuel", email: `samuel.${suf}@prueba.local`, pass: "ClaveSegura123" };
const L = { nombre: "Laura", email: `laura.${suf}@prueba.local`, pass: "ClaveSegura456" };
const browser = await chromium.launch({ args: ["--no-sandbox"], ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
const errores = [];
const resultados = [];
const ok = (n, nombre, pasa, detalle = "") => {
  resultados.push({ n, nombre, pasa, detalle });
  console.log(`${pasa ? "✔" : "✘"} ${n}. ${nombre}${detalle ? ` — ${detalle}` : ""}`);
};
const pesos = (t) => Number((t.match(/−?\$\s?[\d.]+/)?.[0] ?? "").replace(/[^\d−]/g, "").replace("−", "-"));

async function dispositivo(movil) {
  const ctx = await browser.newContext({ viewport: movil ? { width: 390, height: 844 } : { width: 1366, height: 900 }, locale: "es-CO" });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errores.push(`${movil ? "iOS" : "web"}: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(m.text())) errores.push(`${movil ? "iOS" : "web"}: ${m.text()}`); });
  return { ctx, p };
}

// ---------- Web ----------
async function webRegistrar(p, u, url = `${W}/registro`) {
  await p.goto(url);
  await p.fill("#nombre", u.nombre); await p.fill("#email", u.email); await p.fill("#password", u.pass);
  await p.click("button:has-text('Crear cuenta')");
  await p.waitForLoadState("networkidle");
}
async function webEspacio(p, v) { await p.goto(`${W}/`); await p.click(`button[value=${v}]`); await p.waitForLoadState("networkidle"); }
async function webMov(p, { tipo = "Gasto", monto, desc, cuenta, categoria }) {
  await p.goto(`${W}/movimientos/nuevo`);
  await p.click(`button:has-text('${tipo}')`);
  await p.fill("#monto", monto); await p.fill("#descripcion", desc);
  await p.selectOption("select[name=account_id]", { label: cuenta });
  if (categoria) await p.selectOption("#category_id", { label: categoria });
  await p.click("button:has-text('Registrar')");
  await p.waitForURL(/movimientos\?ok=1/, { timeout: 10000 });
}
const webTexto = async (p, ruta) => { await p.goto(`${W}${ruta}`); await p.waitForLoadState("networkidle"); return (await p.locator("main").innerText()).replace(/\s+/g, " "); };
const webIndicador = async (p, titulo) => pesos(await p.locator("main p", { hasText: new RegExp(`^${titulo}$`, "i") }).first().locator("..").innerText());

// ---------- iOS (código de la app, en navegador) ----------
async function iosEntrar(p, u) {
  await p.goto(`${M}/login`);
  await p.getByLabel("Correo").fill(u.email);
  await p.getByLabel("Contraseña").fill(u.pass);
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.getByTestId("saldo-tarjeta").waitFor({ timeout: 20000 });
}
async function iosEspacio(p, nombre) {
  await p.goto(`${M}/`);
  await p.getByRole("tab", { name: nombre }).first().click();
  await p.getByTestId("saldo-tarjeta").waitFor();
  await p.waitForTimeout(800);
}
async function iosMov(p, { tipo = "Gasto", monto, desc, cuenta, categoria }, navegar = true) {
  if (navegar) await p.goto(`${M}/registrar`);
  await p.getByRole("tab", { name: tipo, exact: true }).click();
  await p.getByLabel("Monto (COP)").fill(monto);
  await p.getByLabel("Descripción").fill(desc);
  await p.getByRole("button", { name: cuenta, exact: true }).first().click();
  if (categoria) await p.getByRole("button", { name: categoria, exact: true }).first().click();
  await p.getByRole("button", { name: "Registrar", exact: true }).click();
  await p.waitForURL((u) => !u.pathname.includes("registrar"), { timeout: 15000 }).catch(async (e) => {
    await p.screenshot({ path: `${out}/fallo-ios.png`, fullPage: true });
    throw new Error(`No se guardó en iOS: ${(await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 400)}`);
  });
}
const iosTexto = async (p, ruta) => {
  await p.goto(`${M}${ruta}`);
  await p.waitForTimeout(2500);
  return (await p.locator("body").innerText()).replace(/\s+/g, " ");
};
const iosIndicador = async (p, titulo) => pesos(titulo === "Saldo disponible"
  ? await p.getByTestId("saldo-tarjeta").innerText()
  : await p.getByText(titulo, { exact: true }).first().locator("..").innerText());

// =====================================================================
// Preparación (web): Samuel crea hogar, cuenta y la invitación; Laura se une.
const sw = await dispositivo(false);
await webRegistrar(sw.p, S);
await sw.p.goto(`${W}/configuracion`);
await sw.p.fill("input[name=nombre][placeholder='Nuestro hogar']", "Nuestro hogar");
await sw.p.click("button:has-text('Crear')"); await sw.p.waitForURL(/ok=hogar/);
await sw.p.fill("#email", L.email);
await sw.p.click("button:has-text('Crear enlace')"); await sw.p.waitForURL(/invitacion=/);
const enlace = (await sw.p.locator("code").textContent()).trim();
await webEspacio(sw.p, "personal");
await sw.p.goto(`${W}/mi-dinero`);
await sw.p.fill("input[name=nombre][placeholder^='Nombre']", "Bancolombia");
await sw.p.fill("input[name=saldo_inicial]", "2.000.000");
await sw.p.click("button:has-text('Agregar cuenta')"); await sw.p.waitForURL(/ok=cuenta/);
const lw = await dispositivo(false);
await lw.p.goto(enlace);
await lw.p.click("text=Crear mi cuenta");
await lw.p.fill("#nombre", L.nombre); await lw.p.fill("#email", L.email); await lw.p.fill("#password", L.pass);
await lw.p.click("button:has-text('Crear cuenta')"); await lw.p.waitForURL(/invitacion\//);
await lw.p.click("button:has-text('Unirme')"); await lw.p.waitForURL(`${W}/`);
await webEspacio(sw.p, "compartido");
await webMov(sw.p, { monto: "1.300.000", desc: "Arriendo", cuenta: "Fondo común", categoria: "Vivienda" });
await webEspacio(sw.p, "personal");
console.log("Preparación lista (usuarios, hogar, cuentas).");

// 1. Usuario creado en la web inicia sesión en iOS
const si = await dispositivo(true);
try { await iosEntrar(si.p, S); ok(1, "Usuario creado en la web inicia sesión en iOS", true); }
catch (e) { ok(1, "Usuario creado en la web inicia sesión en iOS", false, e.message); }
await si.p.screenshot({ path: `${out}/ios-inicio.png` });

// 2. Ingreso registrado en iOS aparece en la web
await iosEspacio(si.p, "Mi dinero");
await iosMov(si.p, { tipo: "Ingreso", monto: "250.000", desc: "Bono iOS", cuenta: "Bancolombia", categoria: "Salario" });
ok(2, "Ingreso registrado en iOS aparece en la web", (await webTexto(sw.p, "/movimientos")).includes("Bono iOS"));

// 3. Gasto registrado en la web aparece en iOS
await webMov(sw.p, { monto: "32.000", desc: "Almuerzo web", cuenta: "Bancolombia", categoria: "Alimentación" });
const movIos = await iosTexto(si.p, "/movimientos");
ok(3, "Gasto registrado en la web aparece en iOS", movIos.includes("Almuerzo web"));
await si.p.screenshot({ path: `${out}/ios-movimientos.png` });

// 4. Meta creada en iOS aparece en la web (y la pareja la ve)
await si.p.goto(`${M}/metas`);
await si.p.getByRole("button", { name: "+ Nueva meta" }).click();
await si.p.getByRole("tab", { name: "Compartida" }).click();
await si.p.getByLabel("Nombre").fill("Viaje iOS");
await si.p.getByLabel("Cantidad objetivo").fill("3.000.000");
await si.p.getByRole("button", { name: "Crear meta" }).click();
await si.p.getByText("Viaje iOS").first().waitFor();
await si.p.waitForTimeout(2500);
ok(4, "Meta creada en iOS aparece en la web", (await webTexto(sw.p, "/metas")).includes("Viaje iOS") && (await webTexto(lw.p, "/metas")).includes("Viaje iOS"));

// 5. Meta modificada en la web (aporte) se actualiza en iOS
await sw.p.goto(`${W}/metas`);
const art = sw.p.locator("article", { hasText: "Viaje iOS" });
await art.locator("input[name=monto]").fill("100.000");
await art.locator("select[name=desde]").selectOption({ label: "Bancolombia (mía)" });
await art.locator("button:has-text('Aportar')").click(); await sw.p.waitForURL(/ok=aporte/);
const metasIos = await iosTexto(si.p, "/metas");
ok(5, "Aporte a la meta hecho en la web se ve en iOS", /Viaje iOS.*\$\s?100\.000/.test(metasIos), metasIos.match(/Viaje iOS.{0,120}/)?.[0]);
await si.p.screenshot({ path: `${out}/ios-metas.png` });

// 6 y 7. Privacidad y lo compartido, con Laura en iOS
const li = await dispositivo(true);
await iosEntrar(li.p, L);
await iosEspacio(li.p, "Mi dinero");
const lauraPersonal = await iosTexto(li.p, "/movimientos");
ok(6, "Lo privado de Samuel no aparece en el iPhone de Laura", !lauraPersonal.includes("Bono iOS") && !lauraPersonal.includes("Almuerzo web"));
await iosEspacio(li.p, "Compartido");
const lauraComun = await iosTexto(li.p, "/movimientos");
ok(7, "Lo compartido (Arriendo, de la web) aparece en el iPhone de Laura", lauraComun.includes("Arriendo"));

// 8 y 9. Indicadores y saldos iguales en web e iOS (Samuel, Mi dinero)
await webEspacio(sw.p, "personal");
await iosEspacio(si.p, "Mi dinero");
const indic = {};
for (const t of ["Saldo disponible", "Ingresos del mes", "Gastos del mes"]) indic[t] = [await webIndicador(sw.p, t), await iosIndicador(si.p, t)];
ok(8, "Indicadores del inicio iguales en web e iOS", Object.values(indic).every(([a, b]) => a === b && !Number.isNaN(a)), JSON.stringify(indic));
const saldoWeb = pesos((await webTexto(sw.p, "/mi-dinero")).match(/Bancolombia.{0,60}/)?.[0] ?? "");
const saldoIos = pesos((await iosTexto(si.p, "/dinero?espacio=personal")).match(/Bancolombia.{0,60}/)?.[0] ?? "");
ok(9, "Saldo de la cuenta igual en web e iOS", saldoWeb === saldoIos && saldoWeb === 2_000_000 + 250_000 - 32_000 - 100_000, `web ${saldoWeb} · iOS ${saldoIos}`);
await si.p.screenshot({ path: `${out}/ios-dinero.png`, fullPage: true });

// 11. Sin internet: registrar en iOS sin conexión y que suba al volver
await si.p.goto(`${M}/registrar`);
await si.p.getByLabel("Monto (COP)").waitFor();
await si.ctx.setOffline(true);
await si.p.waitForTimeout(500);
await iosMov(si.p, { monto: "18.000", desc: "Sin señal", cuenta: "Bancolombia", categoria: "Transporte" }, false);
await si.p.getByRole("tab", { name: /Movimientos/ }).click().catch(() => {});
await si.p.waitForTimeout(800);
const pendiente = (await si.p.locator("body").innerText()).includes("pendiente de subir");
await si.p.screenshot({ path: `${out}/ios-sin-internet.png` });
const antes = (await webTexto(sw.p, "/movimientos")).includes("Sin señal");
await si.ctx.setOffline(false);
await si.p.waitForTimeout(6000);
const despues = (await webTexto(sw.p, "/movimientos")).includes("Sin señal");
ok(11, "Sin internet: se guarda en el teléfono y sube al volver la conexión", pendiente && !antes && despues, `pendiente en iOS: ${pendiente} · en la web antes: ${antes} · después: ${despues}`);

// 12. Conflicto: Samuel edita sin internet un gasto compartido que Laura cambia en la web
await iosEspacio(si.p, "Compartido");
await si.p.goto(`${M}/movimientos`);
await si.p.getByText("Arriendo").first().click();
await si.p.getByLabel("Monto (COP)").waitFor();
await si.ctx.setOffline(true);
await si.p.getByLabel("Monto (COP)").fill("1.350.000");
await si.p.getByRole("button", { name: "Guardar cambios" }).click();
await si.p.waitForTimeout(800);
const colaConflicto = await si.p.evaluate(() => localStorage.getItem("cola-cambios:v1"));
if (!colaConflicto?.includes("1350000")) console.log("  (la edición sin internet no quedó en la cola:", colaConflicto?.slice(0, 200), ")");
await webEspacio(lw.p, "compartido");
await lw.p.goto(`${W}/movimientos`);
await lw.p.click("a:has-text('Arriendo')");
await lw.p.fill("#monto", "1.400.000");
await lw.p.click("button:has-text('Guardar cambios')");
await lw.p.waitForURL(/movimientos\?ok/, { timeout: 10000 });
await si.ctx.setOffline(false);
await si.p.waitForTimeout(6000);
await si.p.goto(`${M}/pendientes`);
await si.p.waitForTimeout(1500);
const txtPend = (await si.p.locator("body").innerText()).replace(/\s+/g, " ");
await si.p.screenshot({ path: `${out}/ios-conflicto.png` });
const nube = await webTexto(lw.p, "/movimientos");
ok(12, "Conflicto entre los dos: no se pisa el cambio de la pareja y se avisa", /pareja cambió/i.test(txtPend) && nube.includes("1.400.000") && !nube.includes("1.350.000"), txtPend.match(/Tu pareja.{0,80}/)?.[0]);
await si.p.getByRole("button", { name: "Dejar la de la nube" }).click({ timeout: 5000 }).catch(() => {});

// 10. Persistencia: cerrar sesión y entrar desde "otro iPhone"
await si.p.goto(`${M}/mas`);
await si.p.getByText("Cerrar sesión").click();
await si.p.getByLabel("Correo").waitFor();
const otro = await dispositivo(true);
await iosEntrar(otro.p, S);
await iosEspacio(otro.p, "Mi dinero");
const persiste = await iosTexto(otro.p, "/movimientos");
ok(10, "Los datos siguen tras cerrar sesión y entrar en otro dispositivo", ["Bono iOS", "Almuerzo web", "Sin señal"].every((x) => persiste.includes(x)));

console.log("\nErrores de consola:", errores.length ? errores : "ninguno");
const fallos = resultados.filter((r) => !r.pasa);
console.log(`\n${resultados.length - fallos.length}/${resultados.length} escenarios OK`);
await browser.close();
process.exit(fallos.length ? 1 : 0);
