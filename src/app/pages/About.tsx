import { Eye, Sparkles, Tablet } from 'lucide-react'
import { Link } from 'react-router'

import { BRAND } from '../../shared/types'

const sections = [
  {
    icon: Tablet,
    title: 'O produto',
    paragraphs: [
      'A BrainUp oferece tablets educacionais personalizados, com a nossa plataforma já instalada. Cada dispositivo é configurado de acordo com o perfil do aluno, adaptando o conteúdo escolar aos seus interesses — o que torna o aprendizado mais dinâmico e eficaz.',
    ],
  },
  {
    icon: Sparkles,
    title: 'Nossos diferenciais',
    paragraphs: [
      'Não entregamos só tecnologia: criamos uma conexão real entre o conteúdo e o interesse do aluno. Enquanto muitos sistemas apenas digitalizam exercícios, a BrainUp adapta a lógica da matéria para o universo do estudante — seja esporte, games ou artes — e também oferece apoio para crianças atípicas, garantindo inclusão e melhor adaptação ao aprendizado.',
      'Além disso, combinamos tecnologia com suporte presencial, ajudando os educadores a usarem a ferramenta com propósito. No fim, é uma metodologia completa que evita que talentos sejam desperdiçados por falta de contexto ou de apoio adequado.',
    ],
  },
  {
    icon: Eye,
    title: 'O futuro da BrainUp',
    paragraphs: [
      'Nossa visão é transformar a escola em um ambiente onde o engajamento e a inclusão caminham juntos. A curto prazo, as instituições parceiras notarão uma redução imediata na resistência escolar, especialmente entre alunos neurodivergentes, que passam a se sentir representados pelo conteúdo.',
      'Com o tempo, a BrainUp consolida uma cultura de alta performance personalizada: os dados da nossa IA permitem que o professor antecipe dificuldades e ajuste o ensino em tempo real, elevando os índices acadêmicos e tornando a escola uma referência em inovação e equidade.',
    ],
  },
]

export function About() {
  return (
    <div className="mx-auto max-w-[820px]">
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Sobre a {BRAND}</h1>
      <p className="mt-2 text-[17px] font-medium text-accent">Aprender do seu jeito, evoluir de verdade.</p>

      <div className="mt-8 flex flex-col gap-4">
        {sections.map(({ icon: Icon, title, paragraphs }) => (
          <section key={title} className="rounded-card bg-surface p-6 shadow-card">
            <span className="grid size-10 place-items-center rounded-[13px] bg-accent-soft text-accent">
              <Icon className="size-5" />
            </span>
            <h2 className="mt-4 text-[18px] font-semibold tracking-tight">{title}</h2>
            {paragraphs.map((paragraph) => (
              <p key={paragraph} className="mt-2 text-[14.5px] leading-relaxed text-muted">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>

      <p className="mt-6 text-[13.5px] text-muted">
        Transparência com dados:{' '}
        <Link to="/privacidade" className="font-medium text-accent underline underline-offset-4">
          ler a política de privacidade
        </Link>
        .
      </p>
    </div>
  )
}
