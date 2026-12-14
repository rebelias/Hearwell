import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertTriangle } from 'lucide-react';

/*
 * Building blocks for long text such as the disclaimer, shared by the
 * first-visit window and the /disclaimer page so both read the same:
 * a section title with an icon chip, small coral bullets, and a callout with
 * a coral edge instead of a red alert box. Text never goes below 15 px.
 */

export function DocSection({
  icon: Icon,
  title,
  children,
  level = 2,
}: {
  icon: LucideIcon;
  title: ReactNode;
  children: ReactNode;
  /** 3 inside a dialog, whose own title is the h2 */
  level?: 2 | 3;
}) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section className="border-t border-border pt-5 first:border-t-0 first:pt-0">
      <Heading className="flex items-center gap-2.5 text-[18px] font-semibold leading-tight text-foreground">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-primary/[0.12] text-primary">
          <Icon className="h-4 w-4" strokeWidth={2} />
        </span>
        {title}
      </Heading>
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  );
}

/** A titled paragraph inside a section */
export function DocItem({
  title,
  children,
}: {
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <h3 className="mb-1.5 text-[16px] font-semibold leading-snug text-foreground">
        {title}
      </h3>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

export function DocPoints({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5">
      {items.map(item => (
        <li
          key={item}
          className="relative pl-4 before:absolute before:left-0 before:top-[0.62em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-primary/70"
        >
          {item}
        </li>
      ))}
    </ul>
  );
}

export function DocCallout({
  children,
  icon: Icon = AlertTriangle,
}: {
  children: ReactNode;
  icon?: LucideIcon | null;
}) {
  return (
    <p className="flex gap-3 rounded-r-lg border-l-[3px] border-primary bg-primary/[0.08] px-4 py-3 font-semibold text-foreground">
      {Icon && (
        <Icon
          className="mt-0.5 h-5 w-5 shrink-0 text-primary"
          strokeWidth={2}
        />
      )}
      <span>{children}</span>
    </p>
  );
}
