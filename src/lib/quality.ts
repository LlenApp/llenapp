const DAY = 86_400_000

/** When a maintenance task is due, in plain Spanish. */
export function dueInfo(lastDoneAt: string | null, everyDays: number, now = Date.now()) {
  if (!lastDoneAt) return { days: -1, label: 'Nunca registrada', overdue: true }
  const next = new Date(lastDoneAt).getTime() + everyDays * DAY
  const days = Math.ceil((next - now) / DAY)
  if (days < 0) return { days, label: `Vencida hace ${-days} día(s)`, overdue: true }
  if (days === 0) return { days, label: 'Toca hoy', overdue: true }
  return { days, label: `En ${days} día(s)`, overdue: false }
}
