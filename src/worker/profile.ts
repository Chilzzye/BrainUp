import { SCHOOL_YEARS, subjectsForYear } from '../shared/types'

/** The student's profile, shaped for the AI generation prompts (daily
 *  activities and the memory game's term/meaning pairs). */
export async function profileLines(db: D1Database, owner: string): Promise<string[]> {
  const [interests, difficulties, profile, extras] = await db.batch([
    db.prepare(`SELECT interest FROM interests WHERE owner_sub = ? ORDER BY created_at`).bind(owner),
    db.prepare(`SELECT subject FROM difficulties WHERE owner_sub = ? ORDER BY created_at`).bind(owner),
    db.prepare(`SELECT schoolLevel, schoolYear FROM profile WHERE owner_sub = ?`).bind(owner),
    db.prepare(`SELECT label FROM extra_interests WHERE owner_sub = ? ORDER BY created_at`).bind(owner),
  ])
  const levelLabels: Record<string, string> = {
    fundamental1: 'Ensino Fundamental 1 (1º ao 5º ano)',
    fundamental2: 'Ensino Fundamental 2 (6º ao 9º ano)',
    medio: 'Ensino Médio (1ª a 3ª série)',
  }
  const row = profile.results[0] as { schoolLevel: string | null; schoolYear: string | null } | undefined
  const yearInfo = SCHOOL_YEARS.find((y) => y.id === row?.schoolYear)
  return [
    yearInfo
      ? `Ano escolar: ${yearInfo.label} do ${yearInfo.stage}. Matérias permitidas: ${subjectsForYear(row?.schoolYear).join(', ')}.`
      : row?.schoolLevel
        ? `Etapa escolar: ${levelLabels[row.schoolLevel] ?? row.schoolLevel}. Matérias permitidas: ${subjectsForYear(row?.schoolLevel).join(', ')}.`
        : 'Ano escolar não informado: use nível de Ensino Fundamental 2 e qualquer matéria da lista completa.',
    difficulties.results.length ? `Dificuldade em: ${(difficulties.results as { subject: string }[]).map((r) => r.subject).join(', ')}.` : '',
    interests.results.length ? `Interesses: ${(interests.results as { interest: string }[]).map((r) => r.interest).join(', ')}.` : '',
    extras.results.length
      ? `Outros gostos do aluno (games, músicas, artes, filmes…): ${(extras.results as { label: string }[]).map((r) => r.label).join(', ')}. Use exemplos ligados a eles quando ajudar.`
      : '',
  ].filter(Boolean)
}
