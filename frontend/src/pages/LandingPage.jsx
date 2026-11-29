import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import {
  ArrowRightIcon,
  CheckBadgeIcon,
  ClipboardCheckIcon,
  DocumentPlusIcon,
  GlobeIcon,
  SearchIcon,
  ShieldIcon,
} from '../components/Icons.jsx';

const steps = [
  {
    number: '01',
    title: 'Discover Approved Work',
    description: 'Browse verified student projects across participating colleges, inspect tech stacks, and explore live demos.',
    page: 'search-projects',
    action: 'Explore Catalogue',
    image: '/images/research-desk.jpg',
    Icon: SearchIcon,
  },
  {
    number: '02',
    title: 'Propose & Mentor',
    description: 'Submit structured project proposals to a faculty guide, run similarity checks, and refine your scope.',
    page: 'propose',
    action: 'Submit Proposal',
    image: '/images/collaboration-studio.jpg',
    Icon: DocumentPlusIcon,
  },
  {
    number: '03',
    title: 'Verify & Showcase',
    description: 'Upload final reports and demo videos for official faculty verification and permanent campus archiving.',
    page: 'my-projects',
    action: 'Track Progress',
    image: '/images/study-lounge.jpg',
    Icon: CheckBadgeIcon,
  },
];

const roleHighlights = {
  student: {
    label: 'For Students',
    title: 'Turn coursework into a verified portfolio',
    description: 'Search past projects for inspiration, check proposal originality against campus and online sources, and submit final reports seamlessly.',
    points: [
      'Explore verified projects across colleges and global GitHub repos',
      'Built-in proposal similarity check before faculty review',
      'Track proposal feedback, revisions, and final verification status',
    ],
    cta: 'Start a Proposal',
    page: 'propose',
    image: '/images/collaboration-studio.jpg',
  },
  faculty: {
    label: 'For Faculty Guides',
    title: 'Streamlined mentorship and formal sign-off',
    description: 'Evaluate incoming student proposals, provide actionable feedback, inspect final deliverables, and maintain a complete verified archive.',
    points: [
      'Dedicated queue for assigned proposals and final project reviews',
      'Structured feedback loop with approve, revise, or decline actions',
      'Searchable record of every project you have officially verified',
    ],
    cta: 'Open Faculty Workspace',
    page: 'proposals',
    image: '/images/study-lounge.jpg',
  },
  admin: {
    label: 'For Institutions',
    title: 'Centralized governance for campus repositories',
    description: 'Manage participating colleges, approve faculty accounts, moderate project submissions, and publish official FAQ answers.',
    points: [
      'Live institutional metrics across colleges, accounts, and projects',
      'Faculty invitation & verification workflow with role safeguards',
      'Community FAQ moderation and catalogue oversight',
    ],
    cta: 'Explore Public Catalogue',
    page: 'search-projects',
    image: '/images/research-desk.jpg',
  },
};

const questions = [
  {
    question: 'What can I find in ProjectVault?',
    answer: 'A curated, searchable archive of approved and verified college projects, complete with abstracts, technologies, teams, and demo links.',
  },
  {
    question: 'How do I get faculty feedback on my project idea?',
    answer: 'Sign in with your college student account, submit a project proposal, and select a faculty guide from your institution to review your idea.',
  },
  {
    question: 'Can I track my project from proposal to final verification?',
    answer: 'Yes. Every project displays a clear milestone tracker across Proposal Review, Final Submission, and Official Verification.',
  },
];

