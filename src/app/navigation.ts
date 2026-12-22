import { CalendarDays, Clock, CloudSun, ListChecks, Sun, type LucideIcon } from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

export const navItems: NavItem[] = [
  { path: '/today', label: 'Today', description: 'Your day at a glance', icon: Sun },
  { path: '/calendar', label: 'Calendar', description: 'Plans and reminders', icon: CalendarDays },
  { path: '/tasks', label: 'Tasks', description: 'Saved tasks and reminders', icon: ListChecks },
  { path: '/clock', label: 'Clock', description: 'Alarms, timers, and world clocks', icon: Clock },
  { path: '/weather', label: 'Weather', description: 'Forecasts and places', icon: CloudSun },
];
