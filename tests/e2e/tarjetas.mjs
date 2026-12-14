// Flujo de tarjeta de crédito: crear, comprar, pagar, cargo de intereses.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const B = process.env.APP_URL ?? "http://localhost:3000";
const suf = Date.now().toString(36);
const out = process.env.CAPTURAS ?? "capturas"; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--no-sandbox"], ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
const errores = [];
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "es-CO" });
const p = await ctx.newPage();
p.on("pageerror", (e) => errores.push(e.message));
p.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
const texto = async (sel) => (await p.locator(sel).first().innerText()).replace(/\n+/g, " | ");

await p.goto(`${B}/registro`);
await p.fill("#nombre", "Samuel"); await p.fill("#email", `s.${suf}@prueba.local`); await p.fill("#password", "ClaveSegura123");
await p.click("button:has-text('Crear cuenta')"); await p.waitForLoadState("networkidle");
await p.goto(`${B}/mi-dinero`);
await p.fill("input[name=nombre][placeholder^='Nombre']", "Bancolombia");
await p.fill("input[name=saldo_inicial]", "2.000.000");
await p.click("button:has-text('Agregar cuenta')"); await p.waitForURL(/ok=cuenta/);

await p.goto(`${B}/deudas`);
await p.selectOption("select[name=clase]", "tarjeta");
await p.fill("input[name=nombre][placeholder='Tarjeta de crédito']", "Nu");
await p.fill("input[name=saldo]", "800.000"); await p.fill("input[name=cupo]", "3.000.000");
await p.fill("input[name=tasa]", "25"); await p.fill("input[name=cuota]", "300.000"); await p.fill("input[name=dia_pago]", "5");
await p.click("button:text-is('Registrar')"); await p.waitForURL(/ok=tarjeta/);
const nu = () => p.locator("article", { hasText: "Nu" });
console.log("creada:", (await nu().innerText()).replace(/\n+/g, " | ").slice(0, 300));

// compra
await nu().locator("input[name=monto]").first().fill("120.000");
await nu().locator("input[name=descripcion]").fill("Mercado");
await nu().locator("select[name=categoria]").selectOption({ label: "Alimentación" });
await nu().locator("button:has-text('Registrar compra')").click(); await p.waitForURL(/ok=compra/);
console.log("tras compra:", (await nu().innerText()).replace(/\n+/g, " | ").slice(0, 200));

// pago
console.log("pago sugerido:", await nu().locator("form:has(button:has-text('Pagar tarjeta')) input[name=monto]").inputValue());
await nu().locator("select[name=cuenta]").selectOption({ label: "Bancolombia" });
await nu().locator("button:has-text('Pagar tarjeta')").click(); await p.waitForURL(/ok=pago_tarjeta/);
console.log("tras pago:", (await nu().innerText()).replace(/\n+/g, " | ").slice(0, 200));

// intereses
await nu().locator("summary:has-text('El banco cobró')").click();
await nu().locator("form:has(button:has-text('Registrar cargo')) input[name=monto]").fill("15.000");
await nu().locator("button:has-text('Registrar cargo')").click(); await p.waitForURL(/ok=cargo/);
console.log("tras cargo:", (await nu().innerText()).replace(/\n+/g, " | ").slice(0, 200));
await p.screenshot({ path: `${out}/tarjeta.png`, fullPage: true });

await p.goto(`${B}/`);
console.log("inicio:", await texto("section"));
await p.goto(`${B}/mi-dinero`);
console.log("mi dinero:", await texto("section"));
console.log("cuentas:", (await p.locator("text=Cuentas").first().locator("..").innerText()).replace(/\n+/g, " | ").slice(0, 300));
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-CO", storageState: await ctx.storageState() });
const pm = await m.newPage(); await pm.goto(`${B}/deudas`); await pm.screenshot({ path: `${out}/tarjeta-movil.png`, fullPage: true });
console.log("errores:", errores);
await browser.close();
