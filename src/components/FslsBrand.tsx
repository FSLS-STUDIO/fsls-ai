export function FslsBrand({ mark = false, className = '' }: { mark?: boolean; className?: string }) {
  return (
    <span className={`fsls-brand ${mark ? 'fsls-brand-mark' : ''} ${className}`} aria-hidden="true">
      <img src="/assets/fsls-brand.png" alt="" draggable={false} />
    </span>
  );
}
