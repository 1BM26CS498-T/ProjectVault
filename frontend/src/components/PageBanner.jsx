export default function PageBanner({
  eyebrow,
  title,
  subtitle,
  image = '/images/portal-backdrop.jpg',
  badge,
  actions,
  backButton,
  children,
  compact = false,
}) {
  return (
    <section
      className={`group relative isolate overflow-hidden rounded-3xl border border-brand-200/60 bg-[#475368] text-slate-50 shadow-lg shadow-slate-900/[0.06] ${
        compact ? 'px-6 py-7 sm:px-8' : 'px-6 py-9 sm:px-10 sm:py-11'
      }`}
    >
      {image && (
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20 bg-cover bg-center opacity-50 transition-transform duration-700 ease-out group-hover:scale-[1.03]"
          style={{ backgroundImage: `url('${image}')` }}
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-gradient-to-r from-[#3f4a5e]/90 via-[#4d5b72]/82 to-[#53706a]/76"
      />
      <div
        aria-hidden="true"
        className="animate-float-slow pointer-events-none absolute -right-16 -top-20 -z-10 h-64 w-64 rounded-full bg-brand-200/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/3 -z-10 h-56 w-56 rounded-full bg-sage-200/20 blur-3xl"
      />

      {backButton && <div className="mb-4">{backButton}</div>}

      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2.5">
            {eyebrow && (
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-brand-50 backdrop-blur-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-sage-200" />
                {eyebrow}
              </span>
            )}
            {badge}
          </div>

          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl md:text-4xl">
            {title}
          </h1>

          {subtitle && (
            <p className="mt-2.5 max-w-2xl text-sm leading-6 text-slate-100/90 sm:text-base">
              {subtitle}
            </p>
          )}
        </div>

        {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
      </div>

      {children && <div className="mt-6">{children}</div>}
    </section>
  );
}
