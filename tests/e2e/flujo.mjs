import { chromium } from "playwright";
const B = process.env.APP_URL ?? "http://localhost:3000";
const suf = Date.now().toString(36);
const S = { nombre: "Samuel", email: `samuel.${suf}@prueba.local`, pass: "ClaveSegura123" };
const L = { nombre: "Laura", email: `laura.${suf}@prueba.local`, pass: "ClaveSegura456" };
const out = process.env.CAPTURAS ?? "capturas";
import { mkdirSync } from "node:fs"; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--no-sandbox"], ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
const log = (...a) => console.log("•", ...a);
const errores = [];

async function nuevo(vp = { width: 1366, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp, locale: "es-CO" });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errores.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
  return p;
}
async function registrar(p, u, url = `${B}/registro`) {
  await p.goto(url);
  await p.fill("#nombre", u.nombre); await p.fill("#email", u.email); await p.fill("#password", u.pass);
  await p.click("button:has-text('Crear cuenta')");
  await p.waitForLoadState("networkidle");
}
async function registrarMov(p, { tipo = "Gasto", monto, desc, cuenta, categoria, recurrente }) {
  await p.goto(`${B}/movimientos/nuevo`);
  await p.click(`button:has-text('${tipo}')`);
  await p.fill("#monto", monto); await p.fill("#descripcion", desc);
  await p.selectOption("select[name=account_id]", { label: cuenta });
  if (categoria) await p.selectOption("#category_id", { label: categoria }, { timeout: 5000 }).catch(async (e) => { await p.screenshot({ path: `${out}/fallo.png`, fullPage: true }); console.log(await p.locator("#category_id").innerHTML()); throw e; });
  if (recurrente) { await p.check("input[name=recurrente]"); }
  await p.click("button:has-text('Registrar')");
  await p.waitForURL(/movimientos\?ok=1/, { timeout: 10000 }).catch(async () => {
    await p.screenshot({ path: `${out}/fallo.png`, fullPage: true }); throw new Error("No se guardó: " + p.url() + " " + (await p.locator("[role=alert]").textContent().catch(() => "?")));
  });
}

const s = await nuevo();
await registrar(s, S);
log("Samuel registrado, URL:", s.url());
await s.goto(`${B}/configuracion`);
await s.fill("input[name=nombre][placeholder='Nuestro hogar']", "Nuestro hogar");
await s.click("button:has-text('Crear')");
await s.waitForURL(/ok=hogar/);
await s.fill("#email", L.email);
await s.click("button:has-text('Crear enlace')");
await s.waitForURL(/invitacion=/);
const enlace = (await s.locator("code").textContent()).trim();
log("Enlace de invitación:", enlace.slice(0, 45) + "…");

// Cuenta personal y movimientos personales
await s.click("button[value=personal]"); await s.waitForLoadState("networkidle");
await s.goto(`${B}/mi-dinero`);
await s.fill("input[name=nombre][placeholder^='Nombre']", "Bancolombia");
await s.fill("input[name=saldo_inicial]", "2.000.000");
await s.click("button:has-text('Agregar cuenta')");
await s.waitForURL(/ok=cuenta/);
await registrarMov(s, { tipo: "Ingreso", monto: "3.000.000", desc: "Salario", cuenta: "Bancolombia", categoria: "Salario" });
await registrarMov(s, { monto: "45.000", desc: "Taxi", cuenta: "Bancolombia", categoria: "Transporte" });
log("Movimientos personales de Samuel OK");

