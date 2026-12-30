import React from 'react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  trend?: {
    value: string;
    isPositive?: boolean;
    label?: string;
  };
  variant?: 'default' | 'danger' | 'warning' | 'success';
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon,
  trend,
  variant = 'default',
  onClick,
}) => {
  const iconBackgrounds = {
    default: 'bg-pharmagreen-50 text-pharmagreen-700 border-pharmagreen-100',
    success: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    warning: 'bg-amber-50 text-amber-700 border-amber-100',
    danger: 'bg-rose-50 text-rose-700 border-rose-100',
  };

  const borderAccents = {
    default: 'border-l-4 border-l-[#0F3D6E]',
    success: 'border-l-4 border-l-emerald-600',
    warning: 'border-l-4 border-l-amber-500',
    danger: 'border-l-4 border-l-rose-600',
  };

  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-sm border border-[#B6C6D8] ${borderAccents[variant]} p-3.5 shadow-card hover:shadow-card-hover transition-all duration-150 ${
        onClick ? 'cursor-pointer hover:bg-[#F8FAFC]' : ''
      }`}
    >
      <div className="flex items-start justify-between">
        <div className="flex flex-col">
          <span className="text-[10px] font-bold text-[#475569] uppercase tracking-wider">{title}</span>
          <span className="text-xl font-bold text-[#0F172A] mt-1 font-mono tabular-nums">{value}</span>
        </div>
        <div
          className={`w-9 h-9 rounded-sm flex items-center justify-center border ${iconBackgrounds[variant]}`}
        >
          {icon}
        </div>
      </div>

      {(trend || subtitle) && (
        <div className="mt-2.5 pt-2 border-t border-slate-200 flex items-center text-[11px] text-brand-muted">
          {trend && (
            <span
              className={`font-semibold mr-1.5 flex items-center gap-0.5 ${
                trend.isPositive ? 'text-emerald-700' : 'text-brand-danger'
              }`}
            >
              {trend.isPositive ? '↑' : '↓'} {trend.value}
            </span>
          )}
          <span className="truncate">{trend?.label || subtitle}</span>
        </div>
      )}
    </div>
  );
};
