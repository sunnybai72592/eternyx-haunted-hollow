import React from 'react';
import { cn } from '@/lib/utils';

interface CyberCardProps {
  className?: string;
  children: React.ReactNode;
  variant?: 'default' | 'neon' | 'glitch' | 'matrix' | 'hologram';
  glowColor?: 'cyan' | 'red' | 'green' | 'purple' | 'orange' | 'blue' | 'pink' | 'yellow';
  animated?: boolean;
  interactive?: boolean;
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  onClick?: () => void;
}

export const CyberCard: React.FC<CyberCardProps> = ({
  className,
  children,
  variant = 'default',
  glowColor: _glowColor = 'cyan',
  animated: _animated = true,
  interactive = true,
  title,
  subtitle,
  icon,
  onClick,
  ...props
}) => {
  const getVariantClasses = () => cn(
    'relative min-w-0 rounded-xl border bg-card text-card-foreground shadow-sm transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    variant === 'default' ? 'border-border' : 'border-primary/30',
    onClick && interactive && 'cursor-pointer hover:border-primary'
  );

  return (
    <div
      className={cn(getVariantClasses(), className)}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      } : undefined}
      {...props}
    >
      
      {/* Header */}
      {(title || subtitle || icon) && (
        <div className="p-4 border-b border-border/50">
          <div className="flex items-center gap-3">
            {icon && (
              <div className={`text-primary flex-shrink-0`}>
                {icon}
              </div>
            )}
            <div className="flex-1 min-w-0">
              {title && (
                <h3 className={`font-semibold text-lg text-foreground break-words`}>
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-sm leading-relaxed text-muted-foreground break-words mt-1">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      
      {/* Content */}
      <div className="relative z-10 p-4">
        {children}
      </div>
    </div>
  );
};

export default CyberCard;

