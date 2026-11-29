export default function StatusBadge({ status = 'Unknown' }) {
  const styles = {
    approved: 'border-brand-200 bg-brand-50 text-brand-800',
    verified: 'border-sage-200 bg-sage-50 text-sage-800',
    rejected: 'border-rose-200 bg-rose-50 text-rose-800',
    pending: 'border-sand-200 bg-sand-50 text-sand-800',
    submitted: 'border-brand-200 bg-brand-100/70 text-brand-800',
    changes_requested: 'border-sand-300 bg-sand-100/80 text-sand-900',
    active: 'border-sage-200 bg-sage-50 text-sage-800',
    suspended: 'border-rose-200 bg-rose-50 text-rose-800',
  };

  const dotColors = {
    approved: 'bg-brand-500',
    verified: 'bg-sage-600',
    rejected: 'bg-rose-500',
    pending: 'bg-sand-500',
    submitted: 'bg-brand-600',
    changes_requested: 'bg-sand-600',
    active: 'bg-sage-600',
    suspended: 'bg-rose-500',
  };

  const key = String(status).toLowerCase().replaceAll(' ', '_');
  const label = String(status).replaceAll('_', ' ');

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold capitalize ${
        styles[key] || 'border-slate-200 bg-slate-100 text-slate-700'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotColors[key] || 'bg-slate-500'}`} />
      {label}
    </span>
  );
}
