export default function OchiLogo({ size = 'sm', className = '', ...rest }) {
  if (size === 'lg') {
    return (
      <span {...rest} className={`ochi-logo-badge inline-block whitespace-nowrap rounded-[14px] bg-[#c8c8c8] px-4 py-2 text-[24px] font-black leading-none tracking-[-0.3px] text-[#0b0c0f] ${className}`}>
        Ochi
      </span>
    );
  }
  return (
    <span {...rest} className={`ochi-logo-badge topbar-text relative inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-[10px] bg-[var(--topbar-badge-bg)] px-3 text-[var(--topbar-badge-text)] before:absolute before:-inset-x-1 before:-inset-y-1.5 before:content-[''] ${className}`}>
      Ochi
    </span>
  );
}
