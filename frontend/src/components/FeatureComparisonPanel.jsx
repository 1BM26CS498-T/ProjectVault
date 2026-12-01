import { useEffect, useState } from 'react';
import { CheckBadgeIcon, ShieldIcon } from './Icons.jsx';

function sourceTagLabel(source) {
  if (source === 'student') return 'Student Key Feature';
  if (source === 'github_readme') return 'GitHub README';
  if (source === 'github_code') return 'GitHub Source Code';
  return 'Extracted';
}

function sourceTagClass(source) {
  if (source === 'student') return 'border-brand-200 bg-brand-50 text-brand-800';
  if (source === 'github_code') return 'border-sage-200 bg-sage-50 text-sage-800';
  if (source === 'github_readme') return 'border-sand-200 bg-sand-50 text-sand-900';
  return 'border-slate-200 bg-slate-100 text-slate-700';
}

function BandBanner({ overallSimilarity, topMatchTitle, checkKind }) {
  const score = Number(overallSimilarity || 0);
  if (score > 80) {
    return (
      <div className="pv-alert-error flex flex-wrap items-start gap-3">
        <ShieldIcon className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold">
            Blocked Above 80% ({score}% peak similarity{topMatchTitle ? ` with "${topMatchTitle}"` : ''})
          </p>
          <p className="mt-0.5 text-xs leading-5">
            Automatic submission is blocked because GitHub code, report, or proposal similarity exceeds 80%. Revise or add original features and source code before submitting.
          </p>
        </div>
      </div>
    );
  }
  if (score >= 70) {
    return (
      <div className="pv-alert-warn flex flex-wrap items-start gap-3">
        <ShieldIcon className="mt-0.5 h-5 w-5 shrink-0 text-sand-800" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold">
            70%–80% Similarity Zone ({score}%{topMatchTitle ? ` with "${topMatchTitle}"` : ''}) · Teacher Approval Required
          </p>
          <p className="mt-0.5 text-xs leading-5">
            Similarity is between 70% and 80%. Inspect the GitHub source code and unique features below — once teachers approve and verify this project, it will be published.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="pv-alert-success flex flex-wrap items-start gap-3">
      <CheckBadgeIcon className="mt-0.5 h-5 w-5 shrink-0 text-sage-700" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-extrabold">
          Under 80% Limit ({score}%{topMatchTitle ? ` peak match with "${topMatchTitle}"` : ''})
        </p>
        <p className="mt-0.5 text-xs leading-5">
          Within acceptable originality guidelines ({checkKind === 'final' ? 'report, GitHub code & features checked' : 'proposal, GitHub code & features checked'}). Teachers can approve and publish directly after review.
        </p>
      </div>
    </div>
  );
}

export default function FeatureComparisonPanel({
  analysis,
  projectTitle = 'Current Project',
  onAnalyze,
  analyzing = false,
  compact = false,
}) {
  const matches = analysis?.matches || [];
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    setSelectedIndex(0);
  }, [analysis?.checkId, analysis?.overallSimilarity, matches.length]);

  const activeMatch = matches[selectedIndex] || matches[0] || null;
  const featureComparison = activeMatch?.featureComparison || null;
  const codeComparison = activeMatch?.codeComparison || null;
  const standaloneFeatures = analysis?.proposalFeatures || featureComparison?.proposalFeatures || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-slate-900">
            GitHub Code & Feature Similarity Analysis
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Compares student-listed Key Features and GitHub repository source code between projects.
            {analysis?.checkedAt ? ` Last checked ${new Date(analysis.checkedAt).toLocaleString()}.` : ''}
          </p>
        </div>

        {onAnalyze && (
          <button
            type="button"
            disabled={analyzing}
            onClick={onAnalyze}
            className="pv-btn-secondary px-3.5 py-2 text-xs"
          >
            {analyzing ? 'Analyzing GitHub & Features…' : analysis?.hasCheck === false ? 'Run Full Similarity & GitHub Check' : 'Re-run GitHub & Feature Check'}
          </button>
        )}
      </div>

      {analysis?.hasCheck !== false && (
        <BandBanner
          overallSimilarity={analysis?.overallSimilarity}
          topMatchTitle={activeMatch?.sourceTitle || analysis?.topMatch?.sourceTitle}
          checkKind={analysis?.checkKind}
        />
      )}

      {/* Project features summary (always shown even if no match found) */}
      <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
            Features Provided by {projectTitle} ({standaloneFeatures.length})
          </p>
          {analysis?.proposalRepoUrl && (
            <a
              href={analysis.proposalRepoUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-bold text-brand-700 hover:underline"
            >
              {analysis.proposalRepoAnalyzed
                ? `GitHub Analyzed (${analysis.proposalRepoFilesCount || 0} files) ↗`
                : 'View GitHub Repo ↗'}
            </a>
          )}
        </div>

        {standaloneFeatures.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No key features extracted yet. Run a similarity check or ensure Key Features and a public GitHub URL are listed.
          </p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {standaloneFeatures.map((feat, idx) => (
              <li
                key={`${feat.label}-${idx}`}
                className="flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs"
              >
                <span className="font-semibold text-slate-800">{feat.label}</span>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${sourceTagClass(feat.source)}`}>
                  {sourceTagLabel(feat.source)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Match comparison against previous/compared projects */}
      {matches.length > 0 && activeMatch && (
        <div className="space-y-4 rounded-2xl border border-brand-200/80 bg-white p-4 sm:p-5">
          {matches.length > 1 && (
            <div>
              <p className="pv-label">Compared Projects ({matches.length}) — Select to inspect feature differences</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {matches.slice(0, compact ? 4 : 8).map((item, idx) => (
                  <button
                    key={`${item.sourceId || item.sourceTitle}-${idx}`}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`rounded-xl border px-3 py-1.5 text-left text-xs font-bold transition-all ${
                      selectedIndex === idx
                        ? 'border-brand-500 bg-brand-600 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-brand-50'
                    }`}
                  >
                    <span className="max-w-[180px] truncate align-middle inline-block">{item.sourceTitle}</span>
                    <span className="ml-1.5 opacity-90">({item.similarityPercentage}%)</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Selected pair summary */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Compared Against Previous Project
              </p>
              <h4 className="mt-0.5 text-base font-extrabold text-slate-900">
                {activeMatch.sourceTitle}
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                {activeMatch.college || activeMatch.origin || activeMatch.sourceType}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-extrabold text-brand-900">
                Overall: {activeMatch.similarityPercentage}%
              </span>
              {codeComparison?.comparedWithSourceCode && (
                <span className="rounded-full border border-sage-200 bg-sage-50 px-2.5 py-1 text-xs font-extrabold text-sage-800">
                  GitHub Code: {codeComparison.codeSimilarityPercentage}%
                </span>
              )}
              {typeof activeMatch.reportSimilarityPercentage === 'number' && (
                <span className="rounded-full border border-sand-200 bg-sand-50 px-2.5 py-1 text-xs font-extrabold text-sand-900">
                  Report Text: {activeMatch.reportSimilarityPercentage}%
                </span>
              )}
            </div>
          </div>

          {/* GitHub Repository & Code Comparison */}
          <div className="grid gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-2">
            <div>
              <span className="font-bold uppercase tracking-wider text-slate-500">Current GitHub Repo</span>
              {codeComparison?.proposalRepoUrl || analysis?.proposalRepoUrl ? (
                <a
                  href={codeComparison?.proposalRepoUrl || analysis?.proposalRepoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block truncate font-bold text-brand-700 hover:underline"
                >
                  {codeComparison?.proposalRepoUrl || analysis?.proposalRepoUrl} ↗
                </a>
              ) : (
                <p className="mt-1 text-slate-500">No GitHub URL linked</p>
              )}
            </div>

            <div>
              <span className="font-bold uppercase tracking-wider text-slate-500">Compared Project GitHub Repo</span>
              {codeComparison?.previousRepoUrl || activeMatch.sourceUrl ? (
                <a
                  href={codeComparison?.previousRepoUrl || activeMatch.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block truncate font-bold text-brand-700 hover:underline"
                >
                  {codeComparison?.previousRepoUrl || activeMatch.sourceUrl} ↗
                </a>
              ) : (
                <p className="mt-1 text-slate-500">No public GitHub URL on record</p>
              )}
            </div>

            {codeComparison?.comparedWithSourceCode ? (
              <div className="sm:col-span-2 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2.5">
                <span className="font-bold text-slate-700">Source Code Signals:</span>
                {codeComparison.sharedDependencies?.length > 0 && (
                  <span className="text-slate-600">
                    Shared packages: <strong>{codeComparison.sharedDependencies.join(', ')}</strong>
                  </span>
                )}
                {codeComparison.sharedFilePatterns?.length > 0 && (
                  <span className="text-slate-600">
                    · Matching modules: <strong>{codeComparison.sharedFilePatterns.join(', ')}</strong>
                  </span>
                )}
              </div>
            ) : (
              <p className="sm:col-span-2 border-t border-slate-200/70 pt-2 text-slate-500">
                Source-code level diff appears whenever both projects provide reachable public GitHub repositories. Feature & text comparison below is active.
              </p>
            )}
          </div>

          {/* Side-by-side Feature Breakdown */}
          {featureComparison && (
            <div className="grid gap-4 md:grid-cols-2">
              {/* New features in proposal (NOT in previous project) */}
              <div className="rounded-xl border border-sage-200 bg-sage-50/50 p-4">
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-sage-900">
                  New in This Proposal — Not in Previous Project ({featureComparison.proposalOnlyFeatures?.length || 0})
                </h5>
                {featureComparison.proposalOnlyFeatures?.length > 0 ? (
                  <ul className="mt-2.5 space-y-1.5">
                    {featureComparison.proposalOnlyFeatures.map((feat, idx) => (
                      <li key={`new-${idx}`} className="flex items-start justify-between gap-2 text-xs text-slate-800">
                        <span>+ {feat.label}</span>
                        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${sourceTagClass(feat.source)}`}>
                          {feat.source === 'student' ? 'Key Feature' : 'Code'}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    All extracted features in this proposal overlap with the compared project.
                  </p>
                )}
              </div>

              {/* Shared features present in BOTH */}
              <div className="rounded-xl border border-sand-200 bg-sand-50/50 p-4">
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-sand-900">
                  Overlapping Features in Both Projects ({featureComparison.sharedFeatures?.length || 0})
                </h5>
                {featureComparison.sharedFeatures?.length > 0 ? (
                  <ul className="mt-2.5 space-y-1.5">
                    {featureComparison.sharedFeatures.map((pair, idx) => (
                      <li key={`shared-${idx}`} className="rounded-lg bg-white/80 px-2.5 py-1.5 text-xs">
                        <span className="font-bold text-slate-800">{pair.proposalFeature}</span>
                        {pair.previousFeature && pair.previousFeature !== pair.proposalFeature && (
                          <span className="block text-[11px] text-slate-500">
                            Matches existing: {pair.previousFeature}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">No directly overlapping named features detected.</p>
                )}
              </div>

              {/* Full features provided by Previous / Compared project */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Features Provided by Previous Project ({featureComparison.previousFeatures?.length || 0})
                </h5>
                {featureComparison.previousFeatures?.length > 0 ? (
                  <ul className="mt-2.5 space-y-1.5">
                    {featureComparison.previousFeatures.map((feat, idx) => (
                      <li key={`prev-${idx}`} className="flex items-start justify-between gap-2 text-xs text-slate-700">
                        <span>• {feat.label}</span>
                        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${sourceTagClass(feat.source)}`}>
                          {feat.source === 'student' ? 'Key Feature' : 'Code'}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">No structured feature list was recorded for the previous project.</p>
                )}
              </div>

              {/* Features only in Previous Project (missing in Proposal) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  In Previous Project Only — Not Added Here ({featureComparison.previousOnlyFeatures?.length || 0})
                </h5>
                {featureComparison.previousOnlyFeatures?.length > 0 ? (
                  <ul className="mt-2.5 space-y-1.5">
                    {featureComparison.previousOnlyFeatures.map((feat, idx) => (
                      <li key={`prev-only-${idx}`} className="text-xs text-slate-600">
                        − {feat.label}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">This proposal covers all extracted features of the compared project.</p>
                )}
              </div>
            </div>
          )}

          {activeMatch.matchedExcerpt && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <p className="font-bold text-slate-800">Matched Report / Text Excerpt:</p>
              <p className="mt-1 italic">&ldquo;{activeMatch.matchedExcerpt}&rdquo;</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
