import {
  Anchor, Binary, Bomb, Bot, BookOpen, Braces, Bug, Cat, Cloud, Code, Container, Cpu, Crosshair, Database, Dna, Dog,
  Drama, Eye, FileCode, Fish, Flag, Flame, FlaskConical, Gavel, Ghost, GitBranch, Globe, GraduationCap, Hash,
  HardDrive, Key, KeyRound, Laptop, Lightbulb, Lock, Mail, Microscope, Monitor, Network, Puzzle, Radar, Radio, Regex,
  Rocket, Router, SatelliteDish, Scale, ScanSearch, SearchCode, Server, Shield, ShieldAlert, ShieldCheck, Siren,
  Skull, Smartphone, Swords, Target, Terminal, Trophy, Usb, UserSearch, Vault, Webhook, Wifi, Zap, type LucideIcon,
} from 'lucide-react';
import { ICON_KEYS, type IconKey } from '../../shared/icons.ts';

export const LUCIDE: Record<IconKey, LucideIcon> = {
  shield: Shield, lock: Lock, bug: Bug, server: Server, key: Key, cloud: Cloud, flag: Flag, globe: Globe,
  network: Network, terminal: Terminal, skull: Skull, radar: Radar, wifi: Wifi, database: Database, code: Code,
  cpu: Cpu, 'hard-drive': HardDrive, eye: Eye, mail: Mail, bot: Bot, 'book-open': BookOpen, radio: Radio,
  'satellite-dish': SatelliteDish, 'scan-search': ScanSearch, 'shield-alert': ShieldAlert, 'shield-check': ShieldCheck,
  'key-round': KeyRound, 'file-code': FileCode, binary: Binary, bomb: Bomb, scale: Scale, gavel: Gavel,
  'graduation-cap': GraduationCap, swords: Swords, crosshair: Crosshair, target: Target, smartphone: Smartphone,
  monitor: Monitor, laptop: Laptop, usb: Usb, webhook: Webhook, router: Router, vault: Vault, siren: Siren,
  ghost: Ghost, drama: Drama, 'user-search': UserSearch, 'search-code': SearchCode, 'git-branch': GitBranch,
  container: Container, braces: Braces, regex: Regex, hash: Hash, dna: Dna, 'flask-conical': FlaskConical,
  microscope: Microscope, trophy: Trophy, puzzle: Puzzle, lightbulb: Lightbulb, rocket: Rocket, zap: Zap,
  flame: Flame, fish: Fish, anchor: Anchor, cat: Cat, dog: Dog,
};

const isKey = (value: string): value is IconKey => value in LUCIDE;

/** Seçilmiş simge; yoksa kategori numarasına göre ICON_KEYS içinden sabit bir simge. Dekoratiftir. */
export function CategoryIcon({ icon, id, className }: { icon: string | null; id: number; className?: string }) {
  const value = icon ?? ICON_KEYS[id % ICON_KEYS.length]!;
  if (isKey(value)) {
    const Icon = LUCIDE[value];
    return <Icon aria-hidden="true" className={className} />;
  }
  return <span aria-hidden="true" className="text-xl leading-none">{value}</span>;
}
