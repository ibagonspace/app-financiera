export default function LayoutAuth({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-ahorro text-xl font-bold text-white">IF</div>
          <h1 className="text-xl font-semibold">Independencia Financiera</h1>
          <p className="text-sm text-suave">Tu dinero, nuestro dinero y nuestras metas.</p>
        </div>
        {children}
      </div>
    </main>
  );
}
