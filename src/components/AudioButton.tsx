import { Volume2 } from 'lucide-react';
import { canSpeak, speakWord } from '../lib/speech';

interface AudioButtonProps {
  text: string;
  label?: string;
  /** "bare" is used when the button sits inside an already bordered row. */
  variant?: 'default' | 'bare';
  className?: string;
}

export function AudioButton({ text, label, variant = 'default', className = '' }: AudioButtonProps) {
  const supported = canSpeak();
  const spokenText = text.replace(/\s*\/\s*/g, ' or ');

  return (
    <button
      type="button"
      className={`audio-button audio-button--${variant} ${className}`.trim()}
      aria-label={label ?? `Listen to ${text}`}
      title={supported ? 'Listen' : 'Pronunciation is not available in this browser'}
      disabled={!supported}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        speakWord(spokenText);
      }}
    >
      <Volume2 size={16} aria-hidden="true" />
    </button>
  );
}
