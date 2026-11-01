import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { Assignment, Card, ClassStudentDetail, ClassStudentSummary, Deck, Me, MistakesNotebook, MissionsDay, RankingBoard, RewardsState, Session, SessionResult, SharedDeck, Stats, StudyMode, TeacherClass } from '../../shared/types'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message)
  }
}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {}
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      credentials: 'same-origin',
      ...rest,
      headers: { accept: 'application/json', ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...(rest.headers ?? {}) },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    })
  } catch {
    // Sem rede ou servidor fora do ar: o navegador devolveria "Failed to fetch"
    // — texto cru de máquina indo para a tela de quem está estudando. Vira um
    // ApiError como os outros, para todo o app tratar igual (e para o react-query
    // continuar re-tentando do mesmo jeito).
    throw new ApiError(0, 'Não conseguimos falar com o servidor agora. Verifique sua conexão e tente de novo.')
  }
  if (!response.ok) {
    // Nada de "Internal Server Error" na tela: o corpo costuma trazer uma frase
    // em português, e quando não traz, esta entra no lugar.
    let message = 'Não conseguimos completar esta ação agora. Tente de novo.'
    let code: string | undefined
    try {
      const body = (await response.json()) as { error?: string; message?: string }
      message = body.message ?? body.error ?? message
      code = body.error
    } catch {
      /* no body */
    }
    throw new ApiError(response.status, message, code)
  }
  return (await response.json()) as T
}

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me'), retry: false, staleTime: 60_000 })
export const useDecks = () => useQuery({ queryKey: ['decks'], queryFn: () => api<{ items: Deck[] }>('/decks') })
export const useDeck = (id: string | undefined) =>
  useQuery({
    queryKey: ['deck', id],
    queryFn: () => api<{ deck: Deck; cards: Card[]; sessions: Session[] }>(`/decks/${id}`),
    enabled: Boolean(id),
    // 404 não se repete: baralho que não existe mostra o aviso na hora, em vez
    // de três tentativas (≈3 s de loading) antes de desistir.
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 3,
  })
/** Baralho aberto por link público (/baralho/<token>): sem sessão, somente
 *  leitura. 404 não repete — link desligado aparece na hora. */
export const useSharedDeck = (token: string | undefined) =>
  useQuery({
    queryKey: ['sharedDeck', token],
    queryFn: () => api<SharedDeck>(`/decks/shared/${encodeURIComponent(token ?? '')}`),
    enabled: Boolean(token),
    retry: false,
    staleTime: 30_000,
  })

export const useStats = () => useQuery({ queryKey: ['stats'], queryFn: () => api<Stats>('/stats') })

/** Conquistas → loja de pontos: saldo, progresso das conquistas e catálogo. */
export const useRewards = () => useQuery({ queryKey: ['rewards'], queryFn: () => api<RewardsState>('/rewards'), staleTime: 15_000 })

/** As turmas deste professor (com o código que os alunos digitam). */
export const useTeacherClasses = () =>
  useQuery({ queryKey: ['teacherClasses'], queryFn: () => api<{ items: TeacherClass[] }>('/teacher/classes'), staleTime: 15_000 })

/** Alunos vinculados ao professor (código da turma ou escola+turma). */
export const useTeacherStudents = () =>
  useQuery({ queryKey: ['teacherStudents'], queryFn: () => api<{ items: ClassStudentSummary[] }>('/teacher/students'), staleTime: 15_000 })

/** Tarefas criadas por este professor, com contagem de conclusão por turma. */
export const useTeacherAssignments = () =>
  useQuery({ queryKey: ['teacherAssignments'], queryFn: () => api<{ items: Assignment[] }>('/teacher/assignments'), staleTime: 15_000 })

/** Detalhe de um aluno: progresso + perfil de estudo (nunca o perfil todo). */
export const useTeacherStudent = (sub: string | null) =>
  useQuery({
    queryKey: ['teacherStudent', sub],
    queryFn: () => api<{ student: ClassStudentDetail }>(`/teacher/students/${sub}`),
    enabled: Boolean(sub),
    staleTime: 15_000,
  })

/** Missões diárias e semanais — o progresso é calculado pelo servidor. */
export const useMissions = () => useQuery({ queryKey: ['missions'], queryFn: () => api<MissionsDay>('/study/missions'), staleTime: 30_000 })

