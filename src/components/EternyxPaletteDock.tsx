import { Check } from 'lucide-react';
import { ETERNYX_PALETTES, useEternyxPalette } from '@/lib/eternyxPalette';
import '@/styles/eternyx-palettes.css';

/** Accent selection is mounted only in authenticated account settings. */
export function EternyxPaletteDock() {
  const { palette, choosePalette } = useEternyxPalette();
  return (
    <div
      className="eternyx-settings-palette"
      role="group"
      aria-label="ETERNYX color palette"
    >
      {ETERNYX_PALETTES.map((item) => (
        <button
          key={item.id}
          type="button"
          className="eternyx-settings-swatch"
          data-swatch={item.id}
          title={item.name}
          aria-label={item.name}
          aria-pressed={palette === item.id}
          onClick={() => choosePalette(item.id)}
        >
          <span className="eternyx-color-orb" aria-hidden="true">
            {palette === item.id && <Check />}
          </span>
          <span className="text-sm font-medium">{item.name}</span>
          <span className="text-xs text-muted-foreground">{palette === item.id ? "Selected" : "Select color"}</span>
        </button>
      ))}
    </div>
  );
}
