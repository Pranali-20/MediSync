import React, { useState, useMemo } from 'react';
import {
  Landmark,
  FileSpreadsheet,
  BookMarked,
  ArrowLeftRight,
  Scale,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Download,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { Card } from '../components/common/Card';
import { StatCard } from '../components/common/StatCard';
import { Button } from '../components/common/Button';
import { downloadCsv } from '../utils/reportExporter';
import {
  CreditDebitNote,
  BankEntry,
  ChartAccount,
  JournalVoucher,
  ERP_STORAGE_KEYS,
  DEFAULT_ACCOUNTS,
  loadErpList,
  saveErpList,
} from '../utils/erpStore';

type FinanceTab = 'notes' | 'bank' | 'accounts' | 'vouchers' | 'statements';

export const FinanceHubPage: React.FC = () => {
  const { medicines, bills, suppliers } = useApp();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<FinanceTab>('notes');

  const [notes, setNotes] = useState<CreditDebitNote[]>(() => loadErpList(ERP_STORAGE_KEYS.NOTES));
  const [bankEntries, setBankEntries] = useState<BankEntry[]>(() => loadErpList(ERP_STORAGE_KEYS.BANK));
  const [accounts, setAccounts] = useState<ChartAccount[]>(() =>
    loadErpList(ERP_STORAGE_KEYS.ACCOUNTS, DEFAULT_ACCOUNTS)
  );
  const [vouchers, setVouchers] = useState<JournalVoucher[]>(() => loadErpList(ERP_STORAGE_KEYS.VOUCHERS));

  // Form states
  const [noteForm, setNoteForm] = useState({
    type: 'CREDIT_NOTE' as CreditDebitNote['type'],
    partyName: '',
    partyType: 'Customer' as CreditDebitNote['partyType'],
    amount: '',
    reason: '',
    invoiceRef: '',
  });

  const [bankForm, setBankForm] = useState({
    bankAccount: 'Primary Bank Account',
    entryType: 'DEPOSIT' as BankEntry['entryType'],
    partyName: '',
    chequeNumber: '',
    amount: '',
    note: '',
  });

  const [accForm, setAccForm] = useState({
    name: '',
    group: 'Creditor' as ChartAccount['group'],
    openingBalance: '',
    phone: '',
    accountNo: '',
  });

  const [voucherForm, setVoucherForm] = useState({
    type: 'CASH_RECEIPT' as JournalVoucher['type'],
    debitAccount: 'Main Cash Counter',
    creditAccount: 'Pharmacy Sales A/C',
    amount: '',
    narration: '',
  });

  // Live financial statement calculations (P&L & Balance Sheet)
  const financials = useMemo(() => {
    const totalSales = bills.reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);
    const totalDiscounts = bills.reduce((sum, b) => sum + Number(b.discountAmount || 0), 0);
    const totalGst = bills.reduce((sum, b) => sum + Number(b.taxAmount || 0), 0);
    const inventoryCost = medicines.reduce(
      (sum, m) => sum + Number(m.totalStock || 0) * Number(m.purchasePrice || 0),
      0
    );
    const inventoryRetail = medicines.reduce(
      (sum, m) => sum + Number(m.totalStock || 0) * Number(m.unitPrice || m.sellingPrice || 0),
      0
    );
    const creditNotesTotal = notes
      .filter((n) => n.type === 'CREDIT_NOTE')
      .reduce((sum, n) => sum + n.amount, 0);
    const debitNotesTotal = notes
      .filter((n) => n.type === 'DEBIT_NOTE')
      .reduce((sum, n) => sum + n.amount, 0);

    const cashReceipts = vouchers
      .filter((v) => v.type === 'CASH_RECEIPT' || v.type === 'CHEQUE_RECEIPT')
      .reduce((sum, v) => sum + v.amount, 0);
    const cashPayments = vouchers
      .filter((v) => v.type === 'CASH_PAYMENT' || v.type === 'CHEQUE_PAYMENT')
      .reduce((sum, v) => sum + v.amount, 0);

    const bankIn = bankEntries
      .filter((b) => !b.bounced && (b.entryType === 'DEPOSIT' || b.entryType === 'CHEQUE_IN' || b.entryType === 'SLIP_BOOK'))
      .reduce((sum, b) => sum + b.amount, 0);
    const bankOut = bankEntries
      .filter((b) => !b.bounced && (b.entryType === 'WITHDRAWAL' || b.entryType === 'CHEQUE_OUT'))
      .reduce((sum, b) => sum + b.amount, 0);
    const bouncedCount = bankEntries.filter((b) => b.bounced).length;
    const unreconciledCount = bankEntries.filter((b) => !b.reconciled && !b.bounced).length;

    let khataDebtors = 0;
    try {
      const khata = JSON.parse(localStorage.getItem('pharmaflow_v2_khata_ledger') || '{}');
      khataDebtors = Object.values(khata).reduce((s: number, k: any) => s + Number(k.balance || 0), 0);
    } catch {
      khataDebtors = 0;
    }

    const estimatedCogs = totalSales * 0.75; // conservative pharma cost ratio if historical batch cost unavailable
    const grossIncome = totalSales - creditNotesTotal + debitNotesTotal;
    const netProfit = grossIncome - estimatedCogs - cashPayments + cashReceipts;

    const totalAssets = inventoryCost + khataDebtors + Math.max(0, bankIn - bankOut) + Math.max(0, cashReceipts - cashPayments);
    const totalLiabilities = totalGst + debitNotesTotal + suppliers.length * 0;
    const equity = totalAssets - totalLiabilities;

    return {
      totalSales,
      totalDiscounts,
      totalGst,
      inventoryCost,
      inventoryRetail,
      creditNotesTotal,
      debitNotesTotal,
      bankBalance: bankIn - bankOut,
      bouncedCount,
      unreconciledCount,
      khataDebtors,
      estimatedCogs,
      grossIncome,
      netProfit,
      totalAssets,
      totalLiabilities,
      equity,
    };
  }, [bills, medicines, notes, vouchers, bankEntries, suppliers]);

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(noteForm.amount);
    if (!noteForm.partyName.trim() || !amt || amt <= 0) return;
    const prefix = noteForm.type === 'CREDIT_NOTE' ? 'CN' : 'DN';
    const next: CreditDebitNote = {
      id: `note-${Date.now()}`,
      noteNumber: `${prefix}-${new Date().getFullYear()}-${String(notes.length + 1).padStart(4, '0')}`,
      type: noteForm.type,
      partyName: noteForm.partyName.trim(),
      partyType: noteForm.partyType,
      date: new Date().toISOString().slice(0, 10),
      amount: amt,
      reason: noteForm.reason.trim() || 'Adjustment',
      invoiceRef: noteForm.invoiceRef.trim(),
    };
    const updated = [next, ...notes];
    setNotes(updated);
    saveErpList(ERP_STORAGE_KEYS.NOTES, updated);
    setNoteForm({ ...noteForm, partyName: '', amount: '', reason: '', invoiceRef: '' });
    showToast('Note Created', `${next.noteNumber} saved for ${next.partyName}.`, 'success');
  };

  const handleAddBankEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(bankForm.amount);
    if (!bankForm.partyName.trim() || !amt || amt <= 0) return;
    const next: BankEntry = {
      id: `bnk-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      bankAccount: bankForm.bankAccount,
      entryType: bankForm.entryType,
      partyName: bankForm.partyName.trim(),
      chequeNumber: bankForm.chequeNumber.trim(),
      amount: amt,
      reconciled: false,
      bounced: false,
      note: bankForm.note.trim(),
    };
    const updated = [next, ...bankEntries];
    setBankEntries(updated);
    saveErpList(ERP_STORAGE_KEYS.BANK, updated);
    setBankForm({ ...bankForm, partyName: '', chequeNumber: '', amount: '', note: '' });
    showToast('Bank Entry Saved', `${next.entryType} of ₹${amt.toFixed(2)} recorded.`, 'success');
  };

  const toggleBankFlag = (id: string, field: 'reconciled' | 'bounced') => {
    const updated = bankEntries.map((b) =>
      b.id === id ? { ...b, [field]: !b[field] } : b
    );
    setBankEntries(updated);
    saveErpList(ERP_STORAGE_KEYS.BANK, updated);
  };

  const handleAddAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accForm.name.trim()) return;
    const next: ChartAccount = {
      id: `acc-${Date.now()}`,
      name: accForm.name.trim(),
      group: accForm.group,
      openingBalance: Number(accForm.openingBalance) || 0,
      phone: accForm.phone.trim(),
      accountNo: accForm.accountNo.trim(),
    };
    const updated = [...accounts, next];
    setAccounts(updated);
    saveErpList(ERP_STORAGE_KEYS.ACCOUNTS, updated);
    setAccForm({ name: '', group: 'Creditor', openingBalance: '', phone: '', accountNo: '' });
    showToast('Account Created', `${next.name} (${next.group}) added to chart of accounts.`, 'success');
  };

  const handleAddVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(voucherForm.amount);
    if (!amt || amt <= 0) return;
    const next: JournalVoucher = {
      id: `vch-${Date.now()}`,
      voucherNumber: `JV-${new Date().getFullYear()}-${String(vouchers.length + 1).padStart(4, '0')}`,
      type: voucherForm.type,
      date: new Date().toISOString().slice(0, 10),
      debitAccount: voucherForm.debitAccount,
      creditAccount: voucherForm.creditAccount,
      amount: amt,
      narration: voucherForm.narration.trim() || voucherForm.type.replace('_', ' '),
    };
    const updated = [next, ...vouchers];
    setVouchers(updated);
    saveErpList(ERP_STORAGE_KEYS.VOUCHERS, updated);
    setVoucherForm({ ...voucherForm, amount: '', narration: '' });
    showToast('Voucher Posted', `${next.voucherNumber} posted for ₹${amt.toFixed(2)}.`, 'success');
  };

  const exportStatementsCsv = () => {
    downloadCsv(
      `medisync-pl-balance-sheet-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Statement', 'Line Item', 'Amount (INR)'],
      [
        ['Profit & Loss', 'Gross Sales Revenue', financials.totalSales.toFixed(2)],
        ['Profit & Loss', 'Less: Credit Notes', financials.creditNotesTotal.toFixed(2)],
        ['Profit & Loss', 'Add: Debit Notes', financials.debitNotesTotal.toFixed(2)],
        ['Profit & Loss', 'Estimated COGS (75%)', financials.estimatedCogs.toFixed(2)],
        ['Profit & Loss', 'Discounts Given', financials.totalDiscounts.toFixed(2)],
        ['Profit & Loss', 'Estimated Net Profit', financials.netProfit.toFixed(2)],
        ['Balance Sheet', 'Asset: Inventory at Cost', financials.inventoryCost.toFixed(2)],
        ['Balance Sheet', 'Asset: Sundry Debtors (Khata)', financials.khataDebtors.toFixed(2)],
        ['Balance Sheet', 'Asset: Bank Balance (Net)', financials.bankBalance.toFixed(2)],
        ['Balance Sheet', 'Liability: GST Payable', financials.totalGst.toFixed(2)],
        ['Balance Sheet', 'Liability: Debit Notes', financials.debitNotesTotal.toFixed(2)],
        ['Balance Sheet', 'Net Capital / Equity', financials.equity.toFixed(2)],
      ]
    );
    showToast('Exported', 'Profit & Loss and Balance Sheet CSV downloaded.', 'success');
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-[#B6C6D8] rounded-sm p-3.5 shadow-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-[#0F3D6E] uppercase tracking-wide flex items-center gap-2">
            <Landmark className="w-5 h-5 text-[#1D4ED8]" />
            04 · Full Accounting, Bank &amp; Financial Statements
          </h1>
          <p className="text-[11px] text-brand-muted mt-0.5">
            Credit/Debit notes, Bank Passbook &amp; Slip Book, Cheque Reconciliation, Bounced Cheque tracking, Chart of Accounts, Journal Vouchers, P&amp;L &amp; Balance Sheet.
          </p>
        </div>
        <Button variant="primary" size="sm" icon={<Download className="w-3.5 h-3.5" />} onClick={exportStatementsCsv}>
          Export P&amp;L &amp; Balance Sheet
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title="Bank Balance (Passbook)"
          value={`₹${financials.bankBalance.toFixed(2)}`}
          subtitle={`${financials.unreconciledCount} unreconciled`}
          icon={<Landmark className="w-5 h-5 text-[#0F3D6E]" />}
        />
        <StatCard
          title="Bounced Cheques"
          value={financials.bouncedCount}
          subtitle="Flagged in bank reconciliation"
          icon={<AlertTriangle className="w-5 h-5 text-rose-600" />}
          variant={financials.bouncedCount > 0 ? 'danger' : 'default'}
        />
        <StatCard
          title="Credit / Debit Notes"
          value={notes.length}
          subtitle={`CN ₹${financials.creditNotesTotal.toFixed(0)} • DN ₹${financials.debitNotesTotal.toFixed(0)}`}
          icon={<FileSpreadsheet className="w-5 h-5 text-[#1D4ED8]" />}
        />
        <StatCard
          title="Est. Net Profit (P&L)"
          value={`₹${financials.netProfit.toFixed(2)}`}
          subtitle={`Assets: ₹${financials.totalAssets.toFixed(0)}`}
          icon={<Scale className="w-5 h-5 text-emerald-700" />}
          variant="success"
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-[#F1F5F9] p-1.5 border border-[#CBD5E1] rounded-sm">
        {[
          { id: 'notes', label: 'Credit / Debit Notes', icon: FileSpreadsheet },
          { id: 'bank', label: 'Bank Passbook, Slip Book & Cheques', icon: Landmark },
          { id: 'accounts', label: 'Creditors, Debtors & Banks', icon: BookMarked },
          { id: 'vouchers', label: 'Cash/Cheque & Journal Vouchers', icon: ArrowLeftRight },
          { id: 'statements', label: 'Profit & Loss / Balance Sheet', icon: Scale },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as FinanceTab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-sm border transition-colors ${
                active
                  ? 'bg-[#0F3D6E] text-white border-[#0B2A4A]'
                  : 'bg-white text-slate-700 border-[#CBD5E1] hover:bg-[#EFF6FF]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CREDIT / DEBIT NOTES */}
      {activeTab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card title="Issue Credit / Debit Note">
            <form onSubmit={handleAddNote} className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={noteForm.type}
                  onChange={(e) => setNoteForm({ ...noteForm, type: e.target.value as any })}
                  className="border border-[#9FB3C8] rounded-sm px-2 py-1.5"
                >
                  <option value="CREDIT_NOTE">Credit Note (Customer)</option>
                  <option value="DEBIT_NOTE">Debit Note (Distributor)</option>
                </select>
                <select
                  value={noteForm.partyType}
                  onChange={(e) => setNoteForm({ ...noteForm, partyType: e.target.value as any })}
                  className="border border-[#9FB3C8] rounded-sm px-2 py-1.5"
                >
                  <option value="Customer">Customer</option>
                  <option value="Distributor">Distributor</option>
                </select>
              </div>
              <input
                type="text"
                required
                placeholder="Party / Customer / Distributor Name *"
                value={noteForm.partyName}
                onChange={(e) => setNoteForm({ ...noteForm, partyName: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  required
                  step="0.01"
                  min="1"
                  placeholder="Amount (₹) *"
                  value={noteForm.amount}
                  onChange={(e) => setNoteForm({ ...noteForm, amount: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2.5 py-1.5 font-mono"
                />
                <input
                  type="text"
                  placeholder="Invoice Ref #"
                  value={noteForm.invoiceRef}
                  onChange={(e) => setNoteForm({ ...noteForm, invoiceRef: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2.5 py-1.5 font-mono"
                />
              </div>
              <input
                type="text"
                placeholder="Reason (Expiry return, rate diff, breakage...)"
                value={noteForm.reason}
                onChange={(e) => setNoteForm({ ...noteForm, reason: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5"
              />
              <Button type="submit" variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} className="w-full">
                Save Note
              </Button>
            </form>
          </Card>

          <Card title={`Issued Notes (${notes.length})`} className="lg:col-span-2" noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
                  <tr>
                    <th className="px-3 py-2">Note #</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Party</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Reason</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2 text-right">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {notes.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-brand-muted">
                        No credit or debit notes issued yet.
                      </td>
                    </tr>
                  ) : (
                    notes.map((n) => (
                      <tr key={n.id} className="hover:bg-[#EFF6FF]">
                        <td className="px-3 py-2 font-mono font-bold text-[#0F3D6E]">{n.noteNumber}</td>
                        <td className="px-3 py-2">
                          <span className={`px-1.5 py-0.5 text-[10px] font-bold rounded-sm ${n.type === 'CREDIT_NOTE' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}`}>
                            {n.type === 'CREDIT_NOTE' ? 'CREDIT' : 'DEBIT'}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-semibold">{n.partyName}</td>
                        <td className="px-3 py-2 font-mono text-slate-600">{n.date}</td>
                        <td className="px-3 py-2 text-slate-700">{n.reason}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold">₹{n.amount.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right">
                          <button
                            onClick={() => {
                              const next = notes.filter((x) => x.id !== n.id);
                              setNotes(next);
                              saveErpList(ERP_STORAGE_KEYS.NOTES, next);
                            }}
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: BANK PASSBOOK, SLIP BOOK & CHEQUE RECONCILIATION */}
      {activeTab === 'bank' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card title="Record Bank / Cheque / Slip Entry">
            <form onSubmit={handleAddBankEntry} className="space-y-2.5 text-xs">
              <select
                value={bankForm.bankAccount}
                onChange={(e) => setBankForm({ ...bankForm, bankAccount: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2 py-1.5"
              >
                <option>Primary Bank Account</option>
                <option>Virtual Collection (UPI/QR)</option>
              </select>
              <select
                value={bankForm.entryType}
                onChange={(e) => setBankForm({ ...bankForm, entryType: e.target.value as any })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2 py-1.5"
              >
                <option value="DEPOSIT">Cash / NEFT Deposit</option>
                <option value="SLIP_BOOK">Bank Slip Book Deposit</option>
                <option value="CHEQUE_IN">Cheque Received</option>
                <option value="CHEQUE_OUT">Cheque Issued</option>
                <option value="WITHDRAWAL">Bank Withdrawal</option>
              </select>
              <input
                type="text"
                required
                placeholder="Party / Account Name *"
                value={bankForm.partyName}
                onChange={(e) => setBankForm({ ...bankForm, partyName: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Cheque / Slip #"
                  value={bankForm.chequeNumber}
                  onChange={(e) => setBankForm({ ...bankForm, chequeNumber: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2.5 py-1.5 font-mono"
                />
                <input
                  type="number"
                  required
                  step="0.01"
                  min="1"
                  placeholder="Amount (₹) *"
                  value={bankForm.amount}
                  onChange={(e) => setBankForm({ ...bankForm, amount: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2.5 py-1.5 font-mono"
                />
              </div>
              <input
                type="text"
                placeholder="Remark / Bank branch"
                value={bankForm.note}
                onChange={(e) => setBankForm({ ...bankForm, note: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5"
              />
              <Button type="submit" variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} className="w-full">
                Add to Passbook
              </Button>
            </form>
          </Card>

          <Card title="Passbook & Cheque Reconciliation" className="lg:col-span-2" noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Party / Ref</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2 text-center">Reconciled</th>
                    <th className="px-3 py-2 text-center">Bounced</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {bankEntries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-8 text-center text-brand-muted">
                        No bank passbook or cheque entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    bankEntries.map((b) => (
                      <tr key={b.id} className={b.bounced ? 'bg-red-50' : 'hover:bg-[#EFF6FF]'}>
                        <td className="px-3 py-2 font-mono">{b.date}</td>
                        <td className="px-3 py-2 text-[10px] font-bold">{b.entryType.replace('_', ' ')}</td>
                        <td className="px-3 py-2">
                          <div className="font-semibold">{b.partyName}</div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {b.bankAccount} {b.chequeNumber ? `• #${b.chequeNumber}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold">₹{b.amount.toFixed(2)}</td>
                        <td className="px-3 py-2 text-center">
                          <button
                            onClick={() => toggleBankFlag(b.id, 'reconciled')}
                            className={`px-2 py-0.5 text-[10px] font-bold rounded-sm border ${
                              b.reconciled ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-white text-slate-600 border-slate-300'
                            }`}
                          >
                            {b.reconciled ? 'Yes' : 'Mark'}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <button
                            onClick={() => toggleBankFlag(b.id, 'bounced')}
                            className={`px-2 py-0.5 text-[10px] font-bold rounded-sm border ${
                              b.bounced ? 'bg-red-600 text-white border-red-700' : 'bg-white text-slate-600 border-slate-300'
                            }`}
                          >
                            {b.bounced ? 'BOUNCED' : 'Flag'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: CHART OF ACCOUNTS */}
      {activeTab === 'accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card title="Define New Account Ledger">
            <form onSubmit={handleAddAccount} className="space-y-2.5 text-xs">
              <input
                type="text"
                required
                placeholder="Account Name *"
                value={accForm.name}
                onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5"
              />
              <select
                value={accForm.group}
                onChange={(e) => setAccForm({ ...accForm, group: e.target.value as any })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2 py-1.5"
              >
                <option value="Creditor">Creditor (Supplier)</option>
                <option value="Debtor">Debtor (Customer)</option>
                <option value="Bank">Bank / Virtual Account</option>
                <option value="Cash">Cash Ledger</option>
                <option value="Expense">Expense</option>
                <option value="Income">Income</option>
              </select>
              <input
                type="number"
                step="0.01"
                placeholder="Opening Balance (₹)"
                value={accForm.openingBalance}
                onChange={(e) => setAccForm({ ...accForm, openingBalance: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5 font-mono"
              />
              <input
                type="text"
                placeholder="Phone or Account Number (optional)"
                value={accForm.accountNo}
                onChange={(e) => setAccForm({ ...accForm, accountNo: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5"
              />
              <Button type="submit" variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} className="w-full">
                Create Account
              </Button>
            </form>
          </Card>

          <Card title={`Chart of Accounts (${accounts.length})`} className="lg:col-span-2" noPadding>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
                <tr>
                  <th className="px-3 py-2">Account Name</th>
                  <th className="px-3 py-2">Group</th>
                  <th className="px-3 py-2">Details</th>
                  <th className="px-3 py-2 text-right">Opening Bal.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {accounts.map((a) => (
                  <tr key={a.id} className="hover:bg-[#EFF6FF]">
                    <td className="px-3 py-2 font-semibold">{a.name}</td>
                    <td className="px-3 py-2">
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 border border-slate-300 rounded-sm">
                        {a.group}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-500 font-mono text-[11px]">{a.accountNo || a.phone || '—'}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">₹{a.openingBalance.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {/* TAB 4: JOURNAL VOUCHERS */}
      {activeTab === 'vouchers' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card title="Post Receipt / Payment / Journal Voucher">
            <form onSubmit={handleAddVoucher} className="space-y-2.5 text-xs">
              <select
                value={voucherForm.type}
                onChange={(e) => setVoucherForm({ ...voucherForm, type: e.target.value as any })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2 py-1.5"
              >
                <option value="CASH_RECEIPT">Cash Receipt</option>
                <option value="CASH_PAYMENT">Cash Payment</option>
                <option value="CHEQUE_RECEIPT">Cheque Receipt</option>
                <option value="CHEQUE_PAYMENT">Cheque Payment</option>
                <option value="JOURNAL">Journal Adjustment Voucher</option>
              </select>
              <select
                value={voucherForm.debitAccount}
                onChange={(e) => setVoucherForm({ ...voucherForm, debitAccount: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2 py-1.5"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.name}>Dr: {a.name}</option>
                ))}
              </select>
              <select
                value={voucherForm.creditAccount}
                onChange={(e) => setVoucherForm({ ...voucherForm, creditAccount: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2 py-1.5"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.name}>Cr: {a.name}</option>
                ))}
              </select>
              <input
                type="number"
                required
                step="0.01"
                min="1"
                placeholder="Amount (₹) *"
                value={voucherForm.amount}
                onChange={(e) => setVoucherForm({ ...voucherForm, amount: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5 font-mono"
              />
              <input
                type="text"
                placeholder="Narration / Note"
                value={voucherForm.narration}
                onChange={(e) => setVoucherForm({ ...voucherForm, narration: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5"
              />
              <Button type="submit" variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} className="w-full">
                Post Voucher
              </Button>
            </form>
          </Card>

          <Card title={`Posted Vouchers (${vouchers.length})`} className="lg:col-span-2" noPadding>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
                <tr>
                  <th className="px-3 py-2">Voucher #</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Dr → Cr</th>
                  <th className="px-3 py-2">Narration</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {vouchers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-brand-muted">
                      No cash/cheque receipts or journal vouchers posted yet.
                    </td>
                  </tr>
                ) : (
                  vouchers.map((v) => (
                    <tr key={v.id} className="hover:bg-[#EFF6FF]">
                      <td className="px-3 py-2 font-mono font-bold text-[#0F3D6E]">{v.voucherNumber}</td>
                      <td className="px-3 py-2 text-[10px] font-bold">{v.type.replace('_', ' ')}</td>
                      <td className="px-3 py-2 text-[11px]">
                        <span className="font-semibold">{v.debitAccount}</span> → {v.creditAccount}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{v.narration}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold">₹{v.amount.toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {/* TAB 5: PROFIT & LOSS + BALANCE SHEET */}
      {activeTab === 'statements' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card title="Profit & Loss Account (Summary)" subtitle="Live figures from sales, credit/debit notes, and vouchers">
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-200">
                <span>Gross Sales Revenue</span>
                <span className="font-mono font-bold">₹{financials.totalSales.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-200 text-rose-700">
                <span>Less: Credit Notes Issued</span>
                <span className="font-mono">-₹{financials.creditNotesTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-200 text-emerald-700">
                <span>Add: Debit Notes (Supplier Claims)</span>
                <span className="font-mono">+₹{financials.debitNotesTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                <span>Estimated Cost of Goods Sold (75%)</span>
                <span className="font-mono">-₹{financials.estimatedCogs.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                <span>Discounts Allowed</span>
                <span className="font-mono">₹{financials.totalDiscounts.toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-2 text-sm font-bold text-[#0F3D6E]">
                <span>Estimated Net Profit</span>
                <span className="font-mono">₹{financials.netProfit.toFixed(2)}</span>
              </div>
            </div>
          </Card>

          <Card title="Balance Sheet (Snapshot)" subtitle="Assets, liabilities & net capital">
            <div className="space-y-2 text-xs">
              <div className="text-[10px] font-bold uppercase text-[#0F3D6E]">Assets</div>
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span>Closing Stock (at Purchase Cost)</span>
                <span className="font-mono font-bold">₹{financials.inventoryCost.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span>Sundry Debtors (Khata Dues)</span>
                <span className="font-mono font-bold">₹{financials.khataDebtors.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span>Bank Balance (Passbook Net)</span>
                <span className="font-mono font-bold">₹{financials.bankBalance.toFixed(2)}</span>
              </div>
              <div className="text-[10px] font-bold uppercase text-[#0F3D6E] pt-2">Liabilities</div>
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span>GST Output Tax</span>
                <span className="font-mono font-bold">₹{financials.totalGst.toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-2 text-sm font-bold text-emerald-800">
                <span>Net Capital / Owner&apos;s Equity</span>
                <span className="font-mono">₹{financials.equity.toFixed(2)}</span>
              </div>
              <div className="pt-2 flex items-center gap-1.5 text-[11px] text-emerald-700 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Balanced snapshot based on recorded transactions &amp; stock.</span>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
export default FinanceHubPage;

