import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Bell, Check, ListChecks } from 'lucide-react';
import { useTasks } from './TasksProvider';
import { getTaskDueMs, priorityLabel, toTaskDateKey } from './tasks';
import './tasks.css';

const MAX_TODAY_TASKS = 4;

export function TodayTasks({ now }: { now: Date }) {
  const { tasks, markTaskDone } = useTasks();
  const [error, setError] = useState<string | null>(null);
  const nowMs = now.getTime();
  const todayKey = toTaskDateKey(now);
  const todayTasks = tasks.filter((task) => !task.done && task.dueDate === todayKey);
  const shownTasks = todayTasks.slice(0, MAX_TODAY_TASKS);
  const moreCount = todayTasks.length - shownTasks.length;

  function handleDone(id: string): void {
    setError(markTaskDone(id));
  }

  return (
    <section className="today-tasks" aria-labelledby="today-tasks-title">
      <div className="section-heading today-tasks__heading">
        <div>
          <p className="eyebrow">Tasks</p>
          <h2 id="today-tasks-title">Tasks for today</h2>
        </div>
        <div className="today-tasks__side">
          <p>
            {todayTasks.length === 0
              ? 'Nothing due today.'
              : `${todayTasks.length} open ${todayTasks.length === 1 ? 'task' : 'tasks'} due today.`}
          </p>
          <Link to="/tasks" className="today-tasks__link">
            Open tasks
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {error ? (
        <p className="today-tasks__error" role="alert">
          {error}
        </p>
      ) : null}

      {shownTasks.length === 0 ? (
        <div className="today-tasks__empty">
          <span className="today-tasks__empty-icon" aria-hidden="true">
            <ListChecks size={22} strokeWidth={1.9} />
          </span>
          <p>
            No tasks due today. <Link to="/tasks">Open tasks</Link> to add one or check what is
            next.
          </p>
        </div>
      ) : (
        <>
          <ul className="today-task-list">
            {shownTasks.map((task) => {
              const dueMs = getTaskDueMs(task.dueDate, task.dueTime);
              const isOverdue = dueMs !== null && dueMs < nowMs;
              return (
                <li key={task.id} className="today-task">
                  <button
                    type="button"
                    className="task-check task-check--small"
                    aria-label={`Mark ${task.title} done`}
                    onClick={() => handleDone(task.id)}
                  >
                    <Check size={15} strokeWidth={2.6} aria-hidden="true" />
                  </button>
                  <div className="today-task__body">
                    <Link to="/tasks" className="today-task__title">
                      {task.title}
                    </Link>
                    {task.notes ? <p className="today-task__notes">{task.notes}</p> : null}
                  </div>
                  <div className="today-task__meta">
                    <span className={`today-task__time${isOverdue ? ' is-overdue' : ''}`}>
                      {isOverdue ? 'Overdue · ' : ''}
                      {task.dueTime}
                    </span>
                    <span className="today-task__list">{task.list}</span>
                    <span className={`task-priority task-priority--${task.priority}`}>
                      {priorityLabel(task.priority)}
                    </span>
                    {task.remind ? (
                      <span className="today-task__chip">
                        <Bell size={12} aria-hidden="true" />
                        <span className="sr-only">Reminder on</span>
                      </span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          {moreCount > 0 ? (
            <Link to="/tasks" className="today-tasks__more">
              +{moreCount} more {moreCount === 1 ? 'task' : 'tasks'} due today
            </Link>
          ) : null}
        </>
      )}
    </section>
  );
}
