import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

interface PanelProps {
  children: ReactNode;
  className?: string;
}

export function Panel({ children, className = "" }: PanelProps) {
  return (
    <section
      className={`rounded-panel border border-border-subtle bg-surface-1/90 p-3 shadow-panel ${className}`}
    >
      {children}
    </section>
  );
}

interface PanelHeaderProps {
  title: string;
  icon?: ReactNode;
  actions?: ReactNode;
  collapsible?: boolean;
  open?: boolean;
  onToggle?: () => void;
}

export function PanelHeader({
  title,
  icon,
  actions,
  collapsible = false,
  open = true,
  onToggle,
}: PanelHeaderProps) {
  return (
    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5">
        {collapsible ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="touch-target inline-flex items-center gap-1.5 text-left text-xs font-semibold uppercase tracking-wider text-text-primary hover:text-accent"
          >
            {open ? (
              <ChevronDown className="h-4 w-4 shrink-0 text-text-muted" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0 text-text-muted" />
            )}
            {icon}
            <span>{title}</span>
          </button>
        ) : (
          <>
            {icon}
            <h2 className="text-xs font-semibold uppercase tracking-wider text-text-primary">
              {title}
            </h2>
          </>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
  );
}

interface CollapsiblePanelProps {
  title: string;
  icon?: ReactNode;
  actions?: ReactNode;
  defaultOpen?: boolean;
  collapsible?: boolean;
  className?: string;
  children: ReactNode;
}

export function CollapsiblePanel({
  title,
  icon,
  actions,
  defaultOpen = true,
  collapsible = false,
  className = "",
  children,
}: CollapsiblePanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const isVisible = !collapsible || open;

  return (
    <Panel className={className}>
      <PanelHeader
        title={title}
        icon={icon}
        actions={actions}
        collapsible={collapsible}
        open={open}
        onToggle={() => setOpen((prev) => !prev)}
      />
      {isVisible && children}
    </Panel>
  );
}
