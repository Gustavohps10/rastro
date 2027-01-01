import { icons, type LucideIcon } from 'lucide-react'

export const AVAILABLE_ICONS: Record<string, LucideIcon> = Object.fromEntries(
  Object.entries(icons),
)

const LUCIDE_LEGACY_MAP: Record<string, string> = {
  PlayCircle: 'CirclePlay',
  CheckCircle: 'CircleCheck',
  CheckCircle2: 'CircleCheck',
  AlertOctagon: 'OctagonAlert',
  AlertTriangle: 'TriangleAlert',
  HelpCircle: 'CircleQuestionMark',
  CircleHelp: 'CircleQuestionMark',
  Code2: 'CodeXml',
  Link2: 'LinkHorizontal',
  MinusCircle: 'CircleMinus',
  PauseCircle: 'CirclePause',
  CheckSquare: 'SquareCheck',
  XCircle: 'CircleX',
  ArrowRightCircle: 'CircleArrowRight',
  ArrowLeftCircle: 'CircleArrowLeft',
  ArrowUpCircle: 'CircleArrowUp',
  ArrowDownCircle: 'CircleArrowDown',
  StopCircle: 'CircleStop',
}

export function resolveLucideIcon(
  name?: string | null,
): LucideIcon | undefined {
  if (!name || name === 'none' || name.trim() === '') return undefined
  const clean = name.trim()
  if (AVAILABLE_ICONS[clean]) return AVAILABLE_ICONS[clean]

  const legacy = LUCIDE_LEGACY_MAP[clean]
  if (legacy && AVAILABLE_ICONS[legacy]) return AVAILABLE_ICONS[legacy]

  const pascal = clean
    .split(/[-_\s]+/)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase())
    .join('')
  if (AVAILABLE_ICONS[pascal]) return AVAILABLE_ICONS[pascal]
  const legacyPascal = LUCIDE_LEGACY_MAP[pascal]
  if (legacyPascal && AVAILABLE_ICONS[legacyPascal])
    return AVAILABLE_ICONS[legacyPascal]

  return undefined
}
