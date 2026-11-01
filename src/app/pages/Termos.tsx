import { AlertTriangle, BadgeDollarSign, Bot, Briefcase, Cookie, FileText, Gavel, PencilLine, Scale, ShieldCheck, UserX, type LucideIcon } from 'lucide-react'

import { BRAND } from '../../shared/types'
import { Logo } from '../components/Shell'

/** Termos de serviço: as regras de usar o BrainUp, o que o serviço promete
 *  (e o que ele não promete), gratuidade, IA e dados do responsável. Cada
 *  bloco descreve comportamento que existe hoje — sem promessa de nota,
 *  resultado ou recurso futuro. Estrutura espelhada da Política de
 *  privacidade (mesmos cartões, mesmo cabeçalho standalone). */
type Block = { icon: LucideIcon; title: string; paragraphs?: string[]; bullets?: string[] }

const UPDATED = '31 de outubro de 2026'

const blocks: Block[] = [
  {
    icon: FileText,
    title: 'O que são estes termos',
    paragraphs: [
      'Estes termos regulam o uso do BrainUp. Ao criar uma conta ou usar o serviço, você aceita este documento e a Política de privacidade (que trata dos seus dados — leia as duas).',
      `Última atualização: ${UPDATED}.`,
    ],
  },
  {
    icon: Briefcase,
    title: 'O que é o BrainUp',
    paragraphs: [
      'O BrainUp é uma plataforma de estudos: baralhos com revisão espaçada, atividades e simulados gerados a partir do conteúdo escolar, correção de redação por inteligência artificial, acompanhamento de professor e boletim para a família. Ele apoia o estudo — não substitui aula, professor, livro didático ou a avaliação oficial de qualquer instituição.',
    ],
  },
  {
    icon: BadgeDollarSign,
    title: 'Gratuidade: não cobramos nada hoje',
    bullets: [
      'O uso do BrainUp é gratuito: não existe plano pago, assinatura nem cobrança dentro do app.',
      'Os pontos e as conquistas são elementos de motivação dentro do app — não valem dinheiro, não são prêmio e não podem ser trocados por nada fora dele.',
      'Se algum dia existir uma versão paga, ela será opcional: a versão atual continua gratuita, o aviso aparece antes de qualquer pagamento e os termos de reembolso serão publicados nesta página na mesma ocasião.',
    ],
  },
  {
    icon: ShieldCheck,
    title: 'Sua conta',
    bullets: [
      'O acesso é feito pela sua conta Freebuff — o BrainUp não guarda sua senha.',
      'Você é responsável por não compartilhar seu acesso e pelo que é feito na sua conta.',
      'Contas de menores dependem da autorização do responsável, coletada no cadastro (como descrito na privacidade).',
    ],
  },
  {
    icon: Scale,
    title: 'Uso aceitável',
    bullets: [
      'Use o app para estudar — sem tentar burlar segurança, sem acessar dados de outras pessoas e sem abusar dos recursos de inteligência artificial (gerar conteúdo ilícito, atacar outros usuários ou consumir o serviço em escala automatizada).',
      'Em atividades de turma, respeite o combinado com o professor: trapacear em simulados e tarefas compromete o progresso de toda a turma.',
      'É proibido usar o serviço para assediar, discriminar ou publicar conteúdo que viole direitos de terceiros.',
    ],
  },
  {
    icon: Bot,
    title: 'Inteligência artificial: apoio, não verdade',
    bullets: [
      'Correções de redação, respostas do tutor e questões das atividades são geradas por IA e podem conter erros — confira sempre com o material da escola e com o professor.',
      'Feedback de IA não é nota oficial: a nota que vale é a da escola.',
      'O texto que você envia para a IA (enunciados, redações, mensagens) é usado só para gerar a resposta, como detalhado na Política de privacidade.',
    ],
  },
  {
    icon: AlertTriangle,
    title: 'O que o BrainUp não promete',
    paragraphs: [
      'Não prometemos notas específicas, aprovação em vestibular, eliminação de dificuldades escolares ou qualquer resultado concreto. O aprendizado depende do uso que cada pessoa faz da ferramenta, do ensino e do contexto de cada aluno — o BrainUp é um apoio a esse processo.',
    ],
  },
  {
    icon: PencilLine,
    title: 'Conteúdo e propriedade',
    bullets: [
      'O que você cria (baralhos, cartões, textos, imagens que sobe) continua seu — e você pode exportar tudo em Configurações → Dados → Baixar backup, ou apagar a conta inteira.',
      'Baralhos compartilhados por link podem ser lidos por quem receber o link; o conteúdo continua sendo de quem criou.',
      'A marca, a plataforma e o material didático gerado pelo BrainUp são do responsável pelo serviço; as capas de livros exibidas vêm da Open Library (base pública de dados de livros).',
    ],
  },
  {
    icon: Cookie,
    title: 'Cookies e dados',
    paragraphs: [
      'O único cookie é o da sua sessão de entrada — sem publicidade e sem rastreamento de terceiros. Sobre o que guardamos e como usar seus direitos (acessar, corrigir, apagar), vale a Política de privacidade, que também descreve a conformidade com a LGPD.',
    ],
  },
  {
    icon: UserX,
    title: 'Suspensão e encerramento',
    paragraphs: [
      'Você pode apagar sua conta quando quiser (Configurações → Dados), o que remove os seus dados do serviço.',
      'Podemos suspender ou encerrar contas que violem estes termos, avisando quando possível e permitindo a exportação dos dados antes do encerramento, salvo em caso de fraude ou de risco a outros usuários.',
    ],
  },
  {
    icon: Gavel,
    title: 'Alterações e lei aplicável',
    paragraphs: [
      'Mudanças nestes termos entram nesta mesma página com a data de atualização no topo; o uso continuado depois da mudança vale como aceite da versão nova.',
      'Estes termos se regem pelas leis brasileiras. Controvérsias são tratadas primeiro pelos canais de contato abaixo, sempre que possível.',
    ],
  },
  {
    icon: AlertTriangle,
    title: 'Fale com o responsável pelo serviço',
    paragraphs: [
      'Dúvidas sobre estes termos, sobre dados cadastrais da empresa que opera o serviço (razão social, CNPJ e endereço — informados mediante pedido) ou qualquer outro assunto: fernando.rojas.alves@gmail.com.',
    ],
  },
]

