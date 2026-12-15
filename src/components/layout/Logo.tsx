import { Link } from 'react-router-dom';
import { Emblem, Wordmark } from '@/components/brand/SingularLogo';
import { cn } from '@/utils/cn';

/** The black hole alone (where the full name does not fit). */
export function LogoMark({ className }: { className?: string }) {
  return <Emblem className={cn('size-8', className)} />;
}

/**
 * Brand logo (SIN◉ULARII). `size` sets the height; `compact` shows only the
 * black hole; `responsiveCompact` shows only the black hole between lg and xl,
 * where the header also carries the whole menu.
 */
export function Logo({ className, forceDark, compact, responsiveCompact, size = 'md' }: {
  className?: string; forceDark?: boolean; compact?: boolean; responsiveCompact?: boolean; size?: 'md' | 'lg';
}) {
  const darkVars = forceDark ? '[--logo-hi:#ffffff] [--logo-mid:#e7ebf4] [--logo-lo:#97a1b5]' : '';
  const content = (
    <span className={cn('flex items-center', darkVars, className)}>
      {compact ? (
        <LogoMark />
      ) : (
        <>
          <Wordmark className={cn('w-auto', size === 'lg' ? 'h-9' : responsiveCompact ? 'h-[15px] sm:h-5' : 'h-5', responsiveCompact && 'max-[380px]:hidden lg:max-xl:hidden')} />
          {responsiveCompact && <LogoMark className="hidden max-[380px]:block lg:max-xl:block" />}
        </>
      )}
    </span>
  );
  if (forceDark) return content;
  return (
    <Link to="/" aria-label="SingularII — página inicial" className="rounded-lg">
      {content}
    </Link>
  );
}
