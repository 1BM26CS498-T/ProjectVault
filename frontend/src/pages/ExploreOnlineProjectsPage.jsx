import { useState } from 'react';
import { supabase } from '../lib/supabase.js';
import PageBanner from '../components/PageBanner.jsx';
import ProjectCardSkeleton from '../components/ProjectCardSkeleton.jsx';
import { ArrowRightIcon, GlobeIcon, SearchIcon } from '../components/Icons.jsx';

const quickTopics = [
  'AI study assistant',
  'Campus management portal',
  'Smart attendance system',
  'Healthcare appointment app',
  'IoT energy monitor',
];

export default function ExploreOnlineProjectsPage({ navigate }) {
  const [search, setSearch] = useState('');
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);

  async function runSearch(queryText) {
    const term = queryText.trim();
    if (!term) return;

    setLoading(true);
    setError('');
    setSearched(true);

    const result = await supabase.onlineProjects.search(term);

    if (result.error) {
      setError(result.error.message || 'Unable to load projects.');
      setProjects([]);
    } else {
      setProjects(result.data?.projects || []);
    }

    setLoading(false);
  }

  async function handleSearch(e) {
    e.preventDefault();
    await runSearch(search);
  }

  return (
    <div className="space-y-6">
      <PageBanner
        eyebrow="Global Open Source"
        title="Explore Online Projects"
        subtitle="Discover real open-source repositories from developers worldwide for architecture inspiration and technical benchmarking."
        image="/images/collaboration-studio.jpg"
        actions={
          navigate && (
            <button
              type="button"
              onClick={() => navigate('search-projects')}
              className="rounded-xl border border-white/25 bg-white/15 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/25"
            >
              Campus Catalogue →
            </button>
          )
        }
      />

      <section className="pv-card p-5 sm:p-6">
        <form onSubmit={handleSearch} className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="relative flex-1">
              <span className="sr-only">Search global repositories</span>
              <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search repositories... (e.g. AI chatbot, hospital management)"
                className="pv-input pl-10"
              />
            </label>

            <button
              type="submit"
              disabled={loading || !search.trim()}
              className="pv-btn-primary px-6"
            >
              {loading ? 'Searching...' : 'Search Projects'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Try topics:</span>
            {quickTopics.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => {
                  setSearch(topic);
                  void runSearch(topic);
                }}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-brand-200 hover:bg-brand-50 hover:text-brand-800"
              >
                {topic}
              </button>
            ))}
          </div>
        </form>
      </section>

      {loading && <ProjectCardSkeleton count={6} layout="list" />}

      {error && (
        <div role="alert" className="pv-alert-error">
          {error}
        </div>
      )}

      {!loading && searched && !error && projects.length === 0 && (
        <div className="pv-card p-10 text-center">
          <h2 className="text-lg font-extrabold text-slate-900">No repositories found</h2>
          <p className="mt-2 text-sm text-slate-500">
            Try a broader keyword or select one of the suggested topics above.
          </p>
        </div>
      )}

      {!loading && projects.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-900">
              Search Results
            </h2>
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-600">
              {projects.length} repositories
            </span>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project, index) => (
              <article
                key={project.id}
                className="pv-card pv-card-interactive animate-fade-up flex flex-col p-5"
                style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
              >
                <div className="mb-4 flex items-center gap-3">
                  {project.avatar ? (
                    <img
                      src={project.avatar}
                      alt=""
                      className="h-10 w-10 rounded-full border border-slate-200 object-cover"
                    />
                  ) : (
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-50 text-brand-700">
                      <GlobeIcon className="h-5 w-5" />
                    </span>
                  )}

                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-700">
                      {project.owner}
                    </p>
                    <p className="text-xs text-slate-500">
                      GitHub Repository
                    </p>
                  </div>
                </div>

                <h3 className="mb-2 line-clamp-2 text-lg font-extrabold text-slate-900">
                  {project.name}
                </h3>

                <p className="mb-4 line-clamp-3 flex-1 text-sm leading-6 text-slate-600">
                  {project.description || 'No description provided.'}
                </p>

                <div className="mb-4 flex flex-wrap gap-1.5">
                  {project.language && (
                    <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
                      {project.language}
                    </span>
                  )}

                  {(project.topics || []).slice(0, 3).map((topic) => (
                    <span
                      key={topic}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600"
                    >
                      {topic}
                    </span>
                  ))}
                </div>

                <div className="mb-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-slate-500">
                  <span>★ {project.stars?.toLocaleString() || 0} stars</span>
                  <span>
                    Updated{' '}
                    {project.updatedAt
                      ? new Date(project.updatedAt).toLocaleDateString()
                      : '—'}
                  </span>
                </div>

                <a
                  href={project.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pv-btn-secondary mt-auto w-full py-2 text-xs"
                >
                  View Repository
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </a>
              </article>
            ))}
          </div>
        </section>
      )}

      {!searched && !loading && (
        <div className="pv-card pv-dot-grid border-dashed p-10 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-700">
            <GlobeIcon className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">
            Discover Projects Worldwide
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
            Search for any topic above or click a suggested stack to explore real-world open-source repositories.
          </p>
        </div>
      )}
    </div>
  );
}