export function Termos({ standalone = false }: { standalone?: boolean }) {
  const content = (
    <div className="mx-auto max-w-[820px] pb-16 pt-2">
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Termos de serviço</h1>
      <p className="mt-2 text-[17px] font-medium text-accent">As regras de usar o {BRAND}, sem letra miúda.</p>

      <div className="mt-8 flex flex-col gap-4">
        {blocks.map(({ icon: Icon, title, paragraphs, bullets }) => (
          <section key={title} className="rounded-card bg-surface p-6 shadow-card">
            <span className="grid size-10 place-items-center rounded-[13px] bg-accent-soft text-accent">
              <Icon className="size-5" />
            </span>
            <h2 className="mt-4 text-[18px] font-semibold tracking-tight">{title}</h2>
            {bullets && (
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14.5px] leading-relaxed text-muted">
                {bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            )}
            {paragraphs?.map((paragraph) => (
              <p key={paragraph} className="mt-2 text-[14.5px] leading-relaxed text-muted">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>

      <p className="mt-6 text-[13px] text-faint">
        Também vale a{' '}
        <a href="/privacidade" className="text-accent underline underline-offset-4">
          Política de privacidade
        </a>
        .
      </p>
    </div>
  )

  // Fora do login a página se sustenta sozinha: cabeçalho com a marca e volta.
  if (!standalone) return content
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between px-5 sm:px-8">
        <Logo />
        <a href="/" className="text-[13px] text-muted underline underline-offset-4 hover:text-ink">
          Voltar
        </a>
      </header>
      <main className="mx-auto w-full px-5 sm:px-8">{content}</main>
    </div>
  )
}
