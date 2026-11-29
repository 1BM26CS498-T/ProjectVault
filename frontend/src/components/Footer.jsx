import BrandLogo from './BrandLogo.jsx';

export default function Footer({ navigate }) {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-slate-200/80 bg-[#fcfcfd] px-4 py-7 text-sm text-slate-500 md:px-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row">
        <BrandLogo
          onClick={() => navigate('landing')}
          size="sm"
          showTag={false}
          subtitle="Official College Project Repository"
        />

        <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-slate-600">
          <button type="button" onClick={() => navigate('landing')} className="hover:text-brand-700">
            Home
          </button>
          <button type="button" onClick={() => navigate('search-projects')} className="hover:text-brand-700">
            Explore Catalogue
          </button>
          <button type="button" onClick={() => navigate('explore-online-projects')} className="hover:text-brand-700">
            Online Repos
          </button>
          <button type="button" onClick={() => navigate('faq')} className="hover:text-brand-700">
            FAQ & Help
          </button>
        </div>

        <p className="text-xs text-slate-500">
          © {year} ProjectVault · Academic Portal
        </p>
      </div>
    </footer>
  );
}
