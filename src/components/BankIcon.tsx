import { BookOpen, Brain, Globe2, Languages, Puzzle, Shuffle, SpellCheck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { BankId, SessionMode } from '../types';

const BANK_ICONS: Record<BankId, LucideIcon> = {
  units: BookOpen,
  topics: Globe2,
  roots: Puzzle,
};

const MODE_ICONS: Record<SessionMode, LucideIcon> = {
  'en-zh': Languages,
  'zh-en': Brain,
  spelling: SpellCheck,
  mixed: Shuffle,
};

export function BankIcon({
  bank,
  size = 22,
  className,
}: {
  bank: BankId;
  size?: number;
  className?: string;
}) {
  const Icon = BANK_ICONS[bank];
  return <Icon size={size} className={className} aria-hidden="true" />;
}

export function ModeIcon({
  mode,
  size = 18,
  className,
}: {
  mode: SessionMode;
  size?: number;
  className?: string;
}) {
  const Icon = MODE_ICONS[mode];
  return <Icon size={size} className={className} aria-hidden="true" />;
}
