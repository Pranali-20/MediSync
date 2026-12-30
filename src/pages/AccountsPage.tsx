import React, { useState, useEffect, useMemo } from 'react';
import {
  Wallet,
  Banknote,
  Smartphone,
  CreditCard,
  BookOpen,
  Receipt,
  Search,
  Download,
  MessageCircle,
  Clock,
  CheckCircle2,
  RefreshCw,
  IndianRupee,
  ExternalLink,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { billingApi } from '../services/billingApi';
import { Bill } from '../types';
import { Card } from '../components/common/Card';
import { StatCard } from '../components/common/StatCard';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { downloadCsv, exportSalesGstCsv } from '../utils/reportExporter';
import {
  buildReceiptWhatsAppUrl,
  buildPaymentConfirmationUrl,
  buildKhataReminderUrl,
  getStoredWhatsAppNumber,
  setStoredWhatsAppNumber,
  buildWhatsAppUrl,
} from '../utils/whatsappHelper';

type AccountTab = 'all' | 'cash' | 'online' | 'khata' | 'sales';
type DateRange = 'today' | '7d' | 'month' | 'all';

interface SettlementRecord {
  id: string;
  customerName: string;
  customerPhone: string;
  amount: number;
  method: 'Cash' | 'UPI' | 'Card';
  paidAt: string;
  note?: string;
}

const SETTLEMENTS_KEY = 'medisync_payment_settlements';
const KHATA_KEY = 'pharmaflow_v2_khata_ledger';

const ONLINE_METHODS = new Set(['UPI', 'Card', 'Insurance', 'Online']);

export const AccountsPage: React.FC = () => {
  const { user } = useAuth();
  const { bills: localBills } = useApp();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<AccountTab>('all');
  const [dateRange, setDateRange] = useState<DateRange>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [apiBills, setApiBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);

  // Store WhatsApp quick-link number
  const [waNumber, setWaNumber] = useState<string>(() => getStoredWhatsAppNumber() || user?.phone || '');
  const [showWaModal, setShowWaModal] = useState(false);

  // Khata ledger + settlements
  const [khataLedger, setKhataLedger] = useState<Record<string, { name: string; phone: string; balance: number }>>(() => {
    try {
      const saved = localStorage.getItem(KHATA_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [settlements, setSettlements] = useState<SettlementRecord[]>(() => {
    try {
      const saved = localStorage.getItem(SETTLEMENTS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Record Khata payment modal
  const [settleTarget, setSettleTarget] = useState<{ name: string; phone: string; balance: number } | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState<'Cash' | 'UPI' | 'Card'>('Cash');
  const [settleNote, setSettleNote] = useState('');

  const pharmacyName = user?.pharmacyName || 'MediSync Pharmacy';

  const fetchSales = async () => {
    setLoading(true);
    try {
      const res = await billingApi.getSales({ limit: 500 });
      const fetched = res?.data?.sales || res?.sales || [];
      setApiBills(fetched);
    } catch {
      setApiBills([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSales();
  }, []);

  // Merge backend bills + local offline bills without duplicates
  const allBills = useMemo<Bill[]>(() => {
    const seen = new Set<string>();
    const combined: Bill[] = [];
    [...apiBills, ...localBills].forEach((b) => {
      const key = String(b._id || b.id || b.invoiceNumber);
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(b);
      }
    });
    return combined.sort(
      (a, b) =>
        new Date(b.createdAt || b.date || 0).getTime() -
        new Date(a.createdAt || a.date || 0).getTime()
    );
  }, [apiBills, localBills]);

  // Unified payment entries (Sales + Khata settlements)
  const unifiedPayments = useMemo(() => {
    const billEntries = allBills.map((b) => {
      const paidAt = new Date(b.createdAt || b.date || Date.now());
      const pm = b.paymentMethod || 'Cash';
      const bucket: 'cash' | 'online' | 'khata' =
        pm === 'Cash'
          ? 'cash'
          : ONLINE_METHODS.has(pm)
          ? 'online'
          : 'khata';

      return {
        id: String(b._id || b.id || b.invoiceNumber),
        type: 'SALE' as const,
        reference: b.invoiceNumber,
        customerName: b.customerName || 'Walk-in Customer',
        customerPhone: b.customerPhone || '',
        doctorName: b.doctorName || '',
        method: pm,
        bucket,
        amount: Number(b.totalAmount || 0),
        taxAmount: Number(b.taxAmount || 0),
        paidAt,
        status: b.status || 'COMPLETED',
        rawBill: b,
      };
    });

    const settleEntries = settlements.map((s) => {
      const paidAt = new Date(s.paidAt);
      const bucket: 'cash' | 'online' = s.method === 'Cash' ? 'cash' : 'online';
      return {
        id: s.id,
        type: 'SETTLEMENT' as const,
        reference: s.note ? `KHATA-${s.id.slice(-4)}` : 'KHATA-PAY',
        customerName: s.customerName,
        customerPhone: s.customerPhone,
        doctorName: '',
        method: s.method,
        bucket,
        amount: Number(s.amount || 0),
        taxAmount: 0,
        paidAt,
        status: 'SETTLED',
        rawBill: undefined as Bill | undefined,
      };
    });

    return [...settleEntries, ...billEntries].sort(
      (a, b) => b.paidAt.getTime() - a.paidAt.getTime()
    );
  }, [allBills, settlements]);

  // Filter by date range + search query
  const dateFilteredPayments = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sevenDaysAgo = startOfToday - 6 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    const q = searchQuery.trim().toLowerCase();

    return unifiedPayments.filter((p) => {
      const t = p.paidAt.getTime();
      if (dateRange === 'today' && t < startOfToday) return false;
      if (dateRange === '7d' && t < sevenDaysAgo) return false;
      if (dateRange === 'month' && t < startOfMonth) return false;

      if (!q) return true;
      return (
        p.customerName.toLowerCase().includes(q) ||
        p.customerPhone.toLowerCase().includes(q) ||
        p.reference.toLowerCase().includes(q) ||
        p.method.toLowerCase().includes(q) ||
        p.doctorName.toLowerCase().includes(q)
      );
    });
  }, [unifiedPayments, dateRange, searchQuery]);

  // Summary totals across the active date range
  const totals = useMemo(() => {
    let cash = 0;
    let cashCount = 0;
    let online = 0;
    let onlineCount = 0;
    let credit = 0;
    let creditCount = 0;
    let upi = 0;
    let card = 0;
    let gst = 0;

    dateFilteredPayments.forEach((p) => {
      if (p.bucket === 'cash') {
        cash += p.amount;
        cashCount += 1;
      } else if (p.bucket === 'online') {
        online += p.amount;
        onlineCount += 1;
        if (p.method === 'UPI') upi += p.amount;
        else card += p.amount;
      } else {
        credit += p.amount;
        creditCount += 1;
      }
      gst += p.taxAmount;
    });

    const khataPendingTotal = Object.values(khataLedger).reduce(
      (sum, entry) => sum + Number(entry.balance || 0),
      0
    );

    return {
      cash,
      cashCount,
      online,
      onlineCount,
      upi,
      card,
      credit,
      creditCount,
      collected: cash + online,
      gst,
      khataPendingTotal,
    };
  }, [dateFilteredPayments, khataLedger]);

  // Rows displayed for current tab
  const visiblePayments = useMemo(() => {
    if (activeTab === 'cash') return dateFilteredPayments.filter((p) => p.bucket === 'cash');
    if (activeTab === 'online') return dateFilteredPayments.filter((p) => p.bucket === 'online');
    return dateFilteredPayments;
  }, [dateFilteredPayments, activeTab]);

  const khataEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return Object.values(khataLedger)
      .filter((k) => k.balance > 0)
      .filter((k) => !q || k.name.toLowerCase().includes(q) || k.phone.toLowerCase().includes(q))
      .sort((a, b) => b.balance - a.balance);
  }, [khataLedger, searchQuery]);

  const handleSettleKhata = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    const amt = Number(settleAmount);
    if (!amt || amt <= 0) {
      showToast('Invalid Amount', 'Enter a valid payment amount greater than 0.', 'warning');
      return;
    }

    const paidAt = new Date();
    const record: SettlementRecord = {
      id: `stl-${Date.now()}`,
      customerName: settleTarget.name,
      customerPhone: settleTarget.phone,
      amount: amt,
      method: settleMethod,
      paidAt: paidAt.toISOString(),
      note: settleNote.trim(),
    };

    const nextSettlements = [record, ...settlements];
    setSettlements(nextSettlements);
    localStorage.setItem(SETTLEMENTS_KEY, JSON.stringify(nextSettlements));

    const nextLedger = { ...khataLedger };
    const key = settleTarget.phone;
    if (nextLedger[key]) {
      const remaining = Math.max(0, Number((nextLedger[key].balance - amt).toFixed(2)));
      nextLedger[key] = { ...nextLedger[key], balance: remaining };
      setKhataLedger(nextLedger);
      localStorage.setItem(KHATA_KEY, JSON.stringify(nextLedger));
    }

    showToast(
      'Payment Recorded',
      `₹${amt.toFixed(2)} received via ${settleMethod} from ${settleTarget.name} at ${paidAt.toLocaleTimeString('en-IN')}.`,
      'success'
    );

    setSettleTarget(null);
    setSettleAmount('');
    setSettleNote('');
  };

  const handleExportCurrent = () => {
    if (activeTab === 'sales') {
      if (allBills.length === 0) {
        showToast('No Sales', 'No invoices available to export.', 'warning');
        return;
      }
      exportSalesGstCsv(allBills, 'medisync-sales-register');
      showToast('Exported', 'Sales Register CSV downloaded.', 'success');
      return;
    }

    if (activeTab === 'khata') {
      if (khataEntries.length === 0) {
        showToast('No Khata Dues', 'No pending credit accounts to export.', 'warning');
        return;
      }
      downloadCsv(
        `medisync-khata-accounts-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Customer Name', 'Phone', 'Pending Balance (INR)'],
        khataEntries.map((k) => [k.name, k.phone, k.balance.toFixed(2)])
      );
      showToast('Exported', 'Khata Accounts CSV downloaded.', 'success');
      return;
    }

    if (visiblePayments.length === 0) {
      showToast('No Payments', 'No payment entries to export for this filter.', 'warning');
      return;
    }

    downloadCsv(
      `medisync-${activeTab}-payments-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Type', 'Reference', 'Customer', 'Phone', 'Doctor', 'Date', 'Exact Time', 'Payment Mode', 'Amount (INR)', 'Status'],
      visiblePayments.map((p) => [
        p.type,
        p.reference,
        p.customerName,
        p.customerPhone,
        p.doctorName,
        p.paidAt.toLocaleDateString('en-IN'),
        p.paidAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        p.method,
        p.amount.toFixed(2),
        p.status,
      ])
    );
    showToast('Exported', `${activeTab.toUpperCase()} payment ledger CSV downloaded.`, 'success');
  };

  const handleSaveWhatsApp = (e: React.FormEvent) => {
    e.preventDefault();
    setStoredWhatsAppNumber(waNumber);
    showToast('WhatsApp Linked', `Store WhatsApp number saved: ${waNumber || 'cleared'}.`, 'success');
    setShowWaModal(false);
  };

  const openStoreWhatsApp = () => {
    const num = getStoredWhatsAppNumber() || waNumber || user?.phone || '';
    const url = buildWhatsAppUrl(
      num,
      `Hello from ${pharmacyName}! MediSync WhatsApp desk is active for bills, refills, and inquiries.`
    );
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-4">
      {/* Classic ERP Header Strip */}
      <div className="bg-white border border-[#B6C6D8] rounded-sm p-3.5 shadow-card flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-[#0F3D6E] flex items-center gap-2 uppercase tracking-wide">
            <Wallet className="w-5 h-5 text-[#1D4ED8]" />
            Sales, Accounts &amp; Payment Ledger
          </h1>
          <p className="text-[11px] text-brand-muted mt-0.5">
            Track every customer&apos;s exact payment time, Cash vs Online collections (UPI / Card / Insurance), Credit (Khata), and WhatsApp receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={<MessageCircle className="w-3.5 h-3.5 text-emerald-600" />}
            onClick={() => setShowWaModal(true)}
            className="border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
          >
            {waNumber ? `WhatsApp: ${waNumber}` : 'Link WhatsApp'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
            onClick={fetchSales}
          >
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Download className="w-3.5 h-3.5" />}
            onClick={handleExportCurrent}
          >
            Export CSV
          </Button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title="Total Collected (Cash + Online)"
          value={`₹${totals.collected.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          subtitle={`${totals.cashCount + totals.onlineCount} paid transactions • GST ₹${totals.gst.toFixed(2)}`}
          icon={<IndianRupee className="w-5 h-5 text-[#0F3D6E]" />}
          variant="default"
        />
        <StatCard
          title="Cash Payments"
          value={`₹${totals.cash.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          subtitle={`${totals.cashCount} cash bill(s) in drawer`}
          icon={<Banknote className="w-5 h-5 text-emerald-700" />}
          variant="success"
          onClick={() => setActiveTab('cash')}
        />
        <StatCard
          title="Online Payments (UPI / Card)"
          value={`₹${totals.online.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          subtitle={`UPI ₹${totals.upi.toFixed(0)} • Card/Ins ₹${totals.card.toFixed(0)} (${totals.onlineCount})`}
          icon={<Smartphone className="w-5 h-5 text-[#1D4ED8]" />}
          variant="default"
          onClick={() => setActiveTab('online')}
        />
        <StatCard
          title="Credit / Khata Dues"
          value={`₹${totals.khataPendingTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          subtitle={`${khataEntries.length} pending customer account(s)`}
          icon={<BookOpen className="w-5 h-5 text-amber-700" />}
          variant="warning"
          onClick={() => setActiveTab('khata')}
        />
      </div>

      {/* ERP Tabs + Date & Search Controls */}
      <div className="bg-white border border-[#B6C6D8] rounded-sm shadow-card overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 px-3 py-2 bg-[#F1F5F9] border-b border-[#CBD5E1]">
          {/* Section Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'all', label: 'All Payments (Day Book)', icon: Wallet, count: dateFilteredPayments.length },
              { id: 'cash', label: 'Cash Payments', icon: Banknote, count: totals.cashCount },
              { id: 'online', label: 'Online Payments', icon: CreditCard, count: totals.onlineCount },
              { id: 'khata', label: 'Khata Accounts', icon: BookOpen, count: khataEntries.length },
              { id: 'sales', label: 'Sales Register', icon: Receipt, count: allBills.length },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as AccountTab)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold border rounded-sm whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#0F3D6E] text-white border-[#0B2A4A]'
                      : 'bg-white text-slate-700 border-[#CBD5E1] hover:bg-[#EFF6FF] hover:text-[#0F3D6E]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-sm text-[10px] font-mono ${
                      active ? 'bg-white/20 text-[#FCD34D]' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Date Range + Search */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-white border border-[#9FB3C8] rounded-sm p-0.5 text-[11px]">
              {[
                { id: 'today', label: 'Today' },
                { id: '7d', label: '7 Days' },
                { id: 'month', label: 'Month' },
                { id: 'all', label: 'All' },
              ].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setDateRange(r.id as DateRange)}
                  className={`px-2 py-0.5 font-semibold rounded-sm transition-colors ${
                    dateRange === r.id ? 'bg-[#0F3D6E] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Customer, phone, invoice..."
                className="w-full bg-white border border-[#9FB3C8] rounded-sm pl-8 pr-2.5 py-1 text-[11px] focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>
        </div>

        {/* PAYMENT LEDGER (All / Cash / Online) */}
        {(activeTab === 'all' || activeTab === 'cash' || activeTab === 'online') && (
          <div className="overflow-x-auto">
            {visiblePayments.length === 0 ? (
              <div className="py-12 text-center text-xs text-brand-muted">
                No {activeTab === 'all' ? '' : activeTab + ' '}payments found for the selected period. Complete a bill in <strong>Counter POS (F2)</strong> to see live timestamped entries.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold uppercase text-[10px] tracking-wider border-b border-[#9FB3C8]">
                  <tr>
                    <th className="px-3 py-2.5">Ref / Invoice</th>
                    <th className="px-3 py-2.5">Customer &amp; Phone</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Paid At (Exact Time)</th>
                    <th className="px-3 py-2.5">Mode</th>
                    <th className="px-3 py-2.5 text-right">Amount (₹)</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">WhatsApp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {visiblePayments.map((p) => {
                    const waUrl =
                      p.rawBill
                        ? buildReceiptWhatsAppUrl(p.rawBill, pharmacyName)
                        : buildPaymentConfirmationUrl(
                            p.customerName,
                            p.customerPhone,
                            p.amount,
                            p.method,
                            p.paidAt,
                            pharmacyName,
                            p.reference
                          );

                    const modeBadge =
                      p.bucket === 'cash'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : p.bucket === 'online'
                        ? 'bg-blue-100 text-blue-800 border-blue-300'
                        : 'bg-amber-100 text-amber-800 border-amber-300';

                    return (
                      <tr key={p.id} className="hover:bg-[#EFF6FF] transition-colors">
                        <td className="px-3 py-2 font-mono font-bold text-[#0F3D6E]">
                          {p.reference}
                          {p.type === 'SETTLEMENT' && (
                            <span className="ml-1.5 text-[9px] px-1 py-0.2 bg-purple-100 text-purple-800 rounded-sm font-sans font-bold">
                              KHATA PAID
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <User className="w-3 h-3 text-slate-400" />
                            <span>{p.customerName}</span>
                          </div>
                          {p.customerPhone && (
                            <div className="text-[10px] font-mono text-slate-500 pl-4">{p.customerPhone}</div>
                          )}
                          {p.doctorName && (
                            <div className="text-[10px] text-blue-700 font-semibold pl-4">Dr. {p.doctorName}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700">
                          {p.paidAt.toLocaleDateString('en-IN')}
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-slate-900">
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded-sm">
                            <Clock className="w-3 h-3 text-[#1D4ED8]" />
                            {p.paidAt.toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-bold border rounded-sm ${modeBadge}`}>
                            {p.method}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900 text-[13px]">
                          ₹{p.amount.toFixed(2)}
                        </td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" />
                            {p.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold rounded-sm bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                          >
                            <MessageCircle className="w-3 h-3" />
                            Send Receipt
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* KHATA / CREDIT ACCOUNTS TAB */}
        {activeTab === 'khata' && (
          <div className="overflow-x-auto">
            {khataEntries.length === 0 ? (
              <div className="py-12 text-center text-xs text-brand-muted">
                No pending Credit / Khata balances. Credit sales from POS appear here automatically.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold uppercase text-[10px] tracking-wider border-b border-[#9FB3C8]">
                  <tr>
                    <th className="px-3 py-2.5">Customer Name</th>
                    <th className="px-3 py-2.5">Phone Number</th>
                    <th className="px-3 py-2.5 text-right">Pending Due (₹)</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {khataEntries.map((k) => (
                    <tr key={k.phone} className="hover:bg-[#EFF6FF]">
                      <td className="px-3 py-2.5 font-bold text-slate-900">{k.name}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-600">{k.phone}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-amber-800 text-[13px]">
                        ₹{k.balance.toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={buildKhataReminderUrl(k.name, k.phone, k.balance, pharmacyName)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-sm bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            WhatsApp Reminder
                          </a>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setSettleTarget(k);
                              setSettleAmount(String(k.balance.toFixed(2)));
                              setSettleMethod('Cash');
                              setSettleNote('');
                            }}
                          >
                            Record Payment
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* SALES REGISTER TAB */}
        {activeTab === 'sales' && (
          <div className="overflow-x-auto">
            {allBills.length === 0 ? (
              <div className="py-12 text-center text-xs text-brand-muted">
                No sales invoices recorded yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold uppercase text-[10px] tracking-wider border-b border-[#9FB3C8]">
                  <tr>
                    <th className="px-3 py-2.5">Invoice #</th>
                    <th className="px-3 py-2.5">Date &amp; Time</th>
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">Items</th>
                    <th className="px-3 py-2.5 text-right">Subtotal</th>
                    <th className="px-3 py-2.5 text-right">Disc.</th>
                    <th className="px-3 py-2.5 text-right">GST</th>
                    <th className="px-3 py-2.5 text-right">Net Total</th>
                    <th className="px-3 py-2.5">Mode</th>
                    <th className="px-3 py-2.5 text-right">WhatsApp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {allBills.map((b) => {
                    const dt = new Date(b.createdAt || b.date || Date.now());
                    return (
                      <tr key={b._id || b.id || b.invoiceNumber} className="hover:bg-[#EFF6FF]">
                        <td className="px-3 py-2 font-mono font-bold text-[#0F3D6E]">{b.invoiceNumber}</td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                          {dt.toLocaleDateString('en-IN')} • {dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {b.customerName}
                          {b.customerPhone && <span className="block text-[10px] font-mono text-slate-500">{b.customerPhone}</span>}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{b.items?.length || 0} item(s)</td>
                        <td className="px-3 py-2 text-right font-mono">₹{Number(b.subtotal || 0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-mono text-rose-700">
                          {Number(b.discountAmount || 0) > 0 ? `-₹${Number(b.discountAmount).toFixed(2)}` : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-blue-800">₹{Number(b.taxAmount || 0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">₹{Number(b.totalAmount || 0).toFixed(2)}</td>
                        <td className="px-3 py-2">
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 border border-slate-300 rounded-sm">
                            {b.paymentMethod}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <a
                            href={buildReceiptWhatsAppUrl(b, pharmacyName)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold rounded-sm bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            <MessageCircle className="w-3 h-3" />
                            Send
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* WhatsApp Integration Info Card */}
      <Card
        title="WhatsApp Pharmacy Integration"
        subtitle="Direct one-click WhatsApp Web / Business links for receipts, payment confirmations, and refill reminders."
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-slate-700 space-y-1">
            <p>
              <strong>Connected Store WhatsApp:</strong>{' '}
              <span className="font-mono font-bold text-[#0F3D6E]">
                {waNumber || 'Not configured yet'}
              </span>
            </p>
            <p className="text-[11px] text-brand-muted">
              Uses official <code className="bg-slate-100 px-1 rounded-sm">wa.me</code> links so you can message customers right away with zero API keys.
              (Fully automated background messaging requires linking Meta&apos;s WhatsApp Business Cloud API.)
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={() => setShowWaModal(true)}>
              Configure Number
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<ExternalLink className="w-3.5 h-3.5" />}
              onClick={openStoreWhatsApp}
              className="bg-emerald-600 border-emerald-700 hover:bg-emerald-700"
            >
              Open WhatsApp Desk
            </Button>
          </div>
        </div>
      </Card>

      {/* SETTLE KHATA MODAL */}
      <Modal
        isOpen={!!settleTarget}
        onClose={() => setSettleTarget(null)}
        title="Record Customer Payment"
        subtitle={settleTarget ? `${settleTarget.name} (${settleTarget.phone}) — Pending: ₹${settleTarget.balance.toFixed(2)}` : ''}
        maxWidth="md"
      >
        <form onSubmit={handleSettleKhata} className="space-y-3 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Amount Received (₹) *</label>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={settleAmount}
              onChange={(e) => setSettleAmount(e.target.value)}
              className="w-full border border-[#9FB3C8] rounded-sm px-3 py-1.5 font-mono font-bold focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Payment Mode *</label>
            <select
              value={settleMethod}
              onChange={(e) => setSettleMethod(e.target.value as 'Cash' | 'UPI' | 'Card')}
              className="w-full border border-[#9FB3C8] rounded-sm px-3 py-1.5 focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="Cash">Cash Payment</option>
              <option value="UPI">Online — UPI / QR</option>
              <option value="Card">Online — Card</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Note / Reference (optional)</label>
            <input
              type="text"
              value={settleNote}
              onChange={(e) => setSettleNote(e.target.value)}
              placeholder="e.g. UPI Ref #123456"
              className="w-full border border-[#9FB3C8] rounded-sm px-3 py-1.5 focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setSettleTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Save &amp; Timestamp Payment
            </Button>
          </div>
        </form>
      </Modal>

      {/* CONFIGURE WHATSAPP MODAL */}
      <Modal
        isOpen={showWaModal}
        onClose={() => setShowWaModal(false)}
        title="Link Store WhatsApp"
        subtitle="Connect your pharmacy's WhatsApp Business / mobile number for direct order & receipt sharing."
        maxWidth="md"
      >
        <form onSubmit={handleSaveWhatsApp} className="space-y-3 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              WhatsApp Number (with country code or 10-digit Indian number)
            </label>
            <input
              type="text"
              value={waNumber}
              onChange={(e) => setWaNumber(e.target.value)}
              placeholder="e.g. 9876543210 or 919876543210"
              className="w-full border border-[#9FB3C8] rounded-sm px-3 py-2 font-mono focus:outline-none focus:border-emerald-600"
            />
          </div>
          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-sm text-[11px] text-emerald-900">
            Once saved, clicking the <strong>WhatsApp</strong> button anywhere in MediSync (Header, Accounts, Sales History, Digital Store Card) opens WhatsApp Web/App with your pre-filled receipt or reminder.
          </div>
          <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowWaModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" className="bg-emerald-600 border-emerald-700 hover:bg-emerald-700">
              Save WhatsApp Number
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
export default AccountsPage;

