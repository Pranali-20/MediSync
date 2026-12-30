import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  Database,
  Receipt,
  ShoppingBag,
  Boxes,
  BarChart3,
  Keyboard,
  Clock,
  Wifi,
  WifiOff,
  Search,
  LayoutDashboard,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';

interface MenuEntry {
  label: string;
  path: string;
  shortcut?: string;
  badge?: string;
  badgeClass?: string;
}

interface MenuGroup {
  key: string;
  label: string;
  icon: React.ElementType;
  items: MenuEntry[];
}

interface TradePlusMenuBarProps {
  onOpenCommandPalette: () => void;
}

export const TradePlusMenuBar: React.FC<TradePlusMenuBarProps> = ({ onOpenCommandPalette }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isHospital, isHybrid } = useAuth();
  const { lowStockCount, expiringSoonCount } = useApp();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const menus: MenuGroup[] = [
    {
      key: 'master',
      label: 'Master',
      icon: Database,
      items: [
        { label: 'Item / Medicines Master', path: '/medicines', shortcut: 'F3' },
        { label: 'Add New Medicine', path: '/medicines/add' },
        { label: 'Supplier / Distributor Master', path: '/suppliers' },
        ...(isHospital || isHybrid
          ? [{ label: 'Patients Directory', path: '/patients' }]
          : []),
        { label: 'Digital Store Card', path: '/settings?tab=digital' },
      ],
    },
    {
      key: 'sales',
      label: 'Sales',
      icon: Receipt,
      items: [
        { label: 'Counter / Hospital / Inst. Billing', path: '/billing', shortcut: 'F2' },
        { label: 'Accounts & Cash/Online Ledger', path: '/accounts', shortcut: 'F7' },
        { label: 'Notes, Bank, Vouchers & Balance Sheet', path: '/finance' },
        ...(isHospital || isHybrid
          ? [
              { label: 'Prescriptions Queue', path: '/prescriptions' },
              { label: 'Dispensing Queue', path: '/dispensing' },
            ]
          : []),
      ],
    },
    {
      key: 'purchase',
      label: 'Purchase',
      icon: ShoppingBag,
      items: [
        { label: 'Purchase Orders & Bill Import', path: '/purchases', shortcut: 'F6' },
        { label: 'Barcode & Strip Scanner', path: '/scanner', shortcut: 'F8' },
      ],
    },
    {
      key: 'stock',
      label: 'Stock',
      icon: Boxes,
      items: [
        {
          label: 'Inventory & PDF Bill Import',
          path: '/inventory',
          badge: lowStockCount > 0 ? `${lowStockCount} low` : undefined,
          badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
        },
        { label: 'Godown, Transfers & Breakage', path: '/stock-ops' },
        {
          label: 'Expiry & Near-Expiry (FEFO)',
          path: '/expiry',
          shortcut: 'F4',
          badge: expiringSoonCount > 0 ? `${expiringSoonCount}` : undefined,
          badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
        },
        { label: 'AI Restock Suggestions', path: '/ai-insights' },
      ],
    },
    {
      key: 'reports',
      label: 'Reports',
      icon: BarChart3,
      items: [
        { label: 'Analytics & GST CSV Exports', path: '/analytics', shortcut: 'F9' },
        { label: 'Shelf, Profit %, OOS & Master Reports', path: '/reports-center' },
        { label: 'Bank, Vouchers, P&L & Balance Sheet', path: '/finance' },
      ],
    },
    {
      key: 'admin',
      label: 'Admin',
      icon: ShieldCheck,
      items: [
        { label: 'Settings & Operating Mode', path: '/settings' },
        { label: 'Team & Privileges Matrix', path: '/settings?tab=team' },
        { label: 'System Audit Trail', path: '/settings?tab=audit' },
        { label: 'Backup & Restore', path: '/settings?tab=backup' },
        { label: 'Digital Store Card', path: '/settings?tab=digital' },
        { label: 'My Profile', path: '/profile' },
      ],
    },
  ];

  return (
    <nav
      ref={barRef}
      aria-label="Primary ERP menu"
      className="min-h-[40px] bg-[#DCE5F0] border-b border-[#9FB3C8] flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-1 select-none sticky top-14 z-30 shadow-2xs"
    >
      {/* Complete Top ERP Navigation (all former sidebar links live right here!) */}
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            navigate('/dashboard');
          }}
          className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-sm text-xs font-semibold transition-colors border whitespace-nowrap ${
            location.pathname === '/dashboard'
              ? 'bg-[#0F3D6E] text-white border-[#0B2A4A] shadow-2xs'
              : 'text-[#0F2942] border-transparent hover:bg-white/80 hover:border-[#B6C6D8]'
          }`}
        >
          <LayoutDashboard className={`w-3.5 h-3.5 shrink-0 ${location.pathname === '/dashboard' ? 'text-[#FCD34D]' : 'opacity-80'}`} />
          <span>Dashboard</span>
        </button>

        {menus.map((menu) => {
          const Icon = menu.icon;
          const isOpen = openMenu === menu.key;
          const isActiveGroup = menu.items.some((i) => location.pathname === i.path.split('?')[0]);
          const stockAlertCount = menu.key === 'stock' ? lowStockCount + expiringSoonCount : 0;

          return (
            <div key={menu.key} className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu(isOpen ? null : menu.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-sm text-xs font-semibold transition-colors border whitespace-nowrap ${
                  isOpen
                    ? 'bg-[#0F3D6E] text-white border-[#0B2A4A] shadow-2xs'
                    : isActiveGroup
                    ? 'bg-white text-[#0F3D6E] border-[#9FB3C8] shadow-2xs'
                    : 'text-[#0F2942] border-transparent hover:bg-white/80 hover:border-[#B6C6D8]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${isOpen ? 'text-[#FCD34D]' : 'opacity-80'}`} />
                <span>{menu.label}</span>
                {stockAlertCount > 0 && (
                  <span className="px-1 py-0.2 rounded-sm text-[9px] font-bold bg-rose-600 text-white">
                    {stockAlertCount}
                  </span>
                )}
                <ChevronDown className={`w-3 h-3 opacity-75 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>

              {isOpen && (
                <div className="absolute left-0 top-full mt-1 min-w-[265px] bg-white border border-[#6488B4] rounded-sm shadow-xl z-50 py-1">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#0F3D6E] bg-[#F1F5F9] border-b border-slate-200 mb-1">
                    {menu.label} Menu
                  </div>
                  {menu.items.map((item) => {
                    const active = location.pathname === item.path.split('?')[0] && !item.path.includes('?');
                    return (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => {
                          navigate(item.path);
                          setOpenMenu(null);
                        }}
                        className={`w-full flex items-center justify-between gap-4 px-3.5 py-2 text-left text-[12px] transition-colors ${
                          active
                            ? 'bg-[#DBEAFE] text-[#0F3D6E] font-bold'
                            : 'text-slate-800 hover:bg-[#0F3D6E] hover:text-white'
                        }`}
                      >
                        <span className="whitespace-nowrap">{item.label}</span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {item.badge && (
                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-sm border ${item.badgeClass}`}>
                              {item.badge}
                            </span>
                          )}
                          {item.shortcut && (
                            <kbd className="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-slate-100 text-slate-700 border border-slate-300 rounded-sm">
                              {item.shortcut}
                            </kbd>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Right side: 2 Clear Counter Actions (No duplicate clutter) */}
      <div className="hidden md:flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            navigate('/billing');
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-white bg-[#0F3D6E] border border-[#0B2A4A] hover:bg-[#1E40AF] transition-colors rounded-sm whitespace-nowrap"
        >
          <span>New Bill</span>
          <kbd className="text-[9px] font-mono text-[#FCD34D] bg-black/25 px-1 rounded-sm">F2</kbd>
        </button>
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            navigate('/accounts');
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#0F3D6E] bg-white border border-[#9FB3C8] hover:bg-[#EFF6FF] transition-colors rounded-sm whitespace-nowrap"
        >
          <span>Accounts</span>
          <kbd className="text-[9px] font-mono text-slate-600 bg-slate-100 px-1 border border-slate-300 rounded-sm">F7</kbd>
        </button>
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onOpenCommandPalette();
          }}
          className="hidden xl:inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-[#9FB3C8] hover:bg-[#EFF6FF] transition-colors rounded-sm whitespace-nowrap"
        >
          <Search className="w-3 h-3 text-[#0F3D6E]" />
          <span>Find</span>
        </button>
      </div>
    </nav>
  );
};

