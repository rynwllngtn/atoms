import type { ModelId } from '@/engine/types'

export interface ModelDossier {
  readonly distinguishes: string
  readonly shape: string
  readonly physics: string
  readonly bonding: string
  readonly newAtoms: string
  readonly caveatLabel: string
  readonly caveatText: string
}

export interface ModelComparisonRow {
  readonly distinguishes: string
  readonly shape: string
  readonly solidity: string
  readonly bondingAndAtoms: string
}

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
  readonly physicsTag: string
  readonly accentDark: string
  readonly accentLight: string
  readonly dossier: ModelDossier
  readonly comparison: ModelComparisonRow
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
    subtitle: 'Núcleo maciço envolto por calórico e rearranjo em proporções fixas.',
    solidityStage: 'Núcleo maciço + halo fluido',
    physicsTag: 'Mecânica newtoniana',
    accentDark: '#e5a443',
    accentLight: '#b45309',
    dossier: {
      distinguishes:
        'Massa atômica relativa (tomando H = 1 como referência) e o diâmetro efetivo ocupado pelo átomo. Todos os átomos de um elemento seriam idênticos.',
      shape:
        'Muito além da caricatura posterior de "bola de bilhar", os desenhos originais de Dalton traziam um núcleo esférico rígido cercado por uma "atmosfera de calórico" cuja densidade diminuía com a distância.',
      physics:
        'Centro 100% maciço, indivisível e impenetrável. Já a atmosfera de calórico era um fluido elástico de calor que explicava a repulsão entre partículas iguais e os estados físicos.',
      bonding:
        'União em proporções inteiras pequenas formando "átomos compostos" (moléculas). Pela regra da máxima simplicidade, Dalton formulava a água como HO.',
      newAtoms:
        'Expressamente proibida: nenhuma reação química cria, destrói ou transmuta átomos — apenas os rearranja.',
      caveatLabel: 'Nota histórica',
      caveatText:
        'A equação CH₄ + 2 O₂ → CO₂ + 2 H₂O ilustra a conservação da massa em notação moderna; fórmulas diatômicas (O₂) e H₂O só se consolidaram com Avogadro e Cannizzaro.',
    },
    comparison: {
      distinguishes: 'Massa relativa e halo de calórico',
      shape: 'Núcleo rígido esférico + fluido de calor',
      solidity: 'Núcleo 100% maciço + halo fluido',
      bondingAndAtoms: 'Proporções inteiras; transmutação proibida',
    },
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
    subtitle: 'Corpúsculos girando em anéis concêntricos dentro de um fluido positivo.',
    solidityStage: 'Fluido positivo atravessável',
    physicsTag: 'Eletromagnetismo clássico',
    accentDark: '#f06584',
    accentLight: '#be123c',
    dossier: {
      distinguishes:
        'A quantidade de elétrons (chamados de "corpúsculos") e seu arranjo em anéis internos. Padrões repetitivos — como o núcleo (1 + 5) reaparecendo em 17 e⁻ — buscavam explicar a Tabela Periódica.',
      shape:
        'Esfera de eletrificação positiva uniforme com elétrons girando em anéis concêntricos no seu interior, e não parados na casca como sugere a metáfora simplificada de "pudim de passas".',
      physics:
        'Não era sólido: a carga positiva funcionava como um meio contínuo fluido e difuso, atravessado pelos elétrons sem resistência mecânica, equilibrando atração radial e repulsão mútua.',
      bonding:
        'Primeira base elétrica da ligação química: transferência de elétrons entre anéis pouco estáveis (ligação iônica). Falhava ao explicar moléculas apolares como H₂ e O₂.',
      newAtoms:
        'Com o átomo divisível, Thomson cogitou que anéis sobrecarregados pudessem perder energia, colapsar e ejetar partículas, abrindo caminho para explicar a radioatividade.',
      caveatLabel: 'Periodicidade (1904)',
      caveatText:
        'Experimente alternar 5 → 6 → 17 e⁻: com 5, todos cabem em um anel; o 6º empurra 1 para o centro (1 + 5); com 17, a dupla interna (1 + 5) se repete.',
    },
    comparison: {
      distinguishes: 'Número de elétrons e anéis internos',
      shape: 'Esfera positiva com anéis girantes',
      solidity: 'Não sólido: fluido positivo difuso',
      bondingAndAtoms: 'Transferência (iônica); admite radioatividade',
    },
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
    subtitle: 'Carga positiva minúscula cercada por imenso vazio — em crise com Maxwell.',
    solidityStage: 'Quase 100% espaço vazio',
    physicsTag: 'Física clássica em crise',
    accentDark: '#f58231',
    accentLight: '#c2410c',
    dossier: {
      distinguishes:
        'A carga elétrica positiva concentrada no núcleo. Em 1913, Henry Moseley provou por raios X que essa carga coincide com o Número Atômico (Z), definindo cada elemento.',
      shape:
        'Núcleo central minúsculo (~10⁻¹⁵ m) com quase toda a massa, cercado por uma região periférica de elétrons ~100.000 vezes maior (~10⁻¹⁰ m). O arranjo exato ficou em aberto em 1911.',
      physics:
        'Quase 100% vazio. Pela eletrodinâmica de Maxwell, elétrons acelerados em trajetória curva deveriam irradiar energia continuamente e colapsar sobre o núcleo em cerca de 10⁻¹¹ s.',
      bonding:
        'Não propôs teoria própria de ligações, mas separou definitivamente a Química (eletrosfera) da Física Nuclear (núcleo).',
      newAtoms:
        'Encerra o dogma da imutabilidade: transmutação natural (Rutherford e Soddy) e artificial em 1919 (¹⁴N + α → ¹⁷O + p).',
      caveatLabel: 'Sem nêutrons em 1911',
      caveatText:
        'O núcleo é representado aqui apenas como carga positiva concentrada (+Z), pois o nêutron só foi descoberto por Chadwick em 1932.',
    },
    comparison: {
      distinguishes: 'Carga positiva do núcleo (Z, Moseley)',
      shape: 'Núcleo minúsculo + periferia eletrônica',
      solidity: 'Quase 100% vazio (crise de Maxwell)',
      bondingAndAtoms: 'Química periférica; transmutação nuclear',
    },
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
    subtitle: 'Estados estacionários quantizados, saltos instantâneos e espectro de linhas.',
    solidityStage: 'Vazio com degraus discretos',
    physicsTag: 'Física semiclássica',
    accentDark: '#22c7e0',
    accentLight: '#0e7490',
    dossier: {
      distinguishes:
        'A carga nuclear (Z) e a distribuição dos elétrons em camadas de energia, relacionando os elétrons de valência às propriedades periódicas.',
      shape:
        'Núcleo central cercado por órbitas circulares concêntricas de raios rigidamente permitidos (n = 1, 2, 3, …). Em 1916, Sommerfeld adicionou órbitas elípticas para explicar linhas finas.',
      physics:
        'Quase todo vazio, sob física híbrida: mantém Coulomb em cada órbita, mas postula estados estacionários (L = nħ) sem radiação e saltos instantâneos com fótons ΔE = hν.',
      bonding:
        'Em 1913, Bohr tentou explicar ligações covalentes (como H₂) com um anel de elétrons compartilhado entre os núcleos — superado por Lewis (1916) e pela mecânica quântica (1927).',
      newAtoms:
        'Mantém a separação de Rutherford: espectros e reações químicas ocorrem nas camadas eletrônicas; novos elementos exigem reações nucleares.',
      caveatLabel: 'Escala radial',
      caveatText:
        'No hidrogênio, os raios crescem com n² (1 : 4 : 9 : 16). Aqui estão comprimidos para legibilidade em sala; já as energias Eₙ e os comprimentos de onda são fiéis.',
    },
    comparison: {
      distinguishes: 'Carga nuclear (Z) e camadas (valência)',
      shape: 'Órbitas circulares concêntricas fixas',
      solidity: 'Vazio (Coulomb + quantização)',
      bondingAndAtoms: 'Camada de valência; novos átomos no núcleo',
    },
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
    subtitle: 'Orbitais tridimensionais de densidade de probabilidade |ψ|², nós e fases.',
    solidityStage: 'Sem casca · probabilidade |ψ|²',
    physicsTag: 'Mecânica quântica',
    accentDark: '#818cf8',
    accentLight: '#4338ca',
    dossier: {
      distinguishes:
        'Prótons (Z, elemento químico), nêutrons (N, descobertos por Chadwick em 1932, diferenciando isótopos) e o estado eletrônico descrito pelos números quânticos (n, l, mₗ, mₛ).',
      shape:
        'Desaparecem cascas rígidas e órbitas planas: entram orbitais obtidos da equação de Schrödinger — esferas (s), lóbulos (p), trevos (d) e estruturas (f) separados por regiões nodais.',
      physics:
        'Mecânica quântica pura (dualidade onda-partícula, Heisenberg, spin e Pauli). A rigidez macroscópica da matéria decorre de repulsão eletrostática somada à Exclusão de Pauli.',
      bonding:
        'Sobreposição (overlap) de funções de onda: interferência construtiva eleva a densidade eletrônica entre núcleos (covalente); há ainda caráter iônico e bandas metálicas.',
      newAtoms:
        'Regida pelas forças nuclear forte e fraca: fusão estelar, captura de nêutrons em supernovas, fissão, decaimentos α/β e aceleradores.',
      caveatLabel: 'Fase ≠ carga elétrica',
      caveatText:
        'Em 2s, 2p e 3d, as duas cores representam o sinal matemático da função de onda (+ e −), decisivo na interferência de ligações — não cargas elétricas opostas.',
    },
    comparison: {
      distinguishes: 'Prótons (Z), nêutrons (N) e (n, l, mₗ, mₛ)',
      shape: 'Nuvens 3D de probabilidade (s, p, d, f)',
      solidity: 'Sem casca; solidez via Pauli + Coulomb',
      bondingAndAtoms: 'Overlap de orbitais; forças nucleares',
    },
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
