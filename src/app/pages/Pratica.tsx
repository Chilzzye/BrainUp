import { PageTabs, usePageTab } from '../components/PageTabs'
import { Redacao } from './Redacao'
import { Simulado } from './Simulado'

const TABS = [
  { value: 'simulado', label: '📝 Simulado' },
  { value: 'redacao', label: '✍️ Redação' },
]

/** Aba única "Prática": o Simulado e a Redação dividem o mesmo espaço. */
export function Pratica() {
  const { tab, setTab } = usePageTab(TABS)
  return (
    <div>
      <PageTabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'redacao' ? <Redacao /> : <Simulado />}
    </div>
  )
}
