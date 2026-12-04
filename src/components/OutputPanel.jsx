export default function OutputPanel({ tasks, notifications, onToggleTask, onClearTasks, onClearNotifications }) {
  const open = tasks.filter((t) => !t.done).length;
  return (
    <div className="output-panel">
      <div className="row-between">
        <div className="section-label">
          Tasks created by workflows <span className="count">{open} open</span>
        </div>
        {tasks.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClearTasks}>
            Clear
          </button>
        )}
      </div>
      {tasks.length === 0 && <div className="empty">No tasks yet. Run a workflow with a "Create task" step.</div>}
      <ul className="tasks">
        {tasks.map((t) => (
          <li key={t.id} className={`task ${t.done ? 'is-done' : ''}`}>
            <label className="task-main">
              <input type="checkbox" checked={t.done} onChange={() => onToggleTask(t.id)} />
              <span className="task-title">{t.title}</span>
            </label>
            {t.notes && <div className="task-notes">{t.notes}</div>}
            <div className="task-meta">
              <span className={`prio prio-${t.priority}`}>{t.priority}</span>
              <span>Due {t.due}</span>
              <span className="muted">from {t.workflowName}</span>
            </div>
          </li>
        ))}
      </ul>

      <div className="row-between">
        <div className="section-label">Notifications</div>
        {notifications.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClearNotifications}>
            Clear
          </button>
        )}
      </div>
      {notifications.length === 0 && <div className="empty">No notifications yet.</div>}
      <ul className="notifications">
        {notifications.map((n) => (
          <li key={n.id} className={`notification nl-${n.level}`}>
            <div>{n.message}</div>
            <div className="muted small">
              {n.workflowName} · {new Date(n.at).toLocaleTimeString()}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
