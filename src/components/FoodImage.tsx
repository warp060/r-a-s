import { useState } from 'react';
import { Coffee, Flame, UtensilsCrossed, Wine } from 'lucide-react';

interface FoodImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  categoryHint?: string;
}

export function FoodImage({ src, alt, className = '', categoryHint }: FoodImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    const hint = (categoryHint || '').toLowerCase();
    const isDrink = hint.includes('drink') || alt.toLowerCase().includes('tonic') || alt.toLowerCase().includes('spritz');
    const isDessert = hint.includes('dessert');
    const isWoodFired = alt.toLowerCase().includes('flatbread') || alt.toLowerCase().includes('wood-fired');

    const surfaceClass = isDrink
      ? 'bg-gradient-to-br from-amber-50 via-stone-100 to-teal-50/70 text-teal-900/75 dark:from-zinc-800 dark:via-zinc-900 dark:to-teal-950/50 dark:text-teal-300/80'
      : isWoodFired
      ? 'bg-gradient-to-br from-orange-50/80 via-stone-100 to-amber-50/70 text-amber-900/75 dark:from-zinc-800 dark:via-zinc-900 dark:to-amber-950/40 dark:text-amber-300/80'
      : 'bg-gradient-to-br from-stone-100 to-stone-200/70 text-stone-600 dark:from-zinc-800 dark:to-zinc-900 dark:text-zinc-400';

    const Icon = isDrink ? Wine : isDessert ? Coffee : isWoodFired ? Flame : UtensilsCrossed;

    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden ${surfaceClass} ${className}`}
        role="img"
        aria-label={alt}
      >
        <div
          className="pointer-events-none absolute inset-3 rounded-lg border border-current/10"
          aria-hidden="true"
        />
        <Icon className="h-7 w-7 opacity-70" strokeWidth={1.4} />
        <span className="mt-2 px-4 text-center text-[11px] font-semibold uppercase tracking-[0.14em] opacity-75 line-clamp-1">
          {categoryHint || 'House Craft'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
