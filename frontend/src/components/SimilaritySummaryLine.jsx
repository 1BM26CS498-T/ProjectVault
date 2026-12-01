function bandStyle(score) {
  const value = Number(score || 0);
  if (value > 80) {
    return {
      wrapper: 'border-rose-200 bg-rose-50/80 text-rose-900',
      badge: 'bg-rose-600 text-white',
      label: 'Blocked (>80%)',
    };
  }
  if (value >= 70) {
    return {
      wrapper: 'border-sand-300 bg-sand-50 text-sand-900',
      badge: 'bg-sand-600 text-white',
      label: 'Teacher Review (70–80%)',
    };
  }
  if (value >= 50) {
    return {
      wrapper: 'border-brand-200 bg-brand-50/70 text-brand-900',
      badge: 'bg-brand-600 text-white',
      label: 'Moderate Match',
    };
  }
  if (value >= 10) {
    return {
      wrapper: 'border-slate-200 bg-slate-50 text-slate-700',
      badge: 'bg-slate-700 text-white',
      label: 'Low Overlap',
    };
  }
  return {
    wrapper: 'border-sage-200 bg-sage-50/80 text-sage-900',
    badge: 'bg-sage-600 text-white',
    label: 'Original (<10%)',
  };
}

export default function SimilaritySummaryLine({
  summary,
  onInspect,
  onAnalyze,
  analyzing = false,
  className = '',
}) {
  if (!summary) {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-[11px] text-slate-600 ${className}`}
      >
        <span>
          <span className="font-bold text-slate-700">Similarity:</span> Not analyzed yet
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {onAnalyze && (
            <button
              type="button"
              disabled={analyzing}
              onClick={onAnalyze}
              className="font-bold text-brand-700 hover:underline disabled:opacity-60"
            >
              {analyzing ? 'Checking GitHub & features…' : 'Check Similarity'}
            </button>
          )}
          {onInspect && (
            <button
              type="button"
              onClick={onInspect}
              className="font-bold text-slate-700 hover:text-brand-700 hover:underline"
            >
              View Features
            </button>
          )}
        </div>
      </div>
    );
  }

  const pct = Number(summary.overallSimilarity || 0);
  const tone = bandStyle(pct);
  const scopeLabel = summary.topMatchScope === 'inside_college'
    ? 'Inside College'
    : summary.topMatchScope === 'outside_college'
      ? 'Outside College'
      : summary.topMatchScope === 'worldwide'
        ? 'Worldwide'
        : null;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px] leading-4 ${tone.wrapper} ${className}`}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${tone.badge}`}>
          {pct}% · {tone.label}
        </span>

        {summary.topMatchTitle ? (
          <span className="truncate font-medium">
            Similarity <strong className="font-bold">{pct}%</strong> to{' '}
            <strong className="font-bold">&ldquo;{summary.topMatchTitle}&rdquo;</strong>
            {scopeLabel ? ` (${scopeLabel})` : ''}
            {typeof summary.codeSimilarity === 'number' ? ` · GitHub Code ${summary.codeSimilarity}%` : ''}
            {typeof summary.reportSimilarity === 'number' ? ` · Report ${summary.reportSimilarity}%` : ''}
            {summary.newFeatureCount > 0 ? ` · +${summary.newFeatureCount} unique features` : ''}
          </span>
        ) : (
          <span className="font-medium">
            Similarity <strong className="font-bold">{pct}%</strong> · No close match ·{' '}
            {summary.proposalFeatureCount || 0} features detected
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {onInspect && (
          <button
            type="button"
            onClick={onInspect}
            className="font-bold underline-offset-2 hover:underline"
          >
            Compare Features
          </button>
        )}
        {onAnalyze && (
          <button
            type="button"
            disabled={analyzing}
            onClick={onAnalyze}
            className="font-semibold opacity-85 hover:opacity-100 hover:underline disabled:opacity-50"
          >
            {analyzing ? 'Checking…' : 'Re-check'}
          </button>
        )}
      </div>
    </div>
  );
}