export default function LandingPage({ navigate }) {
  const { user } = useAuth();
  const [openQuestion, setOpenQuestion] = useState(0);
  const [activeRoleTab, setActiveRoleTab] = useState('student');

  const currentRoleInfo = roleHighlights[activeRoleTab];

  return (
    <div className="space-y-14 py-2 md:py-4">
      {/* Hero Section */}
      <section className="group relative isolate overflow-hidden rounded-3xl border border-brand-200/70 bg-[#424d61] px-6 py-12 text-slate-50 shadow-xl shadow-slate-900/[0.08] sm:px-10 md:px-14 md:py-16">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20 bg-cover bg-center opacity-55 transition-transform duration-1000 ease-out group-hover:scale-[1.025]"
          style={{ backgroundImage: "url('/images/hero-campus.jpg')" }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-gradient-to-r from-[#384357]/92 via-[#48566d]/84 to-[#4e6a64]/76"
        />
        <div
          aria-hidden="true"
          className="animate-float-slow pointer-events-none absolute -right-24 -top-28 -z-10 h-80 w-80 rounded-full bg-brand-200/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 left-1/3 -z-10 h-72 w-72 rounded-full bg-sage-200/20 blur-3xl"
        />

        <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_.85fr]">
          <div className="animate-fade-up">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-brand-50 backdrop-blur-sm">
              <span className="h-2 w-2 rounded-full bg-sage-200" />
              Official Academic Repository
            </p>
            <h1 className="mt-5 max-w-2xl text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl">
              Where campus innovation becomes{' '}
              <span className="text-sage-100">verified work.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-100/90 sm:text-lg">
              Discover approved student projects, collaborate closely with faculty guides, and preserve your academic achievements in one unified portal.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate('search-projects')}
                className="inline-flex items-center gap-2 rounded-xl bg-sage-100 px-5 py-3 text-sm font-bold text-slate-900 shadow-md shadow-slate-950/10 hover:-translate-y-0.5 hover:bg-white"
              >
                Explore Projects
                <ArrowRightIcon className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate(user ? 'dashboard' : 'register')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-bold text-white backdrop-blur-sm hover:-translate-y-0.5 hover:bg-white/20"
              >
                {user ? 'Open My Dashboard' : 'Create Academic Account'}
              </button>
              <button
                type="button"
                onClick={() => navigate('explore-online-projects')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-transparent px-4 py-3 text-sm font-semibold text-slate-100 hover:bg-white/10"
              >
                <GlobeIcon className="h-4 w-4" />
                Global Repos
              </button>
            </div>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-slate-100/85 sm:text-sm">
              <span className="inline-flex items-center gap-1.5">
                <ShieldIcon className="h-4 w-4 text-sage-200" />
                Faculty-Verified Archive
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ClipboardCheckIcon className="h-4 w-4 text-sage-200" />
                Similarity Pre-Check
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckBadgeIcon className="h-4 w-4 text-sage-200" />
                Complete Milestone Tracking
              </span>
            </div>
          </div>

          {/* Interactive Journey Card */}
          <div className="animate-fade-up relative mx-auto w-full max-w-md" style={{ animationDelay: '90ms' }}>
            <div className="relative rounded-3xl border border-white/20 bg-[#fcfcfd]/12 p-5 shadow-2xl backdrop-blur-xl sm:p-6">
              <div className="flex items-center justify-between border-b border-white/15 pb-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-sage-100">
                    Project Lifecycle
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-white">
                    From Proposal to Verification
                  </p>
                </div>
                <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white">
                  3 Steps
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                {steps.map((step, index) => {
                  const IconComp = step.Icon;
                  return (
                    <button
                      key={step.number}
                      type="button"
                      onClick={() => navigate(user || step.page === 'search-projects' ? step.page : 'register')}
                      className="group/item flex w-full items-center gap-3.5 rounded-2xl border border-white/15 bg-slate-900/20 p-3.5 text-left transition-all hover:border-sage-200/60 hover:bg-white/15"
                    >
                      <span
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-transform group-hover/item:scale-105 ${
                          index === 0 ? 'bg-sage-100 text-slate-900' : 'bg-white/15 text-white'
                        }`}
                      >
                        <IconComp className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] font-bold uppercase tracking-wider text-sage-100/90">
                          Step {step.number}
                        </span>
                        <span className="mt-0.5 block text-sm font-bold text-white">
                          {step.title}
                        </span>
                      </span>
                      <ArrowRightIcon className="h-4 w-4 text-slate-200 transition-transform group-hover/item:translate-x-1" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Three-Step Visual Workflow */}
      <section>
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-brand-600">
            Unified Academic Workflow
          </p>
          <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Structured from spark to official archive
          </h2>
          <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base">
            Every student, faculty guide, and institution works inside a calm, consistent, and transparent process.
          </p>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {steps.map((step, index) => {
            const IconComp = step.Icon;
            return (
              <article
                key={step.number}
                className="pv-card pv-card-interactive group animate-fade-up flex flex-col overflow-hidden"
                style={{ animationDelay: `${index * 80}ms` }}
              >
                <div className="relative h-40 overflow-hidden bg-slate-100">
                  <img
                    src={step.image}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#384357]/70 via-[#384357]/20 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/90 text-brand-700 shadow-sm backdrop-blur-sm">
                      <IconComp className="h-4 w-4" />
                    </span>
                    <span className="rounded-full border border-white/30 bg-slate-900/35 px-2.5 py-0.5 text-xs font-bold text-white backdrop-blur-sm">
                      Step {step.number}
                    </span>
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-6">
                  <h3 className="text-lg font-extrabold text-slate-900">{step.title}</h3>
                  <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{step.description}</p>
                  <button
                    type="button"
                    onClick={() => navigate(user || step.page === 'search-projects' ? step.page : 'register')}
                    className="mt-5 inline-flex items-center gap-2 self-start text-sm font-bold text-brand-700 hover:text-brand-900"
                  >
                    {step.action}
                    <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Interactive Role Switcher */}
      <section className="pv-card overflow-hidden p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-6">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-sage-700">
              Tailored Workspaces
            </p>
            <h2 className="mt-1.5 text-2xl font-extrabold text-slate-900">
              Designed for every campus role
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="ProjectVault roles"
            className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5"
          >
            {Object.entries(roleHighlights).map(([key, item]) => {
              const active = activeRoleTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveRoleTab(key)}
                  className={`rounded-xl px-4 py-2 text-xs font-bold transition-all sm:text-sm ${
                    active
                      ? 'bg-white text-brand-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div key={activeRoleTab} className="page-enter mt-6 grid items-center gap-8 lg:grid-cols-[1.1fr_.9fr]">
          <div>
            <h3 className="text-2xl font-extrabold text-slate-900">{currentRoleInfo.title}</h3>
            <p className="mt-2.5 text-sm leading-6 text-slate-600 sm:text-base">
              {currentRoleInfo.description}
            </p>
            <ul className="mt-5 space-y-2.5">
              {currentRoleInfo.points.map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-sm text-slate-700">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sage-100 text-xs font-bold text-sage-700">
                    ✓
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  navigate(
                    user || currentRoleInfo.page === 'search-projects'
                      ? currentRoleInfo.page
                      : 'login',
                    user ? {} : { role: activeRoleTab === 'admin' ? undefined : activeRoleTab }
                  )
                }
                className="pv-btn-primary"
              >
                {currentRoleInfo.cta}
                <ArrowRightIcon className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('faq')}
                className="pv-btn-secondary"
              >
                View Guidelines & FAQ
              </button>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100">
            <img
              src={currentRoleInfo.image}
              alt=""
              className="h-64 w-full object-cover sm:h-72"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#343d4b]/65 via-transparent to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 rounded-xl border border-white/25 bg-[#fcfcfd]/90 p-3.5 backdrop-blur-md">
              <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
                {currentRoleInfo.label}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-slate-800">
                Consistent workspace experience across every device and screen.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Call-to-Action Strip */}
      <section className="pv-dot-grid relative overflow-hidden rounded-3xl border border-brand-200/70 bg-gradient-to-r from-brand-50 via-[#f8f7f5] to-sage-50 px-6 py-8 sm:px-10">
        <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-brand-700">
              Campus Project Showcase
            </p>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Ready to explore or submit your work?
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Browse verified student projects across colleges or sign in to open your personalized workspace.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => navigate('search-projects')} className="pv-btn-primary">
              Browse Catalogue
            </button>
            <button
              type="button"
              onClick={() => navigate(user ? 'dashboard' : 'login')}
              className="pv-btn-secondary"
            >
              {user ? 'Open Dashboard' : 'Sign In'}
            </button>
          </div>
        </div>
      </section>

      {/* Smooth FAQ Accordion */}
      <section className="mx-auto max-w-3xl">
        <div className="text-center">
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-brand-600">
            Quick Answers
          </p>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Frequently asked questions
          </h2>
          <button
            type="button"
            onClick={() => navigate('faq')}
            className="mt-2.5 inline-flex items-center gap-1.5 text-sm font-bold text-brand-700 hover:underline"
          >
            Browse all answers or ask a question
            <ArrowRightIcon className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="pv-card mt-6 divide-y divide-slate-200/80 px-5 sm:px-6">
          {questions.map(({ question, answer }, index) => {
            const isOpen = openQuestion === index;
            const answerId = `landing-answer-${index}`;

            return (
              <div key={question}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={answerId}
                  onClick={() => setOpenQuestion(isOpen ? -1 : index)}
                  className="flex w-full items-center justify-between gap-4 py-5 text-left text-sm font-bold text-slate-900 hover:text-brand-700 sm:text-base"
                >
                  <span>{question}</span>
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700 transition-transform duration-300 ${
                      isOpen ? 'rotate-45 bg-brand-100' : ''
                    }`}
                    aria-hidden="true"
                  >
                    +
                  </span>
                </button>
                <div id={answerId} data-open={isOpen} className="pv-accordion-content">
                  <div className="pv-accordion-inner">
                    <p className="max-w-2xl pb-5 pr-8 text-sm leading-6 text-slate-600">{answer}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
