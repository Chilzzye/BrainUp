import { motion } from 'motion/react'
import { ArrowRight, BookOpen, CalendarCheck, Users } from 'lucide-react'

import { Logo } from '../components/Shell'

/** Landing pública em / para quem chega sem conta: apresenta o produto e
 *  distribui nos três destinos (entrar, amostra, baixar). Quem tem JavaScript
 *  vê esta página; robôs e prévias de link recebem public/landing.html, que é
 *  o mesmo conteúdo em HTML puro (o Worker serve um para o outro). Mantenha os
 *  dois em sincronia ao mexer no texto. */
const FEATURES = [
  {
    icon: BookOpen,
    title: 'Cartões que remarcam sozinhos',
    text: 'A revisão espaçada (curva FSRS) mostra de novo exatamente o que você está prestes a esquecer — sem decorar calendário.',
  },
  {
    icon: CalendarCheck,
    title: 'Atividades com a sua matéria',
    text: 'Trilha, desafio diário, simulado do ENEM e redação corrigida por IA, tudo amarrado ao seu ano escolar.',
  },
  {
    icon: Users,
    title: 'Família e professor por perto',
    text: 'Boletim semanal por e-mail para os responsáveis e painel de turma para o professor acompanhar cada aluno.',
  },
]

export function Landing() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between px-5 sm:px-8">
        <Logo />
        <a
          href="/entrar"
          className="inline-flex h-10 items-center gap-1.5 rounded-control bg-ink px-4 text-[14px] font-medium text-white transition-colors hover:opacity-90"
        >
          Entrar
          <ArrowRight className="size-4" />
        </a>
      </header>

      {/* Hero na cor de marca — o mesmo azul da tela de abertura, para o
          primeiro contato já parecer o app. */}
      <section className="relative overflow-hidden bg-[#0f63d9] text-white [background-image:radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.22),rgba(15,99,217,0)_65%)] md:[background-image:radial-gradient(circle_at_50%_-10%,rgba(255,255,255,0.25),rgba(255,255,255,0)_55%),linear-gradient(180deg,#4d9ef8_0%,#1a6ade_58%,#125bcf_100%)]">
        <div className="mx-auto w-full max-w-[1120px] px-5 py-16 text-center sm:px-8 md:py-24">
          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto max-w-3xl text-balance text-[38px] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[56px]"
          >
            Aprender do seu jeito, evoluir de verdade
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto mt-5 max-w-2xl text-balance text-[16.5px] leading-relaxed text-white/85 sm:text-[18px]"
          >
            A BrainUp adapta o conteúdo escolar ao perfil e aos interesses de cada aluno: cartões de estudo, quizzes e jogos que se lembram do que você esquece.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="mt-9 flex flex-wrap items-center justify-center gap-3"
          >
            <a href="/entrar" className="inline-flex h-12 items-center gap-2 rounded-control bg-white px-6 text-[15px] font-semibold text-[#125bcf] transition-transform hover:-translate-y-0.5">
              Criar conta grátis
              <ArrowRight className="size-4" />
            </a>
            <a href="/demo" className="inline-flex h-12 items-center gap-2 rounded-control border border-white/40 bg-white/10 px-6 text-[15px] font-medium text-white backdrop-blur transition-colors hover:bg-white/20">
              Ver uma amostra sem conta
            </a>
          </motion.div>
          <p className="mt-5 text-[13px] text-white/70">Grátis para começar · também no celular e no Windows</p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1120px] px-5 py-14 sm:px-8 md:py-20">
        <h2 className="text-center text-[26px] font-bold tracking-[-0.02em] sm:text-[32px]">Estudo que se molda ao seu ritmo</h2>
        <div className="mt-9 grid gap-4 sm:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-card bg-surface p-6 shadow-card">
              <span className="grid size-10 place-items-center rounded-[12px] bg-accent-soft text-accent">
                <Icon className="size-5" />
              </span>
              <h3 className="mt-4 text-[17px] font-semibold tracking-tight">{title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-muted">{text}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 rounded-card border border-accent/30 bg-accent-soft px-6 py-8 text-center sm:px-10">
          <h2 className="text-[24px] font-bold tracking-[-0.02em]">Comece em dois cliques</h2>
          <p className="mx-auto mt-2 max-w-xl text-[15px] leading-relaxed text-muted">
            Entre com sua conta Freebuff — sem senha nova para lembrar — e a BrainUp monta sua trilha com o que você já sabe e o que ainda falta.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <a href="/entrar" className="inline-flex h-12 items-center gap-2 rounded-control bg-ink px-6 text-[15px] font-medium text-white transition-colors hover:opacity-90">
              Entrar com Freebuff
              <ArrowRight className="size-4" />
            </a>
            <a href="/baixar" className="inline-flex h-12 items-center rounded-control border border-line-strong bg-surface px-6 text-[15px] font-medium transition-colors hover:bg-surface-2">
              Baixar o app para Windows
            </a>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-4 px-5 py-8 sm:px-8">
          <Logo />
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] text-muted">
            <a href="/demo" className="hover:text-ink">
              Amostra
            </a>
            <a href="/baixar" className="hover:text-ink">
              Baixar
            </a>
            <a href="/termos" className="hover:text-ink">
              Termos de serviço
            </a>
            <a href="/privacidade" className="hover:text-ink">
              Privacidade
            </a>
          </nav>
        </div>
      </footer>
    </div>
  )
}
