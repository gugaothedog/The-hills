import React from 'react';

interface ToothIconProps {
  className?: string;
}

export function ToothIcon({ className = 'w-6 h-6' }: ToothIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M10.2 4.5C6.8 4.5 4.2 7.3 4.2 11.2C4.2 15.1 5.9 18.2 7.2 22.1C8.2 25.1 8.9 27.5 10.7 27.5C12.2 27.5 13 25.5 13.8 23.1C14.5 21 15.3 20 16 20C16.7 20 17.5 21 18.2 23.1C19 25.5 19.8 27.5 21.3 27.5C23.1 27.5 23.8 25.1 24.8 22.1C26.1 18.2 27.8 15.1 27.8 11.2C27.8 7.3 25.2 4.5 21.8 4.5C19.4 4.5 17.8 5.6 16 5.6C14.2 5.6 12.6 4.5 10.2 4.5Z"
        fill="currentColor"
      />
      <path
        d="M8.8 9.2C9.3 8.1 10.4 7.5 11.7 7.5"
        stroke="white"
        strokeOpacity="0.65"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

export function BrandLogo({ size = 'md', showTagline = false }: BrandLogoProps) {
  const iconBoxClass =
    size === 'lg'
      ? 'w-11 h-11 rounded-2xl'
      : size === 'sm'
      ? 'w-8 h-8 rounded-xl'
      : 'w-9 h-9 rounded-xl';
  const iconClass =
    size === 'lg' ? 'w-6 h-6' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const textClass =
    size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <div
        className={`${iconBoxClass} bg-blue-700 text-white flex items-center justify-center shadow-xs shrink-0`}
      >
        <ToothIcon className={iconClass} />
      </div>
      <div className="text-left leading-tight">
        <span className={`${textClass} font-extrabold tracking-tight text-blue-900 block`}>
          Odonto<span className="text-blue-600">Connect</span>
        </span>
        {showTagline && (
          <span className="text-[11px] font-medium text-slate-500 block">
            Clínicas odontológicas e agendamentos
          </span>
        )}
      </div>
    </div>
  );
}