// Laura acepta
const l = await nuevo();
await l.goto(enlace);
await l.click("text=Crear mi cuenta");
await l.fill("#nombre", L.nombre); await l.fill("#email", L.email); await l.fill("#password", L.pass);
await l.click("button:has-text('Crear cuenta')");
await l.waitForURL(/invitacion\//);
await l.click("button:has-text('Unirme')");
await l.waitForURL(`${B}/`);
log("Laura se unió. Cabecera:", (await l.locator("header span").first().textContent()).trim());

// Gasto compartido recurrente (Samuel)
await s.click("button[value=compartido]"); await s.waitForLoadState("networkidle");
await registrarMov(s, { monto: "1.300.000", desc: "Arriendo", cuenta: "Fondo común", categoria: "Vivienda", recurrente: true });
await registrarMov(s, { monto: "800.000", desc: "Mercado", cuenta: "Fondo común", categoria: "Alimentación" });
log("Gastos compartidos OK");

// Privacidad: Laura en personal no ve nada de Samuel
await l.click("button[value=personal]"); await l.waitForLoadState("networkidle");
await l.goto(`${B}/movimientos`);
const textoLaura = (await l.locator("main ul").allTextContents()).join(" ");
log("Laura ve 'Salario' de Samuel en su espacio personal?", textoLaura.includes("Salario"), "| ve 'Taxi'?", textoLaura.includes("Taxi"));
await l.click("button[value=compartido]"); await l.waitForLoadState("networkidle");
await l.goto(`${B}/movimientos`);
log("Laura ve el Arriendo compartido?", (await l.locator("main").textContent()).includes("Arriendo"));

// Meta compartida de independencia + aportes
await s.goto(`${B}/metas`);
await s.selectOption("select[name=espacio]", "compartido");
await s.fill("input[name=nombre][placeholder='Fondo de emergencia']", "Independizarnos");
await s.fill("input[name=objetivo]", "20.000.000");
await s.fill("input[name=fecha_limite]", "2027-12-31");
await s.fill("input[name=pct_primero]", "60");
await s.check("input[name=es_independencia]");
await s.click("button:has-text('Crear meta')");
await s.waitForURL(/ok=meta/);
await s.fill("article input[name=monto]", "500.000");
await s.selectOption("article select[name=desde]", { label: "Bancolombia (mía)" });
await s.click("article button:has-text('Aportar')");
await s.waitForURL(/ok=aporte/);
log("Meta creada y aporte de Samuel OK");
await s.screenshot({ path: `${out}/metas.png`, fullPage: true });

// Inicio compartido
await s.goto(`${B}/`);
await s.screenshot({ path: `${out}/inicio-compartido.png`, fullPage: true });
await s.click("button[value=personal]"); await s.waitForLoadState("networkidle");
await s.screenshot({ path: `${out}/inicio-personal.png`, fullPage: true });
const saldoTxt = await s.locator("text=Saldo disponible").locator("..").textContent();
log("Samuel saldo disponible:", saldoTxt.replace(/\s+/g, " "));
await s.goto(`${B}/mi-dinero`);
await s.screenshot({ path: `${out}/mi-dinero.png`, fullPage: true });

// Independencia
await s.goto(`${B}/independencia`);
const ing = s.locator("fieldset").first().locator("input").first();
await ing.fill("3.000.000");
await s.locator("fieldset").first().locator("input").nth(1).fill("1.800.000");
await s.locator("fieldset").nth(1).locator("input").first().fill("2.500.000");
await s.locator("fieldset").nth(1).locator("input").nth(1).fill("1.700.000");
await s.click("button:has-text('Guardar plan')");
await s.waitForSelector("text=Plan guardado.");
await s.screenshot({ path: `${out}/independencia.png`, fullPage: true });
log("Resumen independencia:", (await s.locator("main aside").textContent()).replace(/\s+/g, " ").slice(0, 400));
await s.click("button:has-text('Conservador')");
log("Conservador:", (await s.locator("main aside .tarjeta").nth(1).textContent()).replace(/\s+/g, " ").slice(0, 250));

// Móvil
const m = await nuevo({ width: 390, height: 844 });
await m.goto(`${B}/login`);
await m.fill("#email", L.email); await m.fill("#password", L.pass);
await m.click("button:has-text('Entrar')"); await m.waitForURL(`${B}/`);
await m.screenshot({ path: `${out}/movil-inicio.png`, fullPage: true });
await m.goto(`${B}/movimientos/nuevo`);
await m.screenshot({ path: `${out}/movil-registrar.png`, fullPage: true });

// Persistencia después de cerrar sesión
await s.goto(`${B}/mas`);
await s.click("button:has-text('Cerrar sesión')");
await s.waitForURL(/login/);
await s.fill("#email", S.email); await s.fill("#password", S.pass);
await s.click("button:has-text('Entrar')"); await s.waitForURL(`${B}/`);
await s.goto(`${B}/movimientos`);
log("Tras volver a entrar, Samuel ve su Salario?", (await s.locator("main").textContent()).includes("Salario"));

log("Errores de consola:", errores.length ? errores : "ninguno");
await browser.close();
