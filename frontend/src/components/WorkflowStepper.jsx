export default function WorkflowStepper({ status = 'pending' }) {
  const normalized = String(status || 'pending').toLowerCase();

  let activeStep = 1;
  if (normalized === 'pending' || normalized === 'changes_requested') activeStep = 2;
  else if (normalized === 'approved') activeStep = 3;
  else if (normalized === 'submitted') activeStep = 3;
  else if (normalized === 'verified') activeStep = 4;

  const isRejected = normalized === 'rejected';
  const isChangesRequested = normalized === 'changes_requested';

  const stages = [
    { step: 1, label: 'Proposal Filed', hint: 'Idea & team registered' },
    {
      step: 2,
      label: isRejected ? 'Not Approved' : isChangesRequested ? 'Revisions Requested' : 'Faculty Review',
      hint: isRejected ? 'Proposal declined' : isChangesRequested ? 'Update & resubmit' : 'Guide evaluation',
    },
    {
      step: 3,
      label: normalized === 'submitted' ? 'Files Submitted' : 'Final Submission',
      hint: normalized === 'submitted' ? 'Ready for verification' : 'Report, demo & video',
    },
    { step: 4, label: 'Officially Verified', hint: 'Published to vault' },
  ];

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {stages.map((item, idx) => {
          const completed = !isRejected && (activeStep > item.step || (normalized === 'verified' && item.step === 4));
          const current = activeStep === item.step && normalized !== 'verified';

          let pillClass = 'border-slate-200 bg-white text-slate-500';
          let dotClass = 'bg-slate-200 text-slate-600';

          if (isRejected && item.step === 2) {
            pillClass = 'border-rose-200 bg-rose-50 text-rose-800';
            dotClass = 'bg-rose-500 text-white';
          } else if (completed) {
            pillClass = 'border-sage-200 bg-sage-50/90 text-sage-800';
            dotClass = 'bg-sage-600 text-white';
          } else if (current) {
            pillClass = isChangesRequested
              ? 'border-sand-300 bg-sand-50 text-sand-900 shadow-sm'
              : 'border-brand-300 bg-brand-50 text-brand-900 shadow-sm';
            dotClass = isChangesRequested ? 'bg-sand-600 text-white' : 'bg-brand-600 text-white';
          }

          return (
            <div
              key={item.step}
              className={`relative flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-all ${pillClass}`}
            >
              <span
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${dotClass}`}
              >
                {completed ? '✓' : isRejected && item.step === 2 ? '!' : `0${item.step}`}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold">{item.label}</p>
                <p className="truncate text-[11px] opacity-80">{item.hint}</p>
              </div>
              {idx < stages.length - 1 && (
                <span
                  aria-hidden="true"
                  className="hidden sm:block absolute -right-2.5 top-1/2 h-px w-2 bg-slate-300"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
