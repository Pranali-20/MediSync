import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  FileText,
  PackageCheck,
  Pill,
  Boxes,
  Receipt,
  Truck,
  ClockAlert,
  BarChart3,
  Sparkles,
  ScanLine,
  Settings,
  UserCheck,
  LogOut,
  X,
  Building2,
  Store,
  Layers,
  ShoppingBag,
  Wallet,
  Landmark,
  Warehouse,
  FileBarChart2,
} from 'lucide-react';
import { Logo } from '../common/Logo';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  label: string;
  path: string;
  icon: React.ElementType;
  badge?: string;
  badgeColor?: string;
  highlight?: boolean;
  shortcut?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const { lowStockCount, expiringSoonCount } = useApp();
  const { logout, user, pharmacyType, isHospital, isRetail, isHybrid } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // Grouped Navigation based on Pharmacy Type
  const getNavGroups = (): { title?: string; items: NavItem[] }[] => {
    const groups: { title?: string; items: NavItem[] }[] = [];

    // 1. Overview
    groups.push({
      items: [{ label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard }],
    });

    // 2. Medicines & Stock
    groups.push({
      title: 'Medicines & Stock',
      items: [
        { label: 'Medicines Catalog', path: '/medicines', icon: Pill, shortcut: 'F3' },
        {
          label: 'Inventory',
          path: '/inventory',
          icon: Boxes,
          badge: lowStockCount > 0 ? `${lowStockCount} low` : undefined,
          badgeColor: 'bg-amber-100 text-amber-800',
        },
        { label: 'Godown & Transfers', path: '/stock-ops', icon: Warehouse },
        {
          label: 'Expiry (FEFO)',
          path: '/expiry',
          icon: ClockAlert,
          badge: expiringSoonCount > 0 ? `${expiringSoonCount}` : undefined,
          badgeColor: 'bg-rose-100 text-rose-800',
          shortcut: 'F4',
        },
        { label: 'Barcode Scanner', path: '/scanner', icon: ScanLine, shortcut: 'F8' },
      ],
    });

    // 3. Sales & Billing
    groups.push({
      title: 'Sales & Accounts',
      items: [
        { label: isHospital ? 'Hospital Billing' : 'Counter POS Bill', path: '/billing', icon: Receipt, shortcut: 'F2' },
        { label: 'Accounts & Payments', path: '/accounts', icon: Wallet, shortcut: 'F7' },
        { label: 'Bank, Vouchers & P&L', path: '/finance', icon: Landmark },
      ],
    });

    // 4. Clinical / Prescriptions (Hospital or Hybrid)
    if (isHospital || isHybrid) {
      groups.push({
        title: 'Prescriptions & Patients',
        items: [
          { label: 'Patients Directory', path: '/patients', icon: Users },
          { label: 'Prescriptions', path: '/prescriptions', icon: FileText },
          { label: 'Dispensing Queue', path: '/dispensing', icon: PackageCheck },
        ],
      });
    }

    // 5. Purchases & Suppliers
    groups.push({
      title: 'Purchases & Restocking',
      items: [
        { label: 'Purchase Orders', path: '/purchases', icon: ShoppingBag, shortcut: 'F6' },
        { label: 'Suppliers Directory', path: '/suppliers', icon: Truck },
      ],
    });

    // 6. AI & Reports
    groups.push({
      title: 'Intelligence & Reports',
      items: [
        {
          label: 'AI Restock Insights',
          path: '/ai-insights',
          icon: Sparkles,
          highlight: true,
        },
        { label: 'Analytics & Reports', path: '/analytics', icon: BarChart3, shortcut: 'F9' },
        { label: 'Full Reports Center', path: '/reports-center', icon: FileBarChart2 },
      ],
    });

    return groups;
  };

  const navGroups = getNavGroups();

  const secondaryNav = [
    { label: 'My Profile', path: '/profile', icon: UserCheck },
    { label: 'Settings & Team', path: '/settings', icon: Settings },
  ];

  const typeConfig = {
    hospital: { label: 'Hospital-Attached', icon: Building2, color: 'text-blue-700 bg-blue-50 border-blue-200' },
    retail: { label: 'Open-Counter / Retail', icon: Store, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    hybrid: { label: 'Hybrid Operations', icon: Layers, color: 'text-purple-700 bg-purple-50 border-purple-200' },
  };

  const currentType = typeConfig[pharmacyType] || typeConfig.retail;
  const TypeIcon = currentType.icon;

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Mobile-only slide-over drawer (Desktop nav moved completely to top bar!) */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-[#F8FAFC] border-r border-[#9FB3C8] flex flex-col justify-between transition-transform duration-200 ease-in-out lg:hidden shadow-2xl ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        {/* Top Header & Logo */}
        <div className="flex flex-col h-full min-h-0">
          <div className="h-14 flex items-center justify-between px-4 bg-white border-b border-[#9FB3C8] shrink-0">
            <Logo size="sm" showTagline={false} onClick={() => navigate('/dashboard')} />
            {onCloseMobile && (
              <button
                onClick={onCloseMobile}
                className="lg:hidden p-1 rounded-sm text-gray-500 hover:bg-gray-100"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Pharmacy Type Indicator */}
          <div className="px-3 py-2 bg-[#E6EDF5] border-b border-[#B6C6D8] shrink-0">
            <div className="text-[11px] font-bold text-[#0F2942] mb-1 truncate">
              {user?.pharmacyName || 'MediSync Workspace'}
            </div>
            <div className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm text-[10px] font-bold uppercase tracking-wide border ${currentType.color}`}>
              <TypeIcon className="w-3 h-3" />
              <span>{currentType.label}</span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="p-2 space-y-2.5 overflow-y-auto flex-1 custom-scrollbar">
            {navGroups.map((group, gIdx) => (
              <div key={gIdx} className="space-y-0.5">
                {group.title && (
                  <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-bold text-[#0F3D6E] uppercase tracking-wider border-b border-[#DCE5F0] mb-1">
                    {group.title}
                  </div>
                )}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      onClick={onCloseMobile}
                      className={({ isActive }) =>
                        `flex items-center justify-between px-2.5 py-1.5 rounded-sm text-[12px] font-medium transition-colors group border-l-2 ${
                          isActive
                            ? 'bg-[#0F3D6E] text-white font-semibold border-[#FCD34D] shadow-2xs'
                            : 'text-slate-700 border-transparent hover:bg-[#DBEAFE] hover:text-[#0F3D6E]'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <div className="flex items-center gap-2">
                            <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#FCD34D]' : 'text-slate-500 group-hover:text-[#0F3D6E]'}`} />
                            <span className="truncate">{item.label}</span>
                          </div>

                          {item.badge && (
                            <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-sm ${isActive ? 'bg-amber-300 text-[#0B2A4A]' : item.badgeColor}`}>
                              {item.badge}
                            </span>
                          )}
                          {item.highlight && !item.badge && (
                            <span className={`text-[9px] font-bold px-1 py-0.2 rounded-sm uppercase tracking-wider ${isActive ? 'bg-white/20 text-white' : 'bg-blue-100 text-[#0F3D6E]'}`}>
                              AI
                            </span>
                          )}
                          {!item.badge && !item.highlight && item.shortcut && (
                            <kbd className={`text-[9px] font-mono font-bold px-1 py-0.2 rounded-sm border ${isActive ? 'bg-white/15 text-[#FCD34D] border-white/20' : 'bg-white text-slate-500 border-slate-300'}`}>
                              {item.shortcut}
                            </kbd>
                          )}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            ))}

            <div className="pt-2 border-t border-[#CBD5E1] space-y-0.5">
              <div className="px-2 pb-0.5 text-[10px] font-bold text-[#0F3D6E] uppercase tracking-wider border-b border-[#DCE5F0] mb-1">
                System
              </div>
              {secondaryNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={onCloseMobile}
                    className={({ isActive }) =>
                      `flex items-center gap-2 px-2.5 py-1.5 rounded-sm text-[12px] font-medium transition-colors group border-l-2 ${
                        isActive
                          ? 'bg-[#0F3D6E] text-white font-semibold border-[#FCD34D]'
                          : 'text-slate-700 border-transparent hover:bg-[#DBEAFE] hover:text-[#0F3D6E]'
                      }`
                    }
                  >
                    <Icon className="w-3.5 h-3.5 opacity-80 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </nav>
        </div>

        {/* Bottom User Card & Logout */}
        <div className="p-2 border-t border-[#9FB3C8] bg-[#E6EDF5]">
          <div className="flex items-center justify-between p-1.5 rounded-sm bg-white border border-[#B6C6D8]">
            <div className="flex items-center gap-2 overflow-hidden">
              <img
                src={user?.avatarUrl || 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?q=80&w=250&auto=format&fit=crop'}
                alt="Pharmacist avatar"
                className="w-7 h-7 rounded-sm object-cover border border-blue-200 shrink-0"
              />
              <div className="truncate">
                <div className="text-[11px] font-bold text-[#0F3D6E] truncate">{user?.name || 'Dr. Pharmacist'}</div>
                <div className="text-[10px] text-brand-muted truncate">{user?.role || 'Chief Pharmacist'}</div>
              </div>
            </div>
            <button
              onClick={handleLogout}
              title="Logout"
              className="p-1 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-sm transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
