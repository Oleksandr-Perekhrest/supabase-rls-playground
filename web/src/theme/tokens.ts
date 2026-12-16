// Source of truth for the palette (spec section 7.1). src/index.css mirrors these values as CSS
// variables; tokens.test.ts keeps the two in sync and checks every contrast pair.
export type ThemeName = 'light' | 'dark'

export type TokenName =
  | 'ground'
  | 'signbar'
  | 'surface'
  | 'column'
  | 'columnHead'
  | 'columnHeadText'
  | 'line'
  | 'control'
  | 'ink'
  | 'inkCard'
  | 'muted'
  | 'accent'
  | 'accentText'
  | 'onAccent'
  | 'live'
  | 'liveText'
  | 'allowed'
  | 'filtered'
  | 'rejected'
  | 'onRejected'
  | 'guard'
  | 'focus'

export const TOKENS: Record<ThemeName, Record<TokenName, string>> = {
  dark: {
    ground: '#0B132B',
    signbar: '#0B132B',
    surface: '#1C2541',
    column: '#141D38',
    columnHead: '#3A506B',
    columnHeadText: '#F4D6B0',
    line: '#2B3A55', // decorative seams, not contrast-tested
    control: '#7C8FAB', // borders of inputs, selects, switch tracks, secondary buttons
    ink: '#F4D6B0',
    inkCard: '#F3ECE2',
    muted: '#9FB0C8',
    accent: '#D97706',
    accentText: '#F0A040',
    onAccent: '#0B132B',
    live: '#5BC0DE',
    liveText: '#5BC0DE',
    allowed: '#4FD19A',
    filtered: '#F0A040',
    rejected: '#FF6B5F',
    onRejected: '#0B132B',
    guard: '#B8A4F5',
    focus: '#F0A040',
  },
  light: {
    ground: '#F7F5F0',
    signbar: '#0B132B',
    surface: '#FFFFFF',
    column: '#EDEAE3', // derived tint (not owner-pinned): separates columns from the ground without a border,
    columnHead: '#CBD5E1',
    columnHeadText: '#475569',
    line: '#CBD5E1', // decorative seams, not contrast-tested
    control: '#64748B',
    ink: '#0B132B',
    inkCard: '#0B132B',
    muted: '#475569',
    accent: '#B45309',
    accentText: '#B45309',
    onAccent: '#FFFFFF',
    live: '#0284C7',
    liveText: '#0369A1',
    allowed: '#047857',
    filtered: '#B45309',
    rejected: '#B91C1C',
    onRejected: '#FFFFFF',
    guard: '#6D28D9',
    focus: '#0369A1',
  },
}

// The sign bar stays dark navy with the dark-theme text colours in both themes.
export const SIGNBAR = {
  bg: '#0B132B',
  ink: '#F4D6B0',
  muted: '#9FB0C8',
  accent: '#D97706',
  accentText: '#F0A040',
  onAccent: '#0B132B',
  line: '#2B3A55',
}

type SignbarKey = keyof typeof SIGNBAR

export type ContrastPair =
  | { theme: ThemeName; fg: TokenName; bg: TokenName; min: 4.5 | 3 }
  | { theme: 'signbar'; fg: SignbarKey; bg: SignbarKey; min: 4.5 | 3 }

// Accent-coloured text (accentText, filtered) is kept off columns: the light accent on the light column tint is 4.18:1.
// The RLS status block and the phone strip sit on the surface instead (a11y.spec audits the strip).
const TEXT: [TokenName, TokenName][] = [
  ['ink', 'ground'],
  ['ink', 'surface'],
  ['inkCard', 'surface'],
  ['muted', 'surface'],
  ['muted', 'ground'],
  ['columnHeadText', 'columnHead'],
  ['accentText', 'ground'],
  ['accentText', 'surface'],
  ['liveText', 'surface'],
  ['liveText', 'ground'],
  ['allowed', 'surface'],
  ['filtered', 'surface'],
  ['rejected', 'surface'],
  ['guard', 'surface'],
  ['onAccent', 'accent'],
  ['onRejected', 'rejected'],
  ['muted', 'column'],
  ['ink', 'column'],
  ['liveText', 'column'],
  ['allowed', 'column'],
  ['rejected', 'column'],
  ['guard', 'column'],
]

const UI: [TokenName, TokenName][] = [
  ['control', 'surface'],
  ['control', 'ground'],
  ['live', 'surface'],
  ['focus', 'ground'],
  ['focus', 'surface'],
  ['focus', 'column'],
  ['focus', 'signbar'],
]

export const CONTRAST_PAIRS: ContrastPair[] = [
  ...(['light', 'dark'] as const).flatMap((theme) => [
    ...TEXT.map(([fg, bg]) => ({ theme, fg, bg, min: 4.5 as const })),
    ...UI.map(([fg, bg]) => ({ theme, fg, bg, min: 3 as const })),
  ]),
  { theme: 'signbar', fg: 'ink', bg: 'bg', min: 4.5 },
  { theme: 'signbar', fg: 'accentText', bg: 'bg', min: 4.5 },
  { theme: 'signbar', fg: 'muted', bg: 'bg', min: 4.5 },
  { theme: 'signbar', fg: 'onAccent', bg: 'accent', min: 4.5 },
]
