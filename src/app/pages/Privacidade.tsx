import { Clock, Cookie, Database, EyeOff, FileDown, Handshake, Lock, RefreshCw, School, ShieldCheck, Users, type LucideIcon } from 'lucide-react'

import { BRAND } from '../../shared/types'
import { Logo } from '../components/Shell'

/** Política de privacidade: o que o app guarda, com quem compartilha e o que
 *  a pessoa pode fazer a respeito. Cada bloco descreve comportamento que
 *  existe no código — nada aqui é promessa de recurso futuro. */
type Block = { icon: LucideIcon; title: string; paragraphs?: string[]; bullets?: string[] }

const UPDATED = '31 de outubro de 2026'

const blocks: Block[] = [
  {
    icon: ShieldCheck,
    title: 'O que é este documento',
    paragraphs: [
      'Esta política explica, na prática, o que o BrainUp guarda, com quem esses dados são compartilhados e o que você pode fazer a respeito. Ela vale para quem usa o app como aluno, professor ou responsável.',
      'O BrainUp atende à Lei Geral de Proteção de Dados (LGPD — Lei nº 13.709/2018): os direitos previstos na lei — acesso, correção, portabilidade e eliminação de dados — estão descritos abaixo e são exercidos pelas ferramentas do próprio app, sem burocracia.',
      `Última atualização: ${UPDATED}.`,
    ],
  },
  {
    icon: Database,
    title: 'O que o BrainUp guarda sobre você',
    bullets: [
      'Conta: o identificador da sua conta de acesso, seu nome e sua foto de perfil (exibidos na interface) e o seu papel — aluno, professor ou responsável.',
      'Perfil: ano escolar e escola do aluno; interesses e matérias de dificuldade; registro funcional e escola do professor.',
      'Estudo e progresso: baralhos e cartões, sessões de revisão, acertos e erros, notas de simulados e redações, tarefas, pontos, conquistas e o mapa de progresso por tópico.',
      'Conversas: o histórico do assistente e do tutor de dúvidas fica salvo na sua conta, para você consultar o que perguntou depois.',
      'Imagens: a foto que você coloca num cartão fica no armazenamento de arquivos da sua conta. A foto do cartão de resposta (gabarito) é lida pela IA na hora e não é salva no app.',
      'Vínculos: a turma em que o aluno está e o responsável conectado pelo código — guardamos apenas o vínculo, nada além.',
      'Configurações: tema, aparência, tamanho de texto e opções de acessibilidade.',
    ],
    paragraphs: [
      'Sua senha não passa pelo app: a entrada é feita pelo login do Freebuff e a sessão vale por um cookie. Seu e-mail não fica gravado no banco do app — ele é lido da sessão somente no momento em que é preciso, como no e-mail de autorização de professor. No navegador, nome, e-mail e foto da última conta ficam guardados apenas para o seletor de contas.',
    ],
  },
  {
    icon: EyeOff,
    title: 'O que o BrainUp não faz',
    bullets: [
      'Não vende, não aluga e não troca seus dados com terceiros.',
      'Não tem anúncios, rastreadores de publicidade nem ferramentas de medição de terceiros: nada do que você faz no app é medido por fora.',
      'Não usa cookies de publicidade — o único cookie é o da sua sessão de entrada.',
      'Não guarda nenhuma senha sua.',
    ],
  },
  {
    icon: Cookie,
    title: 'Cookies e armazenamento no seu aparelho',
    bullets: [
      'Cookie de sessão: o único cookie do site. Ele mantém você dentro da conta e some quando você sai — não é de terceiros, não serve para anúncio e não acompanha você em outros sites.',
      'Armazenamento local do navegador: guardamos só duas coisas locais — a lista de contas recentes exibida no seletor de contas (nome, e-mail e foto, apenas para mostrar a lista) e o seu aviso de que já dispensou o botão de instalar o app.',
      'Sem cookies de análise, sem pixels de publicidade e sem ferramentas de terceiros: não há o que um aviso de cookies de terceiros precisaria avisar.',
      'No app de desktop para Windows, os dados acima ficam isolados por conta, na partição do próprio app.',
    ],
  },
  {
    icon: Handshake,
    title: 'Com quem os dados são compartilhados',
    bullets: [
      'Freebuff (login): fornece sua conta de acesso (nome, foto e e-mail) para você entrar. O app recebe esses dados na sessão, sem gravar sua senha.',
      'Cloudflare (Freebuff Sites): hospeda o app, o banco de dados e os arquivos. É a infraestrutura do serviço, usada apenas para guardar e servir o que é seu.',
      'Provedores de inteligência artificial (Groq e Google Gemini): recebem só o texto que a IA precisa para responder — enunciados e respostas das atividades, suas mensagens no chat e no tutor, o texto de redação, o resumo da semana e dados do perfil como ano escolar, interesses e matérias de dificuldade. Não enviamos e-mail, nome de login nem senha. Se um provedor estiver fora, o outro responde no lugar.',
      'Resend (e-mail): usado só para dois avisos — a autorização de conta de professor (com nome, e-mail, registro e escola de quem pede) e o resumo semanal da família, que vai para o e-mail do responsável, no máximo uma vez por semana.',
      'Além disso, nada: sem redes sociais, sem publicidade e sem ferramentas de rastreamento.',
    ],
  },
  {
    icon: Users,
    title: 'O que cada pessoa enxerga',
    bullets: [
      'Aluno: só a própria conta, o próprio progresso e os baralhos que criou ou recebeu da turma.',
      'Professor: os alunos da sua turma pelo nome, o progresso de cada um e as tarefas que ele mesmo criou. Não vê e-mail, chat, pontos nem configurações do aluno, e não entra nas abas de estudo dele.',
      'Responsável: o boletim da semana do aluno que conectou pelo código — resumo, números e tarefas, em modo somente leitura, com desconexão a qualquer momento.',
      'Nenhum aluno vê dados de outro aluno, e as três áreas são separadas.',
    ],
  },
  {
    icon: FileDown,
    title: 'Seus direitos sobre os dados',
    bullets: [
      'Levar seus dados: Configurações → Dados → Baixar backup gera um arquivo .json com tudo que é da conta (as fotos dos cartões ficam de fora).',
      'Corrigir: nome, escola, identificação e perfil ficam em Configurações.',
      'Apagar: Configurações → Dados → Deletar conta remove baralhos, sessões, progresso, tarefas, vínculos e imagens, sem volta.',
      'Desfazer um vínculo: o responsável desconecta o aluno, o aluno pode gerar um novo código de família e o professor pode remover a turma sem apagar o progresso de ninguém.',
    ],
    paragraphs: [`Para falar sobre seus dados fora do app, procure o responsável pelo ${BRAND}: fernando.rojas.alves@gmail.com.`],
  },
  {
    icon: Clock,
    title: 'Por quanto tempo guardamos',
    paragraphs: [
      'Enquanto sua conta existir. Ao deletar a conta, os dados saem do banco e as imagens são removidas; os backups que você baixou continuam com você.',
      'Registros técnicos de servidor ficam apenas pelo tempo necessário para operar e proteger o serviço.',
    ],
  },
  {
    icon: School,
    title: 'Crianças e adolescentes',
    paragraphs: [
      'O app é feito para uso escolar. Quando o acesso acontece por uma instituição, valem a autorização da escola e dos responsáveis legais.',
      'A conexão de um responsável é feita pelo código que o próprio aluno gera — ninguém entra na conta do aluno pelo vínculo.',
    ],
  },
  {
    icon: Lock,
    title: 'Segurança',
    paragraphs: [
      'Todo dado privado é servido só depois do login, e requisições vindas de outro site são recusadas com erro 403.',
      'As chaves de servidor (inteligência artificial, e-mail) ficam fora do código e nunca aparecem no navegador.',
    ],
  },
  {
    icon: RefreshCw,
    title: 'Alterações nesta política',
    paragraphs: [
      'Qualquer mudança entra nesta mesma página, com a data de atualização no topo. Dúvidas sobre uma versão anterior podem ser pedidas pelo e-mail do responsável pelo app.',
    ],
  },
]

export function Privacidade({ standalone = false }: { standalone?: boolean }) {
  const content = (
    <div className="mx-auto max-w-[820px] pb-16 pt-2">
      <h1 className="text-[26px] font-bold tracking-[-0.02em]">Política de privacidade</h1>
      <p className="mt-2 text-[17px] font-medium text-accent">Seus dados, explicados sem letra miúda.</p>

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
        As regras de uso do serviço estão nos{' '}
        <a href="/termos" className="text-accent underline underline-offset-4">
          Termos de serviço
        </a>
        .{' '}
        {!standalone && 'Também em Configurações → Dados: baixar backup, importar backup e deletar conta.'}
      </p>
    </div>
  )

  // Fora do login a página precisa se sustentar sozinha: cabeçalho com a marca
  // e volta para a tela de entrada.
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
