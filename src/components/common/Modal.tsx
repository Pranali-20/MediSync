import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl';
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'lg',
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const maxWidthClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '4xl': 'max-w-4xl',
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 sm:p-6 bg-slate-900/45 backdrop-blur-2xs">
      <div
        className={`w-full ${maxWidthClasses[maxWidth]} bg-white rounded-sm shadow-2xl border border-[#6488B4] overflow-hidden transition-all`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Classic ERP Navy Modal Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#0B2A4A] bg-[#0F3D6E] text-white">
          <div>
            <h3 className="text-sm font-bold tracking-wide uppercase">{title}</h3>
            {subtitle && <p className="text-[11px] text-blue-100 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="text-blue-100 hover:text-white hover:bg-white/15 rounded-sm p-1 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="px-5 py-4 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};
