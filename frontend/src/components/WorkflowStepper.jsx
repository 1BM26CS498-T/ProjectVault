export default function WorkflowStepper({ status = 'pending' }) {
  const normalized = String(status || 'pending').toLowerCase();

  let activeStep = 1;
  if (normalized === 'submitted') activeStep = 2;
  else if (normalized === 'changes_requested' || normalized === 'pending' || normalized === 'approved') activeStep = 2;
  else if (normalized === 'verified') activeStep = 3;

  const isRejected = normalized === 'rejected';
  const isChangesRequested = normalized === 'changes_requested';
  const isLegacyApproved = normalized === 'approved';
  const isLegacyPending = normalized === 'pending';

  const stages = [
    {
      step: 1,
      label: isLegacyPending ? 'Proposal Filed' : 'Project & Deliverables',
      hint: isLegacyPending ? 'Awaiting files or review' : 'Report, video, demo & GitHub uploaded',
    },
    {
      step: 2,
      label: isRejected
        ? 'Not Approved'
        : isChangesRequested
          ? 'Revisions Requested'
          : isLegacyApproved
            ? 'Upload Final Files'
            : 'Faculty Verification',
      hint: isRejected
        ? 'Submission declined'
        : isChangesRequested
          ? 'Update deliverables & resubmit'
          : isLegacyApproved
            ? 'Upload report & video in My Projects'
            : 'Under faculty review & similarity audit',
    },
    { step: 3, label: 'Verified & Published', hint: 'Live in ProjectVault catalogue' },
  ];

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {stages.map((item, idx) => {
          const completed = !isRejected && (activeStep > item.step || (normalized === 'verified' && item.step === 3));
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
