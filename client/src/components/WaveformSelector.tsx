import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

export type WaveformType =
  | 'sine'
  | 'square'
  | 'triangle'
  | 'sawtooth'
  | 'filtered'
  | 'noise';

interface WaveformSelectorProps {
  value: WaveformType;
  onChange: (value: WaveformType) => void;
}

const WAVEFORMS: WaveformType[] = [
  'sine',
  'square',
  'triangle',
  'sawtooth',
  'filtered',
  'noise',
];

/*
 * Ses rengi seçici. Adlar çevrili ve her ekranda görünüyor; eskiden simge
 * vardı ve telefonda ad gizleniyordu, kimse hangi simgenin ne olduğunu
 * bilmiyordu. Seçili olan koyu dolu; mercan çal düğmesine ayrılmış.
 */
export default function WaveformSelector({
  value,
  onChange,
}: WaveformSelectorProps) {
  const { t } = useTranslation('tools');

  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {WAVEFORMS.map(type => (
        <Button
          key={type}
          type="button"
          variant={value === type ? 'secondary' : 'outline'}
          size="sm"
          role="radio"
          aria-checked={value === type}
          onClick={() => onChange(type)}
          className="rounded-full px-4"
          data-testid={`button-waveform-${type}`}
        >
          {t(`waveforms.${type}`, { defaultValue: type })}
        </Button>
      ))}
    </div>
  );
}
