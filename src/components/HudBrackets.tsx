interface HudBracketsProps {
  tone?: 'cyan' | 'amber';
  size?: 'sm' | 'md';
}

export function HudBrackets({ tone = 'cyan', size = 'md' }: HudBracketsProps) {
  const colorClass = tone === 'amber' ? 'border-[#FF9500]' : 'border-[#00F0FF]';
  const dimClass = size === 'sm' ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5';

  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <span className={`absolute top-0 left-0 ${dimClass} border-t-2 border-l-2 ${colorClass}`} />
      <span className={`absolute top-0 right-0 ${dimClass} border-t-2 border-r-2 ${colorClass}`} />
      <span className={`absolute bottom-0 left-0 ${dimClass} border-b-2 border-l-2 ${colorClass}`} />
      <span className={`absolute bottom-0 right-0 ${dimClass} border-b-2 border-r-2 ${colorClass}`} />
    </div>
  );
}
