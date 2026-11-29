import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';
import PageBanner from '../components/PageBanner.jsx';
import { SearchIcon } from '../components/Icons.jsx';

const commonQuestions = [
  {
    id: 'common-projects',
    question: 'What can I find in ProjectVault?',
    answer: 'Browse approved college projects, their summaries, technologies, reports, and demos.',
  },
  {
    id: 'common-proposals',
    question: 'How do I get feedback on a project idea?',
    answer: 'Sign in, submit your idea with a faculty guide, and follow its review status from your dashboard.',
  },
  {
    id: 'common-files',
    question: 'Which files can I include with my project?',
    answer: 'You can attach a PDF or Word report, add a live demo link, and upload an MP4, MOV, WEBM, or M4V demo video.',
  },
];

export default function FaqPage({ navigate }) {
  const { user } = useAuth();
  const [questions, setQuestions] = useState([]);
  const [question, setQuestion] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
  const [openQuestion, setOpenQuestion] = useState('common-projects');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadQuestions = useCallback(async () => {
    if (!supabase) {
      setQuestions([]);
      setLoading(false);
      setError('The ProjectVault API is unavailable. Check that the backend is running and connected to PostgreSQL.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const { data, error: queryError } = await supabase
        .from('faq_questions')
        .select('id, question, answer, answered_at')
        .eq('status', 'published')
        .not('answer', 'is', null)
        .order('answered_at', { ascending: false });

      if (queryError) throw queryError;
      setQuestions(data || []);
    } catch (loadError) {
      setError(`Community answers could not be loaded: ${loadError.message}`);
      setQuestions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  async function submitQuestion(event) {
    event.preventDefault();
    setError('');
    setMessage('');

    const cleanQuestion = question.trim();
    if (cleanQuestion.length < 8 || cleanQuestion.length > 1500) {
      setError('Write a question between 8 and 1,500 characters.');
      return;
    }
    if (!user) {
      setError('Sign in before submitting a question.');
      return;
    }
    if (!supabase) {
      setError('The ProjectVault API is unavailable. Check that the backend is running and connected to PostgreSQL.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: insertError } = await supabase
        .from('faq_questions')
        .insert({
          user_id: user.id,
          question: cleanQuestion,
          status: 'pending',
        });

      if (insertError) throw insertError;
      setQuestion('');
      setMessage('Your question was sent to the admin team for review. It will appear here after it is answered.');
    } catch (submitError) {
      setError(`Your question could not be submitted: ${submitError.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  const allQuestions = useMemo(() => [
    ...commonQuestions,
    ...questions.map((item) => ({
      id: item.id,
      question: item.question,
      answer: item.answer,
    })),
  ], [questions]);

  const visibleQuestions = useMemo(() => {
    const term = filterQuery.trim().toLowerCase();
    if (!term) return allQuestions;
    return allQuestions.filter((item) =>
      `${item.question} ${item.answer}`.toLowerCase().includes(term)
    );
  }, [allQuestions, filterQuery]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageBanner
        eyebrow="Help & Academic Guidance"
        title="Frequently Asked Questions"
        subtitle="Find official answers about proposals, project reviews, and file submissions—or submit a new question to the ProjectVault team."
        image="/images/study-lounge.jpg"
        actions={
          <button
            type="button"
            onClick={loadQuestions}
            disabled={loading}
            className="rounded-xl border border-white/25 bg-white/15 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/25"
          >
            {loading ? 'Refreshing…' : 'Refresh Answers'}
          </button>
        }
      />

      <section className="pv-card p-5 sm:p-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">Answers & Guidance</h2>
            <p className="mt-1 text-sm text-slate-600">
              Community questions appear here once an administrator reviews and publishes an answer.
            </p>
          </div>
          <label className="relative w-full sm:w-72">
            <span className="sr-only">Filter FAQ questions</span>
            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={filterQuery}
              onChange={(event) => setFilterQuery(event.target.value)}
              placeholder="Search questions..."
              className="pv-input pl-10"
            />
          </label>
        </div>

        {error && <p role="alert" className="pv-alert-error mb-4">{error}</p>}

        <div className="divide-y divide-slate-200/80 rounded-2xl border border-slate-200/90 bg-slate-50/40 px-4 sm:px-5">
          {visibleQuestions.map(({ id, question: title, answer }) => {
            const isOpen = openQuestion === id;
            const answerId = `faq-answer-${id}`;

            return (
              <div key={id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={answerId}
                  onClick={() => setOpenQuestion(isOpen ? '' : id)}
                  className="flex w-full items-center justify-between gap-4 py-5 text-left text-sm font-bold text-slate-900 hover:text-brand-700 sm:text-base"
                >
                  <span>{title}</span>
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-lg text-brand-700 transition-transform duration-300 ${
                      isOpen ? 'rotate-45 bg-brand-100' : ''
                    }`}
                    aria-hidden="true"
                  >
                    +
                  </span>
                </button>
                <div id={answerId} data-open={isOpen} className="pv-accordion-content">
                  <div className="pv-accordion-inner">
                    <p className="max-w-3xl pb-5 pr-8 text-sm leading-7 text-slate-600">{answer}</p>
                  </div>
                </div>
              </div>
            );
          })}
          {loading && <p className="py-4 text-sm text-slate-500">Loading community answers…</p>}
          {!loading && visibleQuestions.length === 0 && (
            <p className="py-5 text-sm text-slate-500">No questions match your search.</p>
          )}
          {!loading && allQuestions.length === commonQuestions.length && !error && !filterQuery && (
            <p className="py-4 text-xs text-slate-500">No published community questions yet. Be the first to ask below.</p>
          )}
        </div>
      </section>

      <section className="pv-card pv-dot-grid grid gap-6 bg-gradient-to-br from-brand-50/70 via-[#fcfcfd] to-sage-50/70 p-6 sm:p-8 md:grid-cols-[.8fr_1.2fr]">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-brand-700">Ask ProjectVault</p>
          <h2 className="mt-2 text-2xl font-extrabold text-slate-900">Can’t find your answer?</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Send your question directly to the ProjectVault admin team. It remains private until reviewed and answered.
          </p>
        </div>
        <div>
          {message && <p role="status" className="pv-alert-success mb-3">{message}</p>}
          {user ? (
            <form onSubmit={submitQuestion}>
              <label htmlFor="community-question" className="pv-label">Your question</label>
              <textarea
                id="community-question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                maxLength={1500}
                minLength={8}
                rows={4}
                required
                placeholder="What would you like to know?"
                className="pv-input resize-y bg-white"
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500">{question.length}/1500 characters</span>
                <button type="submit" disabled={submitting} className="pv-btn-primary">
                  {submitting ? 'Sending…' : 'Send Question'}
                </button>
              </div>
            </form>
          ) : (
            <div className="pv-card bg-white/90 p-5">
              <p className="text-sm font-semibold text-slate-800">Sign in to ask a question.</p>
              <p className="mt-1 text-xs text-slate-500">Questions are tied to your campus profile for moderation.</p>
              <button type="button" onClick={() => navigate('login')} className="pv-btn-primary mt-4 text-xs">
                Sign In to Continue
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
