import React from 'react';
import { Button, ButtonProps } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface EnhancedButtonProps extends Omit<ButtonProps, 'variant'> {
  variant?: ButtonProps['variant'] | 'cyber' | 'neon' | 'glitch' | 'hologram';
  glowColor?: 'cyan' | 'red' | 'green' | 'purple' | 'orange' | 'blue';
  animated?: boolean;
  responsive?: boolean;
}

export const EnhancedButton: React.FC<EnhancedButtonProps> = ({
  className,
  variant = 'default',
  glowColor: _glowColor = 'cyan',
  animated: _animated = true,
  responsive = true,
  children,
  ...props
}) => {
  const getVariantClasses = () => {
    // Preserve the old variant API, but retire attention-grabbing visual effects.
    return variant === 'neon'
      ? 'border border-primary/60 bg-card text-primary hover:bg-muted hover:border-primary'
      : 'border border-primary/40 bg-card text-primary hover:bg-muted hover:border-primary';
  };

  const getResponsiveClasses = () => {
    if (!responsive) return '';
    return `
      text-sm sm:text-base
      px-3 py-2 sm:px-4 sm:py-2
      min-h-[44px] sm:min-h-[48px]
      min-w-[44px] sm:min-w-[48px]
    `;
  };

  if (variant === 'cyber' || variant === 'neon' || variant === 'glitch' || variant === 'hologram') {
    return (
      <button
        className={cn(
          'relative inline-flex items-center justify-center rounded-lg font-medium transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          'disabled:pointer-events-none disabled:opacity-50',
          getVariantClasses(),
          getResponsiveClasses(),
          className
        )}
        {...props}
      >
        <span className="relative z-10 flex items-center gap-2">
          {children}
        </span>
      </button>
    );
  }

  return (
    <Button
      variant={variant}
      className={cn(
        getResponsiveClasses(),
        className
      )}
      {...props}
    >
      {children}
    </Button>
  );
};

export default EnhancedButton;

