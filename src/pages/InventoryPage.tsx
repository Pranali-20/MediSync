import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Boxes,
  AlertTriangle,
  PackageX,
  ClockAlert,
  Search,
  Filter,
  Plus,
  ArrowRight,
  History,
  Sliders,
  CheckCircle2,
  AlertCircle,
  X,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Upload,
  FileText,
  Loader2,
} from 'lucide-react';
import { StatCard } from '../components/common/StatCard';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { Modal } from '../components/common/Modal';
import { EmptyState } from '../components/common/EmptyState';
import { useToast } from '../context/ToastContext';
import { useApp } from '../context/AppContext';
import { inventoryApi } from '../services/inventoryApi';
import { purchaseApi } from '../services/purchaseApi';
import { readDistributorBillFile, ImportedBillRow } from '../utils/billFileReader';
import { Medicine, Batch, InventoryTransaction } from '../types';

export const InventoryPage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { medicines: localMedicines, inwardDistributorMedicines } = useApp();

  const [activeTab, setActiveTab] = useState<'inventory' | 'transactions'>('inventory');
  const [apiInventoryList, setApiInventoryList] = useState<Medicine[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  // Direct PDF Bill Upload + Confirmation Modal State
  const [billUploading, setBillUploading] = useState(false);
  const [billProgress, setBillProgress] = useState('');
  const [pendingBill, setPendingBill] = useState<{
    fileName: string;
    rows: Array<ImportedBillRow & { selected: boolean }>;
  } | null>(null);
  const [confirmingImport, setConfirmingImport] = useState(false);
  const [lastImported, setLastImported] = useState<{
    fileName: string;
    addedCount: number;
    updatedCount: number;
    items: ImportedBillRow[];
    syncedToServer: boolean;
  } | null>(null);

  // Adjust Stock Modal State
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [selectedMedId, setSelectedMedId] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [adjustType, setAdjustType] = useState<'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT'>('ADJUSTMENT_OUT');
  const [adjustQuantity, setAdjustQuantity] = useState(1);
  const [adjustReason, setAdjustReason] = useState('Stock Correction');
  const [adjustNotes, setAdjustNotes] = useState('');
  const [submittingAdjust, setSubmittingAdjust] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchInventoryData = async () => {
    setLoading(true);
    try {
      const [invRes, txRes] = await Promise.all([
        inventoryApi.getInventory({ status: statusFilter !== 'All' ? statusFilter : undefined }),
        inventoryApi.getTransactions({ limit: 100 }),
      ]);
      setApiInventoryList(invRes || []);
      setTransactions(txRes?.data?.transactions || txRes?.transactions || []);
    } catch (err) {
      console.warn('Inventory API offline, displaying local synced inventory:', err);
      setApiInventoryList([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInventoryData();
  }, [statusFilter]);

  // Seamlessly merge backend MongoDB inventory + local PDF-imported inventory so uploaded bills ALWAYS appear immediately
  const inventoryList = useMemo<Medicine[]>(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const normalizeLocal = (m: Medicine): Medicine => {
      const batches = m.batches || [];
      const expiredStock = batches
        .filter((b) => new Date(b.expiryDate).getTime() < startOfToday.getTime())
        .reduce((sum, b) => sum + Number(b.quantity || 0), 0);
      const totalStock = Number(
        m.totalStock ?? batches.reduce((sum, b) => sum + Number(b.quantity || 0), 0)
      );
      const usableStock = Math.max(0, totalStock - expiredStock);
      return {
        ...m,
        totalStock,
        expiredStock,
        usableStock,
      };
    };

    const byName = new Map<string, Medicine>();
    apiInventoryList.forEach((m) => {
      byName.set(m.name.trim().toLowerCase(), m);
    });
    localMedicines.forEach((lm) => {
      const key = lm.name.trim().toLowerCase();
      if (!byName.has(key)) {
        byName.set(key, normalizeLocal(lm));
      }
    });

    let merged = Array.from(byName.values());
    if (statusFilter === 'Low') {
      merged = merged.filter(
        (m) => (m.usableStock ?? m.totalStock) > 0 && (m.usableStock ?? m.totalStock) <= (m.minStockAlert || 20)
      );
    } else if (statusFilter === 'Out of Stock') {
      merged = merged.filter((m) => (m.totalStock || 0) === 0);
    }
    return merged;
  }, [apiInventoryList, localMedicines, statusFilter]);

  const handleDirectBillUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setBillUploading(true);
    setFeedback(null);

    try {
      const readyItems = await readDistributorBillFile(file, setBillProgress);
      // Do NOT add yet — show confirmation & review modal first!
      setPendingBill({
        fileName: file.name,
        rows: readyItems.map((row) => ({ ...row, selected: true })),
      });
      showToast(
        'Review Extracted Medicines',
        `Found ${readyItems.length} medicine(s) in "${file.name}". Please confirm before adding to inventory.`,
        'info'
      );
    } catch (err: any) {
      const msg = err?.message || 'Could not read medicines from the uploaded PDF/bill.';
      setFeedback({ type: 'error', text: msg });
      showToast('PDF Import Failed', msg, 'error');
    } finally {
      setBillUploading(false);
      setBillProgress('');
      event.target.value = '';
    }
  };

  const handleConfirmPendingImport = async () => {
    if (!pendingBill) return;
    const selectedRows = pendingBill.rows
      .filter((r) => r.selected && r.medicineName.trim())
      .map(({ selected, ...rest }) => ({
        ...rest,
        medicineName: rest.medicineName.trim(),
        quantity: Math.max(1, Number(rest.quantity) || 1),
        purchasePrice: Math.max(0.01, Number(rest.purchasePrice) || 10),
        sellingPrice: Math.max(0.01, Number(rest.sellingPrice) || Number(((rest.purchasePrice || 10) * 1.25).toFixed(2))),
      }));

    if (selectedRows.length === 0) {
      showToast('No Medicines Selected', 'Select at least one medicine row to add, or click Cancel.', 'warning');
      return;
    }

    setConfirmingImport(true);
    try {
      // 1. Add confirmed rows immediately to local inventory (AppContext + localStorage)
      const localResult = inwardDistributorMedicines(selectedRows);

      // 2. Also sync to MongoDB backend if server is reachable
      let syncedToServer = false;
      try {
        await purchaseApi.importDistributorBill({
          invoiceReference: pendingBill.fileName,
          notes: `Confirmed & imported from Inventory via ${pendingBill.fileName}`,
          items: selectedRows,
        });
        syncedToServer = true;
      } catch (backendErr) {
        console.warn('Backend sync skipped/offline (items saved locally in Inventory):', backendErr);
      }

      setLastImported({
        fileName: pendingBill.fileName,
        addedCount: localResult.addedCount,
        updatedCount: localResult.updatedCount,
        items: selectedRows,
        syncedToServer,
      });

      const summary = `Confirmed! ${selectedRows.length} medicine(s) from "${pendingBill.fileName}" added to inventory (${localResult.addedCount} new, ${localResult.updatedCount} restocked).`;
      setFeedback({ type: 'success', text: summary });
      showToast('Added to Inventory', summary, 'success');
      setPendingBill(null);
      fetchInventoryData();
    } catch (err: any) {
      const msg = err?.message || 'Failed to add medicines to inventory.';
      setFeedback({ type: 'error', text: msg });
      showToast('Import Error', msg, 'error');
    } finally {
      setConfirmingImport(false);
    }
  };

  const handleCancelPendingImport = () => {
    const fileName = pendingBill?.fileName;
    setPendingBill(null);
    if (fileName) {
      showToast('Import Cancelled', `Skipped adding medicines from "${fileName}". Inventory unchanged.`, 'info');
    }
  };

  const updatePendingRow = (index: number, patch: Partial<ImportedBillRow & { selected: boolean }>) => {
    setPendingBill((prev) => {
      if (!prev) return prev;
      const rows = [...prev.rows];
      rows[index] = { ...rows[index], ...patch };
      return { ...prev, rows };
    });
  };

  const filteredMedicines = useMemo(() => {
    return inventoryList.filter((m) => {
      const term = searchTerm.toLowerCase();
      return (
        !term ||
        m.name.toLowerCase().includes(term) ||
        m.genericName.toLowerCase().includes(term) ||
        (m.barcode && m.barcode.includes(term)) ||
        (m.batches && m.batches.some((b) => b.batchNumber.toLowerCase().includes(term)))
      );
    });
  }, [inventoryList, searchTerm]);

  // Selected med batches for adjustment modal
  const selectedMed = useMemo(() => {
    return inventoryList.find((m) => (m._id || m.id) === selectedMedId);
  }, [inventoryList, selectedMedId]);

  const handleOpenAdjust = (med?: Medicine) => {
    if (med) {
      setSelectedMedId((med._id || med.id) as string);
      if (med.batches && med.batches.length > 0) {
        setSelectedBatchId((med.batches[0]._id || med.batches[0].id) as string);
      } else {
        setSelectedBatchId('');
      }
    } else {
      setSelectedMedId('');
      setSelectedBatchId('');
    }
    setAdjustType('ADJUSTMENT_OUT');
    setAdjustQuantity(1);
    setAdjustReason('Stock Correction');
    setAdjustNotes('');
    setShowAdjustModal(true);
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMedId || !selectedBatchId || adjustQuantity <= 0) {
      showToast('Fields Required', 'Please select medicine, batch, and enter quantity.', 'warning');
      return;
    }

    setSubmittingAdjust(true);
    setFeedback(null);
    try {
      await inventoryApi.adjustStock({
        medicineId: selectedMedId,
        batchId: selectedBatchId,
        type: adjustType,
        quantity: Number(adjustQuantity),
        reason: adjustReason,
        notes: adjustNotes,
      });

      setFeedback({ type: 'success', text: 'Stock adjusted and recorded in inventory audit ledger.' });
      showToast('Stock Adjusted', 'Inventory stock adjusted and recorded in audit ledger.', 'success');
      setShowAdjustModal(false);
      fetchInventoryData();
    } catch (err: any) {
      const msg = err?.toString() || 'Failed to adjust stock.';
      setFeedback({ type: 'error', text: msg });
      showToast('Error', msg, 'error');
    } finally {
      setSubmittingAdjust(false);
    }
  };

  // Stats calculation
  const totalUnits = inventoryList.reduce((sum, m) => sum + (m.totalStock || 0), 0);
  const lowStockCount = inventoryList.filter((m) => (m.usableStock || m.totalStock) <= (m.minStockAlert || 20) && (m.usableStock || m.totalStock) > 0).length;
  const outOfStockCount = inventoryList.filter((m) => (m.totalStock || 0) === 0).length;

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-brand-text flex items-center gap-2">
            <Boxes className="w-6 h-6 text-pharmagreen-600" />
            Inventory & Stock Control
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            Monitor usable vs damaged stock, adjust counts with audit reasons, and review transaction movements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label
            className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-sm border transition-colors cursor-pointer ${
              billUploading
                ? 'bg-blue-100 text-[#0F3D6E] border-blue-300 cursor-wait'
                : 'bg-[#0F3D6E] text-white border-[#0B2A4A] hover:bg-[#1E40AF]'
            }`}
          >
            <input
              type="file"
              accept=".pdf,.csv,image/*"
              disabled={billUploading}
              onChange={handleDirectBillUpload}
              className="hidden"
            />
            {billUploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5 text-[#FCD34D]" />
            )}
            <span>{billUploading ? 'Reading Bill...' : 'Upload PDF Bill'}</span>
          </label>
          <Button
            variant="outline"
            size="sm"
            icon={<Sliders className="w-4 h-4" />}
            onClick={() => handleOpenAdjust()}
            className="text-xs"
          >
            Adjust Stock
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => navigate('/purchases')}
            className="text-xs"
          >
            Purchase Orders
          </Button>
        </div>
      </div>

      {/* TradePlus-Style Direct PDF Bill Auto-Import Drop Bar */}
      <div className="bg-white border border-dashed border-[#6488B4] rounded-sm p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-sm bg-[#EFF6FF] border border-[#BFDBFE] text-[#0F3D6E] shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-[#0F3D6E] uppercase tracking-wide">
              Import Ordered Medicines from PDF Bill (With Confirmation)
            </h2>
            <p className="text-[11px] text-brand-muted mt-0.5">
              Upload your distributor&apos;s PDF, photo, or CSV invoice. Medicines are extracted locally in your browser and shown for your confirmation before anything is added to inventory.
            </p>
            {billProgress && (
              <div className="text-[11px] font-semibold text-[#1D4ED8] mt-1 flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>{billProgress}</span>
              </div>
            )}
          </div>
        </div>
        <label className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#DBEAFE] border border-[#60A5FA] text-[#0F3D6E] hover:bg-[#BFDBFE] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0">
          <input
            type="file"
            accept=".pdf,.csv,image/*"
            disabled={billUploading}
            onChange={handleDirectBillUpload}
            className="hidden"
          />
          <Upload className="w-3.5 h-3.5" />
          <span>{billUploading ? 'Importing...' : 'Choose PDF / Photo / CSV'}</span>
        </label>
      </div>

      {/* Last Auto-Imported Bill Summary */}
      {lastImported && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-sm overflow-hidden">
          <div className="px-3.5 py-2 bg-emerald-600 text-white flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Auto-Added {lastImported.items.length} Medicine(s) from {lastImported.fileName}
              {' '}({lastImported.addedCount} new, {lastImported.updatedCount} restocked)
              {!lastImported.syncedToServer && (
                <span className="ml-2 px-1.5 py-0.5 text-[10px] bg-amber-300 text-slate-900 rounded-sm">
                  Saved Locally
                </span>
              )}
            </span>
            <button onClick={() => setLastImported(null)} className="hover:bg-white/20 p-0.5 rounded-sm">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto max-h-48">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-emerald-100 text-emerald-900 font-bold border-b border-emerald-200">
                <tr>
                  <th className="px-3 py-1.5">Medicine</th>
                  <th className="px-3 py-1.5">Batch</th>
                  <th className="px-3 py-1.5">Expiry</th>
                  <th className="px-3 py-1.5 text-right">Qty Added</th>
                  <th className="px-3 py-1.5 text-right">Purchase Rate</th>
                  <th className="px-3 py-1.5 text-right">MRP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-100 bg-white">
                {lastImported.items.map((it, i) => (
                  <tr key={`${it.medicineName}-${it.batchNumber}-${i}`}>
                    <td className="px-3 py-1.5 font-semibold text-slate-900">{it.medicineName}</td>
                    <td className="px-3 py-1.5 font-mono text-slate-700">{it.batchNumber}</td>
                    <td className="px-3 py-1.5 font-mono text-slate-700">{it.expiryDate}</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold text-emerald-700">+{it.quantity}</td>
                    <td className="px-3 py-1.5 text-right font-mono">₹{it.purchasePrice.toFixed(2)}</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold">₹{it.sellingPrice.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {feedback && (
        <div className={`p-3 rounded-lg border text-xs flex items-center justify-between ${feedback.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-gray-500 hover:text-gray-800"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="p-3.5 bg-white border border-brand-border">
          <span className="text-[11px] text-brand-muted font-medium block">Total Stock Volume</span>
          <div className="text-xl font-bold text-gray-900 mt-1 font-mono">
            {totalUnits.toLocaleString()} <span className="text-xs font-normal text-gray-500">units</span>
          </div>
          <span className="text-[10px] text-gray-400 mt-0.5 block">Across {inventoryList.length} products</span>
        </Card>

        <Card className="p-3.5 bg-white border border-brand-border">
          <span className="text-[11px] text-brand-muted font-medium block">Low Stock Alert</span>
          <div className="text-xl font-bold text-amber-700 mt-1 font-mono">{lowStockCount}</div>
          <span className="text-[10px] text-amber-600 mt-0.5 block">Below reorder point</span>
        </Card>

        <Card className="p-3.5 bg-white border border-brand-border">
          <span className="text-[11px] text-brand-muted font-medium block">Out of Stock</span>
          <div className="text-xl font-bold text-red-700 mt-1 font-mono">{outOfStockCount}</div>
          <span className="text-[10px] text-red-600 mt-0.5 block">Zero units remaining</span>
        </Card>

        <Card className="p-3.5 bg-white border border-brand-border">
          <span className="text-[11px] text-brand-muted font-medium block">Audit Movements</span>
          <div className="text-xl font-bold text-gray-900 mt-1 font-mono">{transactions.length}</div>
          <span className="text-[10px] text-gray-400 mt-0.5 block">Recorded ledger entries</span>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-brand-border gap-6 text-xs font-semibold">
        <button
          onClick={() => setActiveTab('inventory')}
          className={`pb-2.5 transition-colors border-b-2 ${activeTab === 'inventory' ? 'border-pharmagreen-600 text-pharmagreen-700' : 'border-transparent text-brand-muted hover:text-brand-text'}`}
        >
          Stock Inventory ({inventoryList.length})
        </button>
        <button
          onClick={() => setActiveTab('transactions')}
          className={`pb-2.5 transition-colors border-b-2 ${activeTab === 'transactions' ? 'border-pharmagreen-600 text-pharmagreen-700' : 'border-transparent text-brand-muted hover:text-brand-text'}`}
        >
          Transaction History Ledger ({transactions.length})
        </button>
      </div>

      {/* TAB 1: STOCK INVENTORY */}
      {activeTab === 'inventory' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-brand-border p-3 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-2xs">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                placeholder="Search medicine, generic, batch, barcode..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F8FAF9] border border-brand-border rounded-lg focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-[11px] text-brand-muted flex items-center gap-1"><Filter className="w-3 h-3" /> Filter:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="text-xs bg-[#F8FAF9] border border-brand-border rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
              >
                <option value="All">All Stock Levels</option>
                <option value="Low">Low Stock</option>
                <option value="Out of Stock">Out of Stock</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="text-center py-16 text-xs text-brand-muted">Loading inventory balances...</div>
          ) : filteredMedicines.length === 0 ? (
            <div className="bg-white rounded-xl border border-brand-border p-12 text-center text-xs text-brand-muted">
              <EmptyState
                title="No Medicines in Inventory"
                description="Create master medicine records and add batches to track your inventory."
                actionText="+ Add First Medicine"
                onAction={() => navigate('/medicines/add')}
              />
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-brand-border overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAF9] text-brand-muted font-semibold border-b border-brand-border">
                    <tr>
                      <th className="px-4 py-3">Medicine Name</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Total Stock</th>
                      <th className="px-4 py-3">Usable Stock</th>
                      <th className="px-4 py-3">Damaged / Expired</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border">
                    {filteredMedicines.map((med) => {
                      const total = med.totalStock || 0;
                      const usable = med.usableStock !== undefined ? med.usableStock : total;
                      const damaged = (med.damagedStock || 0) + (med.expiredStock || 0);

                      return (
                        <tr key={med._id || med.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <span className="font-bold text-gray-900 text-sm tracking-tight">{med.name}</span>
                          </td>
                          <td className="px-4 py-3 text-gray-700">{med.category}</td>
                          <td className="px-4 py-3 font-mono font-bold text-gray-900">
                            {total} {med.unit || 'units'}
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-pharmagreen-800">
                            {usable} units
                          </td>
                          <td className="px-4 py-3 font-mono text-gray-500">
                            {damaged > 0 ? (
                              <span className="text-red-700 font-bold">-{damaged} units</span>
                            ) : (
                              '0 units'
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {total === 0 ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-800">OUT OF STOCK</span>
                            ) : usable <= (med.minStockAlert || 20) ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">LOW STOCK</span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">IN STOCK</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenAdjust(med)}
                                className="text-[11px] py-1 px-2.5"
                              >
                                Adjust
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => navigate(`/medicines/${med._id || med.id}`)}
                                className="text-[11px] py-1 px-2.5"
                              >
                                View Batches
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TRANSACTION HISTORY LEDGER */}
      {activeTab === 'transactions' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-brand-border p-4 shadow-2xs">
            <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <History className="w-4 h-4 text-pharmagreen-600" />
              Complete Inventory Transaction Ledger
            </h2>
            <p className="text-xs text-brand-muted mt-0.5">
              Audit log of all stock receipts, POS sales, hospital dispensing, customer returns, and manual adjustments.
            </p>
          </div>

          {transactions.length === 0 ? (
            <div className="bg-white rounded-xl border border-brand-border p-12 text-center text-xs text-brand-muted">
              No inventory transactions recorded yet.
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-brand-border overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAF9] text-brand-muted font-semibold border-b border-brand-border">
                    <tr>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Medicine</th>
                      <th className="px-4 py-3">Batch Lot</th>
                      <th className="px-4 py-3">Quantity Delta</th>
                      <th className="px-4 py-3">Stock Before / After</th>
                      <th className="px-4 py-3">Reason / Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border">
                    {transactions.map((tx) => {
                      const isAddition = ['PURCHASE', 'ADJUSTMENT_IN', 'RETURN'].includes(tx.type);

                      return (
                        <tr key={tx._id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-brand-muted font-mono">
                            {new Date(tx.createdAt).toLocaleString()}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                tx.type === 'PURCHASE'
                                  ? 'bg-blue-100 text-blue-800'
                                  : tx.type === 'SALE'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : tx.type === 'PRESCRIPTION_DISPENSING'
                                  ? 'bg-purple-100 text-purple-800'
                                  : tx.type === 'RETURN'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-gray-100 text-gray-800'
                              }`}
                            >
                              {tx.type}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-semibold text-gray-900">{tx.medicineName}</td>
                          <td className="px-4 py-3 font-mono text-gray-700">{tx.batchNumber || 'N/A'}</td>
                          <td className="px-4 py-3 font-mono font-bold">
                            <span className={isAddition ? 'text-emerald-700 flex items-center gap-0.5' : 'text-red-700 flex items-center gap-0.5'}>
                              {isAddition ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                              {isAddition ? '+' : '-'}{tx.quantity} units
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-gray-600">
                            {tx.previousStock} → {tx.newStock}
                          </td>
                          <td className="px-4 py-3 text-gray-700">
                            {tx.reason || tx.reference || 'Operational Event'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* CONFIRM PDF BILL IMPORT MODAL */}
      <Modal
        isOpen={!!pendingBill}
        onClose={handleCancelPendingImport}
        title="Confirm Adding Medicines to Inventory"
        subtitle={
          pendingBill
            ? `Extracted ${pendingBill.rows.length} medicine(s) from "${pendingBill.fileName}". Review, edit, or uncheck items before confirming.`
            : ''
        }
        maxWidth="4xl"
      >
        {pendingBill && (() => {
          const selectedCount = pendingBill.rows.filter((r) => r.selected).length;
          const allSelected = pendingBill.rows.length > 0 && selectedCount === pendingBill.rows.length;

          return (
            <div className="space-y-3 text-xs">
              <div className="p-2.5 rounded-sm bg-[#EFF6FF] border border-[#BFDBFE] text-[#0F3D6E] flex items-center justify-between gap-2">
                <span>
                  <strong>Do you want to add these medicines to your inventory?</strong> Nothing will be changed until you click Confirm.
                </span>
                <span className="font-mono font-bold shrink-0">
                  {selectedCount}/{pendingBill.rows.length} selected
                </span>
              </div>

              <div className="overflow-x-auto max-h-[50vh] border border-[#B6C6D8] rounded-sm">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold sticky top-0 border-b border-[#9FB3C8]">
                    <tr>
                      <th className="px-2.5 py-2 w-8 text-center">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setPendingBill((prev) =>
                              prev ? { ...prev, rows: prev.rows.map((r) => ({ ...r, selected: checked })) } : prev
                            );
                          }}
                        />
                      </th>
                      <th className="px-2 py-2">Medicine Name</th>
                      <th className="px-2 py-2">Batch #</th>
                      <th className="px-2 py-2">Expiry</th>
                      <th className="px-2 py-2 text-right w-20">Qty</th>
                      <th className="px-2 py-2 text-right w-24">Cost (₹)</th>
                      <th className="px-2 py-2 text-right w-24">MRP (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {pendingBill.rows.map((row, idx) => (
                      <tr key={idx} className={row.selected ? 'hover:bg-[#EFF6FF]' : 'bg-slate-50 opacity-55'}>
                        <td className="px-2.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) => updatePendingRow(idx, { selected: e.target.checked })}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={row.medicineName}
                            onChange={(e) => updatePendingRow(idx, { medicineName: e.target.value })}
                            className="w-full min-w-[170px] border border-slate-300 rounded-sm px-2 py-1 font-semibold focus:outline-none focus:border-[#1D4ED8]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={row.batchNumber}
                            onChange={(e) => updatePendingRow(idx, { batchNumber: e.target.value })}
                            className="w-28 border border-slate-300 rounded-sm px-2 py-1 font-mono focus:outline-none focus:border-[#1D4ED8]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={row.expiryDate}
                            onChange={(e) => updatePendingRow(idx, { expiryDate: e.target.value })}
                            className="w-28 border border-slate-300 rounded-sm px-2 py-1 font-mono focus:outline-none focus:border-[#1D4ED8]"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            min={1}
                            value={row.quantity}
                            onChange={(e) => updatePendingRow(idx, { quantity: Number(e.target.value) })}
                            className="w-16 text-right border border-slate-300 rounded-sm px-1.5 py-1 font-mono font-bold focus:outline-none focus:border-[#1D4ED8]"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min={0.01}
                            value={row.purchasePrice}
                            onChange={(e) => updatePendingRow(idx, { purchasePrice: Number(e.target.value) })}
                            className="w-20 text-right border border-slate-300 rounded-sm px-1.5 py-1 font-mono focus:outline-none focus:border-[#1D4ED8]"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min={0.01}
                            value={row.sellingPrice}
                            onChange={(e) => updatePendingRow(idx, { sellingPrice: Number(e.target.value) })}
                            className="w-20 text-right border border-slate-300 rounded-sm px-1.5 py-1 font-mono font-bold focus:outline-none focus:border-[#1D4ED8]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCancelPendingImport}
                  disabled={confirmingImport}
                >
                  Cancel (Don&apos;t Add)
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={confirmingImport}
                  disabled={selectedCount === 0}
                  onClick={handleConfirmPendingImport}
                >
                  Yes, Add {selectedCount} Medicine{selectedCount === 1 ? '' : 's'} to Inventory
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* ADJUST STOCK MODAL */}
      {showAdjustModal && (
        <Modal
          isOpen={showAdjustModal}
          onClose={() => setShowAdjustModal(false)}
          title="Manual Stock Adjustment & Audit Correction"
          maxWidth="md"
        >
          <form onSubmit={handleAdjustSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">Select Medicine *</label>
              <select
                required
                value={selectedMedId}
                onChange={(e) => {
                  setSelectedMedId(e.target.value);
                  const m = inventoryList.find((x) => (x._id || x.id) === e.target.value);
                  if (m && m.batches && m.batches.length > 0) {
                    setSelectedBatchId((m.batches[0]._id || m.batches[0].id) as string);
                  } else {
                    setSelectedBatchId('');
                  }
                }}
                className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
              >
                <option value="">-- Choose Medicine --</option>
                {inventoryList.map((m) => (
                  <option key={m._id || m.id} value={m._id || m.id}>
                    {m.name} ({m.genericName} - Stock: {m.totalStock})
                  </option>
                ))}
              </select>
            </div>

            {selectedMed && (
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Select Batch / Lot *</label>
                <select
                  required
                  value={selectedBatchId}
                  onChange={(e) => setSelectedBatchId(e.target.value)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 font-mono focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                >
                  <option value="">-- Choose Batch --</option>
                  {(selectedMed.batches || []).map((b) => (
                    <option key={b._id || b.id} value={b._id || b.id}>
                      #{b.batchNumber} (Current Qty: {b.quantity}, Exp: {new Date(b.expiryDate).toLocaleDateString()})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Adjustment Direction</label>
                <select
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value as any)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                >
                  <option value="ADJUSTMENT_OUT">ADJUSTMENT_OUT (Reduce Stock)</option>
                  <option value="ADJUSTMENT_IN">ADJUSTMENT_IN (Increase Stock)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Quantity Units *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={adjustQuantity}
                  onChange={(e) => setAdjustQuantity(Number(e.target.value))}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 font-bold text-center focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">Reason for Adjustment *</label>
              <select
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
              >
                <option value="Stock Correction">Stock Correction (Audit Discrepancy)</option>
                <option value="Damaged">Damaged / Broken Bottle / Broken Seal</option>
                <option value="Expired">Expired Stock Write-Off</option>
                <option value="Lost">Lost / Pilferage</option>
                <option value="Sample">Doctor Sample / Demo</option>
                <option value="Other">Other Operational Adjustment</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">Audit Notes</label>
              <textarea
                rows={2}
                placeholder="Provide context for the adjustment (e.g. Physical inventory count verified by Dr. Roy)"
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
              />
            </div>

            <div className="pt-3 border-t border-brand-border flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowAdjustModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={submittingAdjust}>
                Submit Stock Adjustment
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
export default InventoryPage;
