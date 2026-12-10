import type { ModelId } from '@/engine/types'

export interface AtomicModelMeta {
  readonly id: ModelId
  readonly indexLabel: '01' | '02' | '03' | '04' | '05'
  readonly shortcut: '1' | '2' | '3' | '4' | '5'
  readonly path: `/${ModelId}`
  readonly label: string
  readonly title: string
  readonly year: string
  readonly yearShort: string
  readonly subtitle: string
  readonly solidityStage: string
}

export const ATOMIC_MODELS: readonly AtomicModelMeta[] = [
  {
    id: 'dalton',
    indexLabel: '01',
    shortcut: '1',
    path: '/dalton',
    label: 'Dalton',
    title: 'Modelo de Dalton',
    year: '1803–1808',
    yearShort: '1803',
    subtitle: 'Núcleo maciço com calórico e rearranjo em proporções fixas.',
    solidityStage: 'Núcleo maciço + halo fluido',
  },
  {
    id: 'thomson',
    indexLabel: '02',
    shortcut: '2',
    path: '/thomson',
    label: 'Thomson',
    title: 'Modelo de Thomson',
    year: '1904',
    yearShort: '1904',
    subtitle: 'Anéis girantes de corpúsculos em fluido positivo.',
    solidityStage: 'Fluido positivo atravessável',
  },
  {
    id: 'rutherford',
    indexLabel: '03',
    shortcut: '3',
    path: '/rutherford',
    label: 'Rutherford',
    title: 'Modelo de Rutherford',
    year: '1911',
    yearShort: '1911',
    subtitle: 'Núcleo positivo minúsculo cercado por espaço vazio.',
    solidityStage: 'Quase 100% espaço vazio',
  },
  {
    id: 'bohr',
    indexLabel: '04',
    shortcut: '4',
    path: '/bohr',
    label: 'Bohr',
    title: 'Modelo de Bohr',
    year: '1913',
    yearShort: '1913',
    subtitle: 'Camadas quantizadas, saltos instantâneos e fótons.',
    solidityStage: 'Vazio com degraus discretos',
  },
  {
    id: 'quantum',
    indexLabel: '05',
    shortcut: '5',
    path: '/quantum',
    label: 'Quântico',
    title: 'Modelo Quântico',
    year: '1926+',
    yearShort: '1926+',
    subtitle: 'Densidade de probabilidade |ψ|², nós e fases.',
    solidityStage: 'Sem casca · probabilidade |ψ|²',
  },
] as const

export const MODEL_META_BY_ID: Readonly<Record<ModelId, AtomicModelMeta>> = {
  dalton: ATOMIC_MODELS[0]!,
  thomson: ATOMIC_MODELS[1]!,
  rutherford: ATOMIC_MODELS[2]!,
  bohr: ATOMIC_MODELS[3]!,
  quantum: ATOMIC_MODELS[4]!,
}

export function isModelId(value: unknown): value is ModelId {
  return (
    value === 'dalton' ||
    value === 'thomson' ||
    value === 'rutherford' ||
    value === 'bohr' ||
    value === 'quantum'
  )
}
