interface BrandMarkProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md';
}

export function BrandMark({ variant = 'dark', size = 'md' }: BrandMarkProps) {
  const iconSize = size === 'sm' ? 22 : 26;
  const textClass =
    variant === 'light'
      ? 'text-white'
      : 'text-[#0B2B1C] dark:text-[#ECFDF5]';

  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none ${textClass}`}>
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="28"
          height="28"
          rx="7"
          className={variant === 'light' ? 'fill-[#166534]' : 'fill-[#0B2B1C] dark:fill-[#166534]'}
        />
        <path
          d="M8.5 19.5C8.5 14.5 12.2 10.5 18.5 8.5C18.5 14.5 15 18.5 8.5 19.5Z"
          stroke="#4ADE80"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M8.5 19.5L15 13"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <span className="font-display text-[17px] font-semibold tracking-tight">
        CarbonFlow
      </span>
    </span>
  );
}
