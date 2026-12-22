import { CalendarPlus, Plus } from 'lucide-react';

interface CalendarEmptyStateProps {
  title: string;
  text: string;
  actionLabel: string;
  onAction: () => void;
}

export function CalendarEmptyState({
  title,
  text,
  actionLabel,
  onAction,
}: CalendarEmptyStateProps) {
  return (
    <div className="calendar-empty-state">
      <span className="calendar-empty-state__icon" aria-hidden="true">
        <CalendarPlus size={26} strokeWidth={1.8} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      <button type="button" className="button button--primary" onClick={onAction}>
        <Plus size={16} aria-hidden="true" />
        {actionLabel}
      </button>
    </div>
  );
}