/** Tarefas lançadas pelo professor nas turmas deste aluno. */
export const useAssignments = () =>
  useQuery({ queryKey: ['assignments'], queryFn: () => api<{ items: Assignment[] }>('/study/assignments'), staleTime: 15_000 })

/** Caderno de erros: questões erradas do desafio, para revisar e praticar. */
export const useMistakes = () =>
  useQuery({ queryKey: ['mistakes'], queryFn: () => api<MistakesNotebook>('/study/mistakes'), staleTime: 30_000 })

/** Ranking da turma ou global (últimos 7 dias). */
export const useRanking = (scope: 'class' | 'global') =>
  useQuery({ queryKey: ['ranking', scope], queryFn: () => api<RankingBoard>(`/study/ranking?scope=${scope}`), staleTime: 30_000 })

/** As turmas em que este aluno entrou pelo código (Configurações → Sua turma). */
export const useMyClasses = () =>
  useQuery({ queryKey: ['myClasses'], queryFn: () => api<{ items: { id: string; school: string; className: string; code: string }[] }>('/me/classes'), staleTime: 30_000 })

/** Logs a finished round of a Brincar game for Progresso — fire-and-forget:
 *  a calm game never surfaces a network error. */
export function logPlay(input: { game: string; source?: string; topic?: string; detail?: number }): void {
  void api('/play/log', { method: 'POST', json: input }).catch(() => {})
}

export function useInvalidate() {
  const client = useQueryClient()
  return (...keys: string[]) => Promise.all(keys.map((key) => client.invalidateQueries({ queryKey: [key] })))
}

export function useApiMutation<TInput, TResult>(run: (input: TInput) => Promise<TResult>, invalidates: string[], options?: { onSuccess?: (result: TResult, input: TInput) => void }) {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: run,
    onSuccess: async (result, input) => {
      await invalidate(...invalidates)
      options?.onSuccess?.(result, input)
    },
  })
}

export function recordSession(deckId: string, mode: StudyMode, results: SessionResult[], durationMs: number) {
  return api<{ session: { id: string; score: number; total: number; accuracy: number } }>(`/decks/${deckId}/sessions`, {
    method: 'POST',
    json: { mode, results, durationMs },
  })
}

export type ChatMsg = { from: 'bot' | 'user'; text: string }

/** One saved question from the assistant's history (compact, newest first). */
export type ChatHistoryItem = { id: string; prompt: string; reply: string; createdAt: number }

export const useChatHistory = () =>
  useQuery({ queryKey: ['aiHistory'], queryFn: () => api<{ items: ChatHistoryItem[] }>('/ai/history'), staleTime: 30_000 })

/** One term/meaning pair of the memory game. */
export type MemoryPair = { term: string; meaning: string }

/** Today's pairs for the memory game: AI-generated and cached per day on the
 *  server, so re-opening the game costs no extra calls. */
export const useMemorySet = (enabled: boolean) =>
  useQuery({
    queryKey: ['memorySet'],
    queryFn: () => api<{ day: string; pairs: MemoryPair[] }>('/ai/memory'),
    enabled,
    staleTime: 60_000,
    retry: 1,
  })

/** Today's pairs for a student-chosen topic: AI-generated on the server and
 *  cached per day, so re-asking the same subject costs no extra calls. */
export const useTopicSet = (topic: string) =>
  useQuery({
    queryKey: ['memoryTopic', topic],
    queryFn: () => api<{ day: string; topic: string; pairs: MemoryPair[] }>(`/ai/memory/topic?topic=${encodeURIComponent(topic)}`),
    enabled: topic.length > 0,
    staleTime: 60_000,
    retry: 1,
  })

/** One round-trip to the dashboard assistant (BrainUp study chat).
 *  `focus` dá o contexto do tutor de dúvidas — matéria/conteúdo da Trilha. */
export function sendChat(history: ChatMsg[], focus?: { subject?: string; topic?: string }) {
  return api<{ reply: string }>('/ai/chat', {
    method: 'POST',
    json: {
      messages: history.map((m) => ({ role: m.from === 'user' ? 'user' : 'assistant', content: m.text })),
      ...(focus?.subject ? { subject: focus.subject } : {}),
      ...(focus?.topic ? { topic: focus.topic } : {}),
    },
  })
}

export async function uploadCardImage(deckId: string, cardId: string, file: File) {
  const form = new FormData()
  form.set('file', file)
  await api(`/decks/${deckId}/cards/${cardId}/image`, { method: 'PUT', body: form })
}
