import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  LayoutDashboard,
  Pill,
  Boxes,
  ClockAlert,
  ScanLine,
  Receipt,
  ShoppingBag,
  Truck,
  Sparkles,
  BarChart3,
  Settings,
  UserCheck,
  Users,
  FileText,
  PackageCheck,
  Plus,
  Store,
  ArrowRight,
  Keyboard,
  X,
  Wallet,
  MessageCircle,
  Landmark,
  Warehouse,
  FileBarChart2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

interface CommandItem {
  id: string;
  label: string;
  subtitle?: string;
  category: 'Quick Actions' | 'Navigation' | 'Medicines';
  shortcut?: string;
  icon: React.ElementType;
  action: () => void;
}

export const GLOBAL_SHORTCUTS = [
  { key: 'Ctrl + K', label: 'Command Palette & Search' },
  { key: 'F2', label: 'Counter POS Billing' },
  { key: 'F3', label: 'Medicines Catalog' },
  { key: 'F4', label: 'Expiry Radar (FEFO)' },
  { key: 'F6', label: 'Purchase Orders & Bill Import' },
  { key: 'F8', label: 'Barcode & Strip Scanner' },
  { key: 'F9', label: 'Analytics & GST Reports' },
];

export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { medicines } = useApp();
  const { isHospital, isHybrid } = useAuth();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const go = (path: string) => () => {
      navigate(path);
      onClose();
    };

    const quickActions: CommandItem[] = [
      {
        id: 'qa-bill',
        label: 'New POS Sale / Counter Bill',
        subtitle: 'Start fast FEFO checkout with GST & WhatsApp share',
        category: 'Quick Actions',
        shortcut: 'F2',
        icon: Receipt,
        action: go('/billing'),
      },
      {
        id: 'qa-add-med',
        label: 'Add New Medicine',
        subtitle: 'Create drug master or scan blister strip',
        category: 'Quick Actions',
        icon: Plus,
        action: go('/medicines/add'),
      },
      {
        id: 'qa-scan',
        label: 'Scan Barcode / Medicine Strip',
        subtitle: 'Camera & OCR batch/expiry reader',
        category: 'Quick Actions',
        shortcut: 'F8',
        icon: ScanLine,
        action: go('/scanner'),
      },
      {
        id: 'qa-import',
        label: 'Import Distributor PDF / Photo Bill',
        subtitle: 'Auto-extract items using local browser OCR',
        category: 'Quick Actions',
        shortcut: 'F6',
        icon: ShoppingBag,
        action: go('/purchases'),
      },
      {
        id: 'qa-accounts',
        label: 'Accounts & Payment Ledger',
        subtitle: 'Cash, Online (UPI/Card), Khata dues & exact payment times',
        category: 'Quick Actions',
        shortcut: 'F7',
        icon: Wallet,
        action: go('/accounts'),
      },
      {
        id: 'qa-whatsapp',
        label: 'Open Linked WhatsApp Desk',
        subtitle: 'Send receipts, refill reminders & chat with customers',
        category: 'Quick Actions',
        icon: MessageCircle,
        action: () => {
          window.open('https://web.whatsapp.com/', '_blank', 'noopener,noreferrer');
          onClose();
        },
      },
      {
        id: 'qa-digital-card',
        label: 'Open Digital Pharmacy Profile',
        subtitle: 'Share WhatsApp order link & store card',
        category: 'Quick Actions',
        icon: Store,
        action: go('/settings?tab=digital'),
      },
    ];

    const navItems: CommandItem[] = [
      { id: 'nav-dash', label: 'Dashboard', category: 'Navigation', icon: LayoutDashboard, action: go('/dashboard') },
      { id: 'nav-meds', label: 'Medicines Catalog', category: 'Navigation', shortcut: 'F3', icon: Pill, action: go('/medicines') },
      { id: 'nav-inv', label: 'Inventory & Stock Adjustments', category: 'Navigation', icon: Boxes, action: go('/inventory') },
      { id: 'nav-exp', label: 'Expiry Radar (FEFO)', category: 'Navigation', shortcut: 'F4', icon: ClockAlert, action: go('/expiry') },
      { id: 'nav-sup', label: 'Suppliers Directory', category: 'Navigation', icon: Truck, action: go('/suppliers') },
      { id: 'nav-ai', label: 'AI Restock Insights', category: 'Navigation', icon: Sparkles, action: go('/ai-insights') },
      { id: 'nav-ana', label: 'Analytics & GST Reports', category: 'Navigation', shortcut: 'F9', icon: BarChart3, action: go('/analytics') },
      { id: 'nav-fin', label: 'Bank, Vouchers, P&L & Balance Sheet', category: 'Navigation', icon: Landmark, action: go('/finance') },
      { id: 'nav-stk', label: 'Godown, Stock Transfers & Breakage', category: 'Navigation', icon: Warehouse, action: go('/stock-ops') },
      { id: 'nav-rep', label: 'Reports Center & Auto-Indent Requests', category: 'Navigation', icon: FileBarChart2, action: go('/reports-center') },
      { id: 'nav-prof', label: 'My Profile', category: 'Navigation', icon: UserCheck, action: go('/profile') },
      { id: 'nav-set', label: 'Settings & Team', category: 'Navigation', icon: Settings, action: go('/settings') },
    ];

    if (isHospital || isHybrid) {
      navItems.push(
        { id: 'nav-pat', label: 'Patients Directory', category: 'Navigation', icon: Users, action: go('/patients') },
        { id: 'nav-rx', label: 'Prescriptions Queue', category: 'Navigation', icon: FileText, action: go('/prescriptions') },
        { id: 'nav-disp', label: 'Dispensing Queue', category: 'Navigation', icon: PackageCheck, action: go('/dispensing') }
      );
    }

    const q = query.trim().toLowerCase();
    const medMatches: CommandItem[] = q
      ? medicines
          .filter(
            (m) =>
              m.name.toLowerCase().includes(q) ||
              m.genericName.toLowerCase().includes(q) ||
              (m.barcode && m.barcode.toLowerCase().includes(q))
          )
          .slice(0, 6)
          .map((m) => ({
            id: `med-${m._id || m.id}`,
            label: m.name,
            subtitle: `${m.genericName} • Stock: ${m.totalStock} ${m.unit || 'units'}`,
            category: 'Medicines' as const,
            icon: Pill,
            action: go(`/medicines?search=${encodeURIComponent(m.name)}`),
          }))
      : [];

    const combined = [...quickActions, ...navItems, ...medMatches];
    if (!q) return combined;

    return combined.filter(
      (item) =>
        item.category === 'Medicines' ||
        item.label.toLowerCase().includes(q) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(q))
    );
  }, [query, medicines, isHospital, isHybrid, navigate, onClose]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].action();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, items, activeIndex, onClose]);

  if (!isOpen) return null;

  const grouped = (['Quick Actions', 'Medicines', 'Navigation'] as const)
    .map((cat) => ({
      category: cat,
      entries: items.map((item, idx) => ({ item, idx })).filter((x) => x.item.category === cat),
    }))
    .filter((g) => g.entries.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-start justify-center pt-[10vh] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-brand-border overflow-hidden animate-fadeIn"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-brand-border bg-[#FAFCFB]">
          <Search className="w-4 h-4 text-pharmagreen-600 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page, run an action, or search medicines..."
            className="flex-1 bg-transparent text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-gray-500 bg-white border border-gray-200 rounded">
            ESC
          </kbd>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results List */}
        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-3 custom-scrollbar">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-xs text-brand-muted">
              No matching pages, actions, or medicines for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.category}>
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  {group.category}
                </div>
                <div className="space-y-0.5">
                  {group.entries.map(({ item, idx }) => {
                    const Icon = item.icon;
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={item.action}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors ${
                          active
                            ? 'bg-pharmagreen-50 text-pharmagreen-900'
                            : 'text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`p-1.5 rounded-lg border shrink-0 ${
                              active
                                ? 'bg-white border-pharmagreen-200 text-pharmagreen-700'
                                : 'bg-[#F8FAF9] border-gray-200 text-gray-500'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{item.label}</div>
                            {item.subtitle && (
                              <div className="text-[11px] text-brand-muted truncate">
                                {item.subtitle}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.shortcut && (
                            <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-white border border-gray-200 text-gray-600 rounded shadow-2xs">
                              {item.shortcut}
                            </kbd>
                          )}
                          {active && <ArrowRight className="w-3.5 h-3.5 text-pharmagreen-600" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Shortcut Legend */}
        <div className="px-4 py-2.5 border-t border-brand-border bg-[#F8FAF9] flex flex-wrap items-center justify-between gap-2 text-[10px] text-brand-muted">
          <div className="flex items-center gap-1.5">
            <Keyboard className="w-3.5 h-3.5 text-pharmagreen-600" />
            <span>
              TradePlus-style fast keys: <strong className="text-gray-700">F2</strong> Bill •{' '}
              <strong className="text-gray-700">F3</strong> Meds •{' '}
              <strong className="text-gray-700">F4</strong> Expiry •{' '}
              <strong className="text-gray-700">F6</strong> Purchases •{' '}
              <strong className="text-gray-700">F8</strong> Scan •{' '}
              <strong className="text-gray-700">F9</strong> Reports
            </span>
          </div>
          <span className="hidden sm:inline">↑↓ Navigate • Enter Select</span>
        </div>
      </div>
    </div>
  );
};