interface TradePlusFunctionBarProps {
  onOpenCommandPalette: () => void;
}

export const TradePlusFunctionBar: React.FC<TradePlusFunctionBarProps> = ({
  onOpenCommandPalette,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { pharmacyType } = useAuth();
  const [now, setNow] = useState(new Date());
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const keys = [
    { key: 'F2', label: 'Sales Bill', path: '/billing' },
    { key: 'F3', label: 'Items', path: '/medicines' },
    { key: 'F4', label: 'Expiry', path: '/expiry' },
    { key: 'F6', label: 'Purchase', path: '/purchases' },
    { key: 'F7', label: 'Accounts', path: '/accounts' },
    { key: 'F8', label: 'Scanner', path: '/scanner' },
    { key: 'F9', label: 'Reports', path: '/analytics' },
  ];

  return (
    <footer className="fixed bottom-0 left-0 right-0 z-30 h-9 bg-[#0B2A4A] border-t border-[#1E4E79] text-white flex items-center justify-between px-2 sm:px-3 text-[11px] select-none shadow-lg">
      {/* Left: Clickable Function Keys */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        <span className="hidden lg:inline-flex items-center gap-1 text-blue-200 font-semibold pr-1.5 mr-1 border-r border-white/15">
          <Keyboard className="w-3.5 h-3.5" />
          Keys:
        </span>
        {keys.map((k) => {
          const active = location.pathname === k.path;
          return (
            <button
              key={k.key}
              type="button"
              onClick={() => navigate(k.path)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 border text-[11px] transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#2563EB] border-blue-300 text-white font-bold'
                  : 'bg-[#12385E] border-[#2B5882] text-blue-50 hover:bg-[#1E4E79]'
              }`}
            >
              <span className="font-mono font-bold text-[#FCD34D]">{k.key}</span>
              <span>{k.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 border bg-[#12385E] border-[#2B5882] text-blue-50 hover:bg-[#1E4E79] whitespace-nowrap"
        >
          <span className="font-mono font-bold text-[#FCD34D]">Ctrl+K</span>
          <span>Find</span>
        </button>
      </div>

      {/* Right: ERP Status Strip */}
      <div className="hidden md:flex items-center gap-3 pl-2 shrink-0 text-[10px] font-mono text-blue-100">
        <span className="px-1.5 py-0.5 bg-[#12385E] border border-[#2B5882] uppercase font-bold text-white">
          Mode: {pharmacyType}
        </span>
        <span className={`inline-flex items-center gap-1 ${isOnline ? 'text-emerald-300' : 'text-red-300'}`}>
          {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          {isOnline ? 'ONLINE' : 'OFFLINE'}
        </span>
        <span className="inline-flex items-center gap-1 text-blue-100">
          <Clock className="w-3 h-3 text-[#FCD34D]" />
          {now.toLocaleDateString('en-IN')} {now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </span>
      </div>
    </footer>
  );
};

