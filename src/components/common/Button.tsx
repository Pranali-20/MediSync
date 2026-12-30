import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost' | 'soft-danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'left',
  loading = false,
  className = '',
  disabled,
  ...props
}) => {
  const baseStyles = 'inline-flex items-center justify-center font-semibold rounded-sm transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed select-none';

  const sizeStyles = {
    sm: 'text-[11px] px-2.5 py-1 gap-1.5',
    md: 'text-xs px-3.5 py-1.5 gap-1.5',
    lg: 'text-sm px-4 py-2 gap-2',
  };

  const variantStyles = {
    primary: 'bg-[#0F3D6E] text-white border border-[#0B2A4A] hover:bg-[#1E40AF] active:bg-[#0B2A4A] focus:ring-blue-500 shadow-2xs',
    secondary: 'bg-[#DBEAFE] text-[#0F3D6E] border border-[#93C5FD] hover:bg-[#BFDBFE] active:bg-[#93C5FD] focus:ring-blue-400',
    outline: 'bg-white text-slate-800 border border-[#9FB3C8] hover:bg-[#EFF6FF] hover:text-[#0F3D6E] hover:border-[#6488B4] active:bg-[#DBEAFE] focus:ring-blue-400',
    danger: 'bg-brand-danger text-white border border-red-700 hover:bg-red-700 active:bg-red-800 focus:ring-red-500 shadow-2xs',
    'soft-danger': 'bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 focus:ring-red-400',
    ghost: 'text-brand-muted hover:text-[#0F3D6E] hover:bg-[#EFF6FF] active:bg-[#DBEAFE] focus:ring-blue-300',
  };

  return (
    <button
      className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-current" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
      ) : (
        icon && iconPosition === 'left' && <span className="shrink-0">{icon}</span>
      )}
      <span>{children}</span>
      {!loading && icon && iconPosition === 'right' && <span className="shrink-0">{icon}</span>}
    </button>
  );
};
