import React from 'react';
import { cn } from '@/lib/utils';

interface ResponsiveTextProps {
  variant?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'body' | 'caption' | 'code';
  className?: string;
  children: React.ReactNode;
  cyberpunk?: boolean;
  glowColor?: 'cyan' | 'red' | 'green' | 'purple' | 'orange' | 'blue' | 'pink' | 'yellow';
}

export const ResponsiveText: React.FC<ResponsiveTextProps> = ({
  variant = 'body',
  className,
  children,
  cyberpunk = false,
  glowColor: _glowColor = 'cyan',
  ...props
}) => {
  const getVariantClasses = () => {
    const baseClasses = {
      h1: 'text-[length:var(--eternyx-type-display)] font-bold leading-tight tracking-tight',
      h2: 'text-[length:var(--eternyx-type-h1)] font-semibold leading-tight tracking-tight',
      h3: 'text-[length:var(--eternyx-type-h2)] font-semibold leading-snug',
      h4: 'text-xl font-semibold leading-snug',
      h5: 'text-lg font-medium leading-snug',
      h6: 'text-base font-medium leading-snug',
      body: 'text-base leading-relaxed',
      caption: 'text-sm leading-relaxed text-muted-foreground',
      code: 'text-sm font-mono leading-relaxed'
    };

    return baseClasses[variant];
  };

  // Legacy opt-in now means a static accent, not animated or transparent text.
  const getCyberpunkClasses = () => cyberpunk ? 'text-primary' : '';

  const Component = variant.startsWith('h') ? variant as keyof JSX.IntrinsicElements : 'p';

  return React.createElement(
    Component,
    {
      className: cn(
        getVariantClasses(),
        getCyberpunkClasses(),
        'break-words',
        className
      ),
      ...props
    },
    children
  );
};

export default ResponsiveText;

