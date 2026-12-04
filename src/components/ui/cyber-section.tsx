import React from 'react';
import { cn } from '@/lib/utils';
import { ResponsiveText } from './responsive-text';

interface CyberSectionProps {
  className?: string;
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  description?: string;
  icon?: React.ReactNode;
  variant?: 'default' | 'hero' | 'feature' | 'tools' | 'footer';
  glowColor?: 'cyan' | 'red' | 'green' | 'purple' | 'orange' | 'blue' | 'pink' | 'yellow';
  background?: 'transparent' | 'dark' | 'gradient' | 'matrix';
  padding?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
}

export const CyberSection: React.FC<CyberSectionProps> = ({
  className,
  children,
  title,
  subtitle,
  description,
  icon,
  variant = 'default',
  glowColor = 'cyan',
  background = 'transparent',
  padding = 'lg',
  ...props
}) => {
  const getSectionClasses = () => {
    const paddingClasses = {
      none: '',
      sm: 'py-4 px-4',
      md: 'py-8 px-4 sm:px-6',
      lg: 'py-12 px-4 sm:px-6 lg:px-8',
      xl: 'py-16 px-4 sm:px-6 lg:px-8 xl:px-12'
    };

    const backgroundClasses = {
      transparent: '',
      dark: 'bg-card',
      gradient: 'bg-card/60',
      matrix: 'bg-card/60'
    };

    const variantClasses = {
      default: '',
      hero: 'flex items-center justify-center',
      feature: 'relative overflow-hidden',
      tools: 'border-t border-border',
      footer: 'border-t border-border/50 bg-background/80'
    };

    return cn(
      paddingClasses[padding],
      backgroundClasses[background],
      variantClasses[variant],
      'relative'
    );
  };

  const getHeaderClasses = () => {
    if (variant === 'hero') {
      return 'text-center mb-8 sm:mb-10';
    }
    return 'mb-8';
  };

  const getTitleVariant = () => {
    switch (variant) {
      case 'hero':
        return 'h1';
      case 'feature':
        return 'h2';
      case 'tools':
        return 'h3';
      default:
        return 'h2';
    }
  };

  return (
    <section
      className={cn(getSectionClasses(), className)}
      {...props}
    >
      {/* Content Container */}
      <div className="relative z-10 max-w-7xl mx-auto">
        {/* Header */}
        {(title || subtitle || description || icon) && (
          <div className={getHeaderClasses()}>
            {icon && (
              <div className="flex justify-center mb-4 text-primary">
                {icon}
              </div>
            )}
            
            {subtitle && (
              <ResponsiveText
                variant="caption"
                className="text-primary font-medium uppercase tracking-wider mb-2"
                cyberpunk
                glowColor={glowColor}
              >
                {subtitle}
              </ResponsiveText>
            )}
            
            {title && (
              <ResponsiveText
                variant={getTitleVariant()}
                className="text-foreground font-bold mb-4"
                cyberpunk={false}
                glowColor={glowColor}
              >
                {title}
              </ResponsiveText>
            )}
            
            {description && (
              <ResponsiveText
                variant="body"
                className="text-muted-foreground max-w-[68ch] mx-auto"
              >
                {description}
              </ResponsiveText>
            )}
          </div>
        )}

        {/* Content */}
        <div className="relative">
          {children}
        </div>
      </div>

      {/* Decorative Elements */}
      {variant === 'feature' && (
        <div className="absolute top-0 left-0 w-full h-px bg-border" />
      )}
    </section>
  );
};

export default CyberSection;

