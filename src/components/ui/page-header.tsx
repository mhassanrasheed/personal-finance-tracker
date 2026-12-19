export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-6 md:mb-8">
      <h1 className="text-[1.75rem] leading-9 font-medium text-ink">{title}</h1>
      {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
    </header>
  );
}
