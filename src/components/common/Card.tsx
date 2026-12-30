import React from 'react';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  noPadding?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  onClick,
  title,
  subtitle,
  action,
  noPadding = false,
}) => {
  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-sm border border-[#B6C6D8] shadow-card transition-all duration-150 ${
        onClick ? 'cursor-pointer hover:shadow-card-hover hover:border-[#6488B4]' : ''
      } ${className}`}
    >
      {(title || action) && (
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#CBD5E1] bg-[#F1F5F9]">
          <div>
            {title && <h3 className="font-bold text-xs sm:text-[13px] text-[#0F3D6E] uppercase tracking-wide">{title}</h3>}
            {subtitle && <p className="text-[11px] text-brand-muted mt-0.5">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-4'}>{children}</div>
    </div>
  );
};
