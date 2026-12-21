import { Volume2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { canSpeak, speakWord } from '../lib/speech';

interface AudioButtonProps {
  text: string;
  label?: string;
  size?: number;
  className?: string;
}

/** Speaker control that reads an English headword aloud via SpeechSynthesis. */
export function AudioButton({ text, label, size = 18, className = '' }: AudioButtonProps) {
  const { m } = useI18n();
  const supported = canSpeak();
  const spokenText = text.replace(/\s*\/\s*/g, ' or ');

  return (
    <button
      type="button"
      className={`icon-button audio-button ${className}`.trim()}
      aria-label={label ?? m.common.listenTo(text)}
      title={supported ? m.common.listen : m.common.pronunciationUnavailable}
      disabled={!supported}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        speakWord(spokenText);
      }}
    >
      <Volume2 size={size} aria-hidden="true" />
    </button>
  );
}
