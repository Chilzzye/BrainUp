import { Check, ListTodo } from 'lucide-react'

import { Button, Skeleton, Spinner } from '../components/ui'
import { api, useApiMutation, useAssignments } from '../lib/api'
import { cx } from '../lib/cx'

/** Tarefas lançadas pelo professor: o aluno marca como concluída. */
export function Tarefas() {
  const { data, isLoading } = useAssignments()
  const items = data?.items ?? []

  const done = useApiMutation(
    (id: string) => api<{ ok: boolean }>(`/study/assignments/${id}/done`, { method: 'POST' }),
    ['assignments'],
  )

  if (isLoading) {
    // Título e texto já na tela — só as linhas das tarefas esperam o servidor.
    return (
      <div>
        <h1 className="text-[26px] font-bold tracking-[-0.02em]">Tarefas 📋</h1>
        <p className="mt-1 text-[14.5px] text-muted">O que o professor lançou para a sua turma — marque quando terminar.</p>
        <p className="mt-5 text-[13px] text-faint">Carregando as tarefas da sua turma…</p>
        <div className="mt-3 grid gap-3">
          <Skeleton className="h-[120px] rounded-card" />
          <Skeleton className="h-[120px] rounded-card" />
        </div>
      </div>
    )
  }

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Tarefas 📋</h1>
      <p className="mt-1 text-[14.5px] text-muted">O que o professor lançou para a sua turma — marque quando terminar.</p>

      {items.length === 0 && (
        <p className="mt-6 rounded-card bg-surface p-5 text-[13.5px] text-muted shadow-card">
          Nenhuma tarefa por aqui. Entre numa turma pelo código em Configurações → Sua turma para receber as tarefas do professor.
        </p>
      )}

      <ul className="mt-6 flex flex-col gap-3">
        {items.map((task) => {
          const pct = task.memberCount > 0 ? Math.round((task.doneCount / task.memberCount) * 100) : 0
          const overdue = task.status === 'atrasada'
          return (
            <li key={task.id} className={cx('rounded-card bg-surface p-4 shadow-card', task.done && 'opacity-75')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">{task.className}</span>
                    {task.dueDay && (
                      <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold', overdue ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-muted')}>
                        Prazo: {new Date(`${task.dueDay}T12:00:00`).toLocaleDateString('pt-BR')}
                      </span>
                    )}
                    {overdue && (
                      <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">Atrasada</span>
                    )}
                  </div>
                  <p className="mt-2 text-[14.5px] font-semibold">{task.title}</p>
                  {task.note && <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-muted">{task.note}</p>}
                  <p className="mt-2 text-[12px] text-faint tabular-nums">
                    <ListTodo className="mr-1 inline size-3.5 align-[-2px]" />
                    {task.doneCount} de {task.memberCount} concluíram
                  </p>
                  <span className="mt-1 block h-1.5 max-w-[220px] overflow-hidden rounded-full bg-surface-2">
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                  </span>
                </div>
                {task.done ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-control bg-success-soft px-3 py-2 text-[12.5px] font-semibold text-success">
                    <Check className="size-4" />
                    Feita
                  </span>
                ) : (
                  <Button variant="primary" disabled={done.isPending} onClick={() => done.mutate(task.id)}>
                    {done.isPending ? <Spinner className="size-4" /> : null}
                    Concluir
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
