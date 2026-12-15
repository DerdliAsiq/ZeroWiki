// Kategori simgeleri: sunucu yalnız bu listelerdeki değerleri kabul eder.
// ICON_KEYS, src/client/components/CategoryIcon.tsx içindeki Lucide eşlemesiyle birebir aynı olmalı (tsc denetler).
export const ICON_KEYS = [
  'shield', 'lock', 'bug', 'server', 'key', 'cloud', 'flag', 'globe', 'network', 'terminal', 'skull', 'radar',
  'wifi', 'database', 'code', 'cpu', 'hard-drive', 'eye', 'mail', 'bot', 'book-open', 'radio', 'satellite-dish',
  'scan-search', 'shield-alert', 'shield-check', 'key-round', 'file-code', 'binary', 'bomb', 'scale', 'gavel',
  'graduation-cap', 'swords', 'crosshair', 'target', 'smartphone', 'monitor', 'laptop', 'usb', 'webhook', 'router',
  'vault', 'siren', 'ghost', 'drama', 'user-search', 'search-code', 'git-branch', 'container', 'braces', 'regex',
  'hash', 'dna', 'flask-conical', 'microscope', 'trophy', 'puzzle', 'lightbulb', 'rocket', 'zap', 'flame', 'fish',
  'anchor', 'cat', 'dog',
] as const;
export type IconKey = (typeof ICON_KEYS)[number];

export const EMOJIS = [
  '🛡️', '🔒', '🔓', '🔑', '🗝️', '🔐', '🪪', '💳', '🐛', '🐞', '💀', '☠️', '👻', '🕵️', '🎭', '🧠', '🔍', '🔎', '🔬',
  '🧪', '⚗️', '💣', '🧨', '🚨', '🔥', '⚡', '💥', '🎯', '🏴‍☠️', '🚩', '🏁', '🏆', '🥇', '🎓', '📚', '📖', '📝', '📡',
  '📶', '🛜', '🌐', '🕸️', '🌍', '☁️', '🖥️', '💻', '📱', '⌨️', '🖱️', '💾', '💿', '🔌', '🔋', '🧩', '🧰', '🔧', '🔨',
  '⚙️', '🛠️', '📦', '🐧', '🐍', '🦠', '🧬', '🤖', '👾', '🎮', '🕹️', '📧', '✉️', '📞', '🧾', '⚖️', '🧱', '🚀', '🛰️',
  '📊', '📈', '🗂️', '🗄️', '🧮', '🪤', '🐟', '🎣', '🦊', '🐱',
] as const;

const allowed: ReadonlySet<string> = new Set([...ICON_KEYS, ...EMOJIS]);
export const isCategoryIcon = (value: string) => allowed.has(value);
