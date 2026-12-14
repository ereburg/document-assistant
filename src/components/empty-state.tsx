export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <section className="rounded-3xl border border-dashed border-border bg-card/90 px-6 py-16 text-center shadow-sm">
      <h1 className="text-4xl tracking-tight">{title}</h1>
      <p className="mx-auto mt-3 max-w-lg text-muted-foreground">{text}</p>
    </section>
  );
}
