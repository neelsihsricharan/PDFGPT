import type { ReactNode } from 'react';

export function OrganicTerracottaShape({
  variant = 'hero',
  className = '',
}: {
  variant?: 'hero' | 'corner' | 'accent';
  className?: string;
}) {
  if (variant === 'corner') {
    return (
      <svg
        viewBox="0 0 320 240"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ${className}`}
      >
        <path
          d="M68 28C122 -6 214 8 268 48C318 86 324 162 284 202C242 244 148 236 86 196C28 158 14 62 68 28Z"
          fill="#D95732"
        />
        <path
          d="M114 58C156 36 226 44 258 84C288 122 276 178 232 198C186 218 118 202 90 162C64 124 72 80 114 58Z"
          fill="#B84929"
          opacity="0.38"
        />
      </svg>
    );
  }

  if (variant === 'accent') {
    return (
      <svg
        viewBox="0 0 220 180"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ${className}`}
      >
        <path
          d="M42 32C86 4 164 14 196 58C226 98 206 154 152 168C96 182 32 156 16 112C2 72 8 54 42 32Z"
          fill="#D95732"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 560 480"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      <path
        d="M92 78C164 14 316 -12 426 44C532 98 564 234 504 342C446 446 286 486 172 444C62 404 -18 296 12 192C30 132 52 114 92 78Z"
        fill="#D95732"
      />
      <path
        d="M148 128C214 82 334 74 412 126C486 176 492 276 430 342C368 408 242 414 162 364C86 316 82 174 148 128Z"
        fill="#B84929"
        opacity="0.34"
      />
    </svg>
  );
}

export function HandDrawnArrow({
  direction = 'right-down',
  color = '#171714',
  className = '',
}: {
  direction?: 'right-down' | 'left-down' | 'up-right';
  color?: string;
  className?: string;
}) {
  if (direction === 'left-down') {
    return (
      <svg
        viewBox="0 0 96 64"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ${className}`}
      >
        <path
          d="M86 10C58 10 34 22 22 50"
          stroke={color}
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M16 38L21 52L34 45"
          stroke={color}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (direction === 'up-right') {
    return (
      <svg
        viewBox="0 0 88 56"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none select-none ${className}`}
      >
        <path
          d="M8 46C34 44 58 32 74 10"
          stroke={color}
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M61 11L75 9L76 23"
          stroke={color}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 112 68"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      <path
        d="M8 14C42 12 72 24 94 52"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M81 51L96 54L97 38"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function HandDrawnUnderline({
  color = '#D95732',
  className = '',
}: {
  color?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 180 16"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      <path
        d="M3 11.5C44 4.5 118 3.5 177 10.5"
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HandDrawnSpark({
  color = '#D95732',
  className = '',
}: {
  color?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      <path
        d="M18 3L20.5 14.5L32 17L20.5 19.5L18 31L15.5 19.5L4 17L15.5 14.5L18 3Z"
        stroke={color}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function EditorialSectionHeader({
  index,
  kicker,
  title,
  italicWord,
  subtitle,
  action,
}: {
  index: string;
  kicker: string;
  title: string;
  italicWord?: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#DECDBF]">
      <div className="space-y-1.5 min-w-0">
        <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#817A72]">
          <span className="text-[#B84929] font-semibold">{index}</span> · {kicker}
        </p>
        <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#171714] leading-[1.08]">
          {title}{' '}
          {italicWord && (
            <span className="font-cormorant italic font-semibold text-[#D95732] relative inline-block">
              {italicWord}
            </span>
          )}
        </h2>
        {subtitle && (
          <p className="text-sm text-[#635D56] max-w-2xl leading-relaxed pt-0.5">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}
