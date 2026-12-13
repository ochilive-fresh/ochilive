export default function OchiLogo({ size = 'sm', className = '', ...rest }) {
  if (size === 'lg') {
    return (
      <span {...rest} className={`inline-block whitespace-nowrap rounded-[14px] bg-[#c8c8c8] px-[18px] py-2.5 text-[24px] font-black leading-none tracking-[-0.3px] text-[#0b0c0f] ${className}`}>
        Ochi
      </span>
    );
  }
  return (
    <span {...rest} className={`topbar-text inline-block shrink-0 whitespace-nowrap rounded-lg bg-[var(--topbar-badge-bg)] px-2.5 py-1 text-[var(--topbar-badge-text)] ${className}`}>
      Ochi
    </span>
  );
}
