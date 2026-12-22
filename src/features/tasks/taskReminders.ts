import { isNativeApp } from '../../lib/notifications';
import type { Task } from './tasks';

/**
 * Shows a system notification when the user has allowed notifications. Errors
 * are ignored because the reminder inside the app still shows.
 */
export function notifyTaskReminder(task: Task): void {
  if (isNativeApp()) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const notification = new Notification('Task reminder', {
      body: `${task.title} · Due ${task.dueTime} · ${task.list}`,
      tag: `whether-task-${task.id}-${task.dueDate}-${task.dueTime}`,
      icon: '/icons/icon-192.png',
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Some browsers block page-created notifications. The in-app reminder still works.
  }
}
