import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Bell,
  Search,
  ScanLine,
  CheckCheck,
  Sparkles,
  Layers,
  Clock,
  Package,
  Wifi,
  WifiOff,
  AlertTriangle,
  ShoppingBag,
  FileText,
  MessageCircle,
  LogOut,
} from 'lucide-react';
import { notificationApi } from '../../services/extraApis';
import { useAuth } from '../../context/AuthContext';
import { NotificationItem } from '../../types';
import { buildWhatsAppUrl, getStoredWhatsAppNumber } from '../../utils/whatsappHelper';

interface NavbarProps {
  onOpenMobileMenu: () => void;
  onOpenCommandPalette?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenMobileMenu, onOpenCommandPalette }) => {
  const { user, pharmacy, pharmacyType, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const notifRef = useRef<HTMLDivElement>(null);

  // Online / Offline listener
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Fetch real live notifications
  const fetchNotifications = async () => {
    try {
      const res = await notificationApi.getNotifications();
      if (res) {
        setNotifications(res.notifications || []);
        setUnreadCount(res.unreadCount || 0);
      }
    } catch (err) {
      console.error('Failed to load notifications:', err);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 45000); // 45s refresh
    return () => clearInterval(interval);
  }, []);

  // Click outside to close notification dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/medicines?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationApi.clearAll();
      fetchNotifications();
    } catch (err) {
      console.error(err);
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'OUT_OF_STOCK':
      case 'stock':
        return <Package className="w-4 h-4 text-rose-600" />;
      case 'LOW_STOCK':
        return <AlertTriangle className="w-4 h-4 text-amber-600" />;
      case 'NEAR_EXPIRY':
      case 'EXPIRED':
      case 'expiry':
        return <Clock className="w-4 h-4 text-amber-600" />;
      case 'PENDING_PO':
        return <ShoppingBag className="w-4 h-4 text-blue-600" />;
      case 'PENDING_PRESCRIPTION':
        return <FileText className="w-4 h-4 text-purple-600" />;
      default:
        return <Sparkles className="w-4 h-4 text-pharmagreen-600" />;
    }
  };

  return (
    <header className="h-14 bg-gradient-to-r from-[#0B2A4A] via-[#0F3D6E] to-[#154A82] border-b border-[#082039] sticky top-0 z-40 flex items-center justify-between gap-3 px-3 sm:px-5 text-white shadow-sm">
      {/* Left side: Mobile Hamburger + Brand Logo + Pharmacy Mode */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="lg:hidden p-1.5 rounded-sm text-blue-100 hover:bg-white/15 focus:outline-none shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* MediSync Brand Logo (moved from sidebar to top bar) */}
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="flex items-center gap-2 focus:outline-none group shrink-0"
        >
          <div className="w-8 h-8 rounded-sm overflow-hidden bg-white border border-blue-200 flex items-center justify-center shrink-0">
            <img src="/medisync-logo.png" alt="MediSync" className="w-full h-full object-cover scale-110" />
          </div>
          <div className="hidden sm:flex flex-col text-left leading-tight">
            <span className="text-sm font-extrabold tracking-tight text-white">
              Medi<span className="text-[#5EEAD4]">Sync</span>
              <span className="ml-1.5 text-[9px] font-mono uppercase px-1 py-0.2 rounded-sm bg-[#FCD34D] text-[#0B2A4A] font-bold">
                {pharmacyType}
              </span>
            </span>
            <span className="text-[10px] text-blue-200 truncate max-w-[155px]">
              {user?.pharmacyName || pharmacy?.name || 'Pharmacy ERP'}
            </span>
          </div>
        </button>
      </div>

      {/* Center: Clean Search Bar */}
      <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0 max-w-md mx-2">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <input
          type="text"
          placeholder="Search medicines, salt, batch, barcode..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full h-9 bg-white text-slate-900 text-xs sm:text-[13px] pl-9 pr-16 rounded-sm border border-[#1E4E79] focus:border-amber-300 focus:ring-2 focus:ring-amber-300/40 focus:outline-none transition-all placeholder:text-slate-400"
        />
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="Open Quick Command Palette & Shortcuts (Ctrl+K)"
            className="hidden sm:inline-flex items-center absolute right-1.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-sm bg-slate-100 border border-slate-300 text-[10px] font-mono font-bold text-[#0F3D6E] hover:bg-blue-50 transition-colors"
          >
            Ctrl+K
          </button>
        )}
      </form>

      {/* Right side: Evenly Spaced Actions */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Barcode Scanner Shortcut */}
        <button
          type="button"
          onClick={() => navigate('/scanner')}
          title="Barcode & Strip Scanner (F8)"
          className="hidden md:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-sm border border-white/25 bg-white/10 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
        >
          <ScanLine className="w-3.5 h-3.5 text-[#FCD34D]" />
          <span>Scanner</span>
          <kbd className="text-[9px] font-mono text-[#FCD34D] bg-black/25 px-1 rounded-sm">F8</kbd>
        </button>

        {/* Direct WhatsApp Pharmacy Desk Link */}
        <a
          href={buildWhatsAppUrl(
            getStoredWhatsAppNumber() || user?.phone || '',
            `Hello from ${user?.pharmacyName || pharmacy?.name || 'MediSync Pharmacy'}!`
          )}
          target="_blank"
          rel="noopener noreferrer"
          title="Open Linked WhatsApp Web / Business Desk"
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-sm border border-emerald-300/60 bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">WhatsApp</span>
        </a>

        {/* Notification Bell with Dropdown */}
        <div className="relative shrink-0" ref={notifRef}>
          <button
            type="button"
            onClick={() => setShowNotifications(!showNotifications)}
            aria-label="Notifications"
            className="h-8 w-8 inline-flex items-center justify-center rounded-sm border border-white/20 bg-white/10 text-blue-50 hover:bg-white/20 relative focus:outline-none transition-colors"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 bg-red-600 text-white text-[9px] font-bold rounded-full flex items-center justify-center border border-[#0F3D6E]">
                {unreadCount}
              </span>
            )}
          </button>

          {/* Notification Menu */}
          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-sm shadow-dropdown border border-[#6488B4] overflow-hidden z-50 text-slate-900">
              <div className="p-2.5 border-b border-brand-border flex items-center justify-between bg-[#F1F5F9]">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold text-[#0F3D6E] uppercase tracking-wider">
                    Operational Alerts
                  </h4>
                  {unreadCount > 0 && (
                    <span className="text-[10px] font-bold bg-blue-100 text-[#0F3D6E] px-1.5 py-0.5 rounded-sm">
                      {unreadCount} active
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllRead}
                    className="text-[11px] text-[#1D4ED8] hover:text-[#0F3D6E] font-medium flex items-center gap-1"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Mark all read
                  </button>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
                {notifications.length === 0 ? (
                  <div className="p-8 text-center text-xs text-brand-muted">
                    No active inventory alerts or notifications.
                  </div>
                ) : (
                  notifications.map((notif, idx) => (
                    <div
                      key={notif._id || notif.id || idx}
                      onClick={() => {
                        if (notif.link) {
                          navigate(notif.link);
                          setShowNotifications(false);
                        }
                      }}
                      className={`p-3 text-left flex gap-3 hover:bg-[#EFF6FF] cursor-pointer transition-colors ${
                        !notif.read ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <div className="p-2 rounded-sm bg-white border border-gray-200 shrink-0 self-start mt-0.5">
                        {getNotificationIcon(notif.type)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-1">
                          <p className="text-xs font-bold text-gray-900 truncate">
                            {notif.title}
                          </p>
                          <span className="text-[10px] text-gray-400 shrink-0 whitespace-nowrap">
                            {notif.createdAt ? new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Live'}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-600 mt-0.5 line-clamp-2 leading-relaxed">
                          {notif.message}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="p-2 border-t border-brand-border bg-[#F1F5F9] text-center">
                <button
                  onClick={() => {
                    navigate('/ai-insights');
                    setShowNotifications(false);
                  }}
                  className="text-xs font-semibold text-[#1D4ED8] hover:text-[#0F3D6E]"
                >
                  View Restocking Recommendations →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User Profile, Online Status & Logout (moved from bottom of sidebar) */}
        <div className="hidden lg:flex items-center gap-2.5 pl-3 border-l border-white/20 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/profile')}
            className="flex flex-col items-end leading-tight hover:opacity-90 transition-opacity"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-white max-w-[140px]">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${isOnline ? 'bg-emerald-400' : 'bg-red-400 animate-pulse'}`}
                title={isOnline ? 'Online' : 'Offline Mode'}
              />
              <span className="truncate">{user?.name || 'Dr. Pharmacist'}</span>
            </div>
            <div className="text-[10px] text-[#FCD34D] font-semibold uppercase tracking-wider mt-0.5 flex items-center gap-1">
              {isOnline ? <Wifi className="w-2.5 h-2.5 text-emerald-300" /> : <WifiOff className="w-2.5 h-2.5 text-red-300" />}
              <span>{user?.role || 'Pharmacist'}</span>
            </div>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Logout"
            aria-label="Logout"
            className="h-8 w-8 inline-flex items-center justify-center rounded-sm border border-white/20 bg-white/10 text-blue-100 hover:bg-red-600 hover:border-red-500 hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
export default Navbar;
