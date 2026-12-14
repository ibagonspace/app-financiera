import {
  LayoutDashboard, Wallet, Users, ArrowLeftRight, Target, Home, PiggyBank, CreditCard, BarChart3, Settings,
} from "lucide-react";

export const SECCIONES = [
  { href: "/", texto: "Inicio", icono: LayoutDashboard },
  { href: "/mi-dinero", texto: "Mi dinero", icono: Wallet },
  { href: "/compartido", texto: "Dinero compartido", icono: Users },
  { href: "/movimientos", texto: "Movimientos", icono: ArrowLeftRight },
  { href: "/metas", texto: "Metas de ahorro", icono: Target },
  { href: "/independencia", texto: "Independencia", icono: Home },
  { href: null, texto: "Presupuestos", icono: PiggyBank },
  { href: "/deudas", texto: "Deudas", icono: CreditCard },
  { href: null, texto: "Informes", icono: BarChart3 },
  { href: "/configuracion", texto: "Configuración", icono: Settings },
] as const;
