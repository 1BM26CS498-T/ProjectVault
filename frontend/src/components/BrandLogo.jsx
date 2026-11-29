import { useRef, useState } from 'react';

export function VaultMark({ size = 'md', active = false, hovered = false, pointer = { x: 50, y: 50 } }) {
  const dims = size === 'sm' ? 'h-9 w-9' : 'h-11 w-11';
  const tiltX = hovered ? ((pointer.y - 50) / 50) * -12 : 0;
  const tiltY = hovered ? ((pointer.x - 50) / 50) * 12 : 0;

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-2xl ${dims}`}
      style={{
        transform: `perspective(260px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) scale(${hovered ? 1.08 : 1})`,
        transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {/* Click shockwave ripple */}
      {active && (
        <span
          aria-hidden="true"
          className="pv-logo-ripple pointer-events-none absolute inset-0 rounded-2xl border-2 border-sage-400/75"
        />
      )}

      {/* Soft ambient aura */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-1 rounded-2xl bg-gradient-to-br from-brand-300/45 via-sage-200/40 to-sand-200/35 blur-md transition-opacity duration-300 ${
          hovered ? 'opacity-100' : 'opacity-45'
        }`}
      />

      {/* Signature octagonal-corner vault badge */}
      <span className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[15px] border border-white/40 bg-gradient-to-br from-[#475776] via-[#516878] to-[#4c6f65] shadow-md shadow-brand-900/15">
        {/* Cursor-tracking spotlight */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: hovered ? 1 : 0,
            background: `radial-gradient(circle at ${pointer.x}% ${pointer.y}%, rgba(255,255,255,0.32), transparent 65%)`,
          }}
        />

        <svg
          viewBox="0 0 44 44"
          fill="none"
          className="relative h-8 w-8 text-white"
          aria-hidden="true"
        >
          {/* Outer counter-rotating precision dial */}
          <circle
            cx="22"
            cy="22"
            r="17.5"
            stroke="currentColor"
            strokeOpacity="0.28"
            strokeWidth="1.2"
            strokeDasharray="6 4 2 4"
            className="origin-center transition-transform duration-700 ease-out"
            style={{ transform: hovered ? 'rotate(90deg)' : 'rotate(0deg)' }}
          />

          {/* Inner rotating vault ring */}
          <circle
            cx="22"
            cy="22"
            r="13.5"
            stroke="#d4e4dd"
            strokeOpacity="0.45"
            strokeWidth="1.1"
            strokeDasharray="10 6"
            className="origin-center transition-transform duration-700 ease-out"
            style={{ transform: hovered ? 'rotate(-75deg)' : 'rotate(0deg)' }}
          />

          {/* Left interlocking vault wing (stylized P-facet) */}
          <path
            d="M11.5 14.5L19.5 10.2v8.2l-8 4.1v-8z"
            fill="currentColor"
            fillOpacity={hovered ? '0.32' : '0.22'}
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
            className="transition-transform duration-300 ease-out"
            style={{ transform: hovered ? 'translate(-1.2px, -0.8px)' : 'translate(0, 0)' }}
          />

          {/* Right interlocking vault wing (stylized V-facet) */}
          <path
            d="M32.5 14.5L24.5 10.2v8.2l8 4.1v-8z"
            fill="#e3ece8"
            fillOpacity={hovered ? '0.36' : '0.24'}
            stroke="#e3ece8"
            strokeWidth="1.4"
            strokeLinejoin="round"
            className="transition-transform duration-300 ease-out"
            style={{ transform: hovered ? 'translate(1.2px, -0.8px)' : 'translate(0, 0)' }}
          />

          {/* Bottom vault cradle */}
          <path
            d="M13 24.5l9 6.5 9-6.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-transform duration-300 ease-out"
            style={{ transform: hovered ? 'translateY(1.1px)' : 'translateY(0)' }}
          />

          {/* Luminous central keystone diamond */}
          <path
            d="M22 15.5l4.6 6.2-4.6 6.2-4.6-6.2L22 15.5z"
            fill={active ? '#ffffff' : '#e8f1ed'}
            stroke="#ffffff"
            strokeWidth="1.2"
            strokeLinejoin="round"
            className="origin-center transition-transform duration-300 ease-out"
            style={{
              transform: active
                ? 'scale(1.18) rotate(180deg)'
                : hovered
                  ? 'scale(1.12) rotate(45deg)'
                  : 'scale(1) rotate(0deg)',
            }}
          />

          {/* Precision center pinpoint */}
          <circle
            cx="22"
            cy="21.7"
            r="1.5"
            fill="#475776"
          />
        </svg>
      </span>
    </span>
  );
}

export default function BrandLogo({ onClick, size = 'md', showTag = true, subtitle }) {
  const [hovered, setHovered] = useState(false);
  const [active, setActive] = useState(false);
  const [pointer, setPointer] = useState({ x: 50, y: 50 });
  const timerRef = useRef(null);

  const handleMouseMove = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
    setPointer({ x, y });
  };

  const handleClick = () => {
    setActive(true);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setActive(false), 550);
    onClick?.();
  };

  const isSmall = size === 'sm';

  return (
    <button
      type="button"
      onClick={handleClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        setPointer({ x: 50, y: 50 });
      }}
      onMouseMove={handleMouseMove}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      className="group flex items-center gap-3 rounded-2xl p-1 text-left focus-visible:outline-offset-4"
      aria-label="ProjectVault Home"
    >
      <VaultMark size={size} active={active} hovered={hovered} pointer={pointer} />

      <div>
        <div className="flex items-center gap-2">
          <span className="relative">
            <span
              className={`font-extrabold tracking-tight text-slate-900 leading-none transition-colors duration-200 group-hover:text-brand-700 ${
                isSmall ? 'text-base' : 'text-lg'
              }`}
            >
              Project<span className="text-brand-600 transition-colors duration-300 group-hover:text-sage-600">Vault</span>
            </span>
            <span
              aria-hidden="true"
              className={`absolute -bottom-0.5 left-0 h-[2px] rounded-full bg-gradient-to-r from-brand-500 via-sage-500 to-sand-400 transition-all duration-300 ${
                hovered ? 'w-full opacity-100' : 'w-0 opacity-0'
              }`}
            />
          </span>

          {showTag && (
            <span className="hidden rounded-full border border-brand-200/80 bg-brand-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-700 transition-colors duration-200 group-hover:border-sage-200 group-hover:bg-sage-50 group-hover:text-sage-700 sm:inline-flex sm:items-center sm:gap-1">
              <span
                className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
                  hovered ? 'animate-pulse bg-sage-500' : 'bg-brand-500'
                }`}
              />
              Official Portal
            </span>
          )}
        </div>

        <div className={`mt-0.5 hidden font-medium text-slate-500 transition-colors duration-200 group-hover:text-slate-600 sm:block ${isSmall ? 'text-[11px]' : 'text-xs'}`}>
          {hovered && !isSmall
            ? 'Academic Repository · Return to Home'
            : subtitle || 'Academic Project Discovery & Verification'}
        </div>
      </div>
    </button>
  );
}
