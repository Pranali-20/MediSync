import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { CommandPalette } from './CommandPalette';
import { TradePlusMenuBar, TradePlusFunctionBar } from './TradePlusBar';

export const AppLayout: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const navigate = useNavigate();

  // Global TradePlus-style single-key counter shortcuts + Ctrl+K Command Palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K / Cmd+K opens Command Palette anywhere
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }

      // Skip function keys only if user holds Ctrl/Alt/Meta (allow F-keys even from inputs for fast counter use)
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const routeMap: Record<string, string> = {
        F2: '/billing',
        F3: '/medicines',
        F4: '/expiry',
        F6: '/purchases',
        F7: '/accounts',
        F8: '/scanner',
        F9: '/analytics',
      };

      const target = routeMap[e.key];
      if (target) {
        e.preventDefault();
        setCommandOpen(false);
        navigate(target);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  return (
    <div className="min-h-screen bg-[#E9EEF4] flex flex-col">
      {/* Mobile-only slide-over drawer (all desktop navigation lives at the top!) */}
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Full-Width ERP Workspace (no permanent left sidebar) */}
      <div className="flex-1 flex flex-col min-w-0 pb-11">
        {/* Top Navy Header: Logo, Search, Scanner, WhatsApp, Alerts, User & Logout */}
        <Navbar
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenCommandPalette={() => setCommandOpen(true)}
        />

        {/* Full Top Navigation Bar: Dashboard | Master | Sales | Purchase | Stock | Reports | Admin */}
        <TradePlusMenuBar onOpenCommandPalette={() => setCommandOpen(true)} />

        {/* Full-Width High-Density ERP Workspace */}
        <main className="flex-1 p-3 sm:p-4 lg:p-5 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Fixed Bottom Function-Key Status Ribbon */}
      <TradePlusFunctionBar onOpenCommandPalette={() => setCommandOpen(true)} />

      {/* Global Command Palette & Quick Jump (Ctrl+K) */}
      <CommandPalette
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
      />
    </div>
  );
};
