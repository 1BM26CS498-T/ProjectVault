import PageBanner from '../components/PageBanner.jsx';

export default function ProposalDetailPage({ id, navigate }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageBanner
        eyebrow="Faculty Review"
        title="Proposal Review Detail"
        subtitle={`Proposal reference ID: ${id ?? 'Not selected'}`}
        image="/images/collaboration-studio.jpg"
        compact
        backButton={
          <button
            type="button"
            onClick={() => navigate('proposals')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
          >
            ← Back to Proposals
          </button>
        }
      />
      <section className="pv-card p-6 sm:p-8">
        <p className="text-sm leading-6 text-slate-600">
          Proposal loading and review actions are available directly from the assigned proposals workspace.
        </p>
        <button
          type="button"
          onClick={() => navigate('proposals')}
          className="pv-btn-primary mt-5"
        >
          Open Proposal Queue
        </button>
      </section>
    </div>
  );
}
