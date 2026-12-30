import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClockAlert,
  ShieldCheck,
  Search,
  Filter,
  Trash2,
  PackageX,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Building2,
  FileText,
  Printer,
  X,
  Check,
  Plus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { StatCard } from '../components/common/StatCard';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { inventoryApi } from '../services/inventoryApi';

export const ExpiryPage: React.FC = () => {
  const navigate = useNavigate();

  const [expiryData, setExpiryData] = useState<{
    expired: any[];
    within7Days: any[];
    within30Days: any[];
    within60Days: any[];
    safe: any[];
  }>({
    expired: [],
    within7Days: [],
    within30Days: [],
    within60Days: [],
    safe: [],
  });

  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTier, setSelectedTier] = useState<'ALL' | 'EXPIRED' | '7DAYS' | '30DAYS' | '60DAYS' | 'SAFE'>('ALL');
  const [showDebitNoteModal, setShowDebitNoteModal] = useState(false);
  const [selectedSupplierForReturn, setSelectedSupplierForReturn] = useState<string>('ALL');
  const [returnItemsState, setReturnItemsState] = useState<
    Array<{
      id: string;
      medicineName: string;
      batchNumber: string;
      expiryDate: string;
      tier: string;
      availableQty: number;
      returnQty: number;
      purchasePrice: number;
      supplierName: string;
      selected: boolean;
    }>
  >([]);
  const [returnChallanNumber, setReturnChallanNumber] = useState('');

  const fetchExpiry = async () => {
    setLoading(true);
    try {
      const res = await inventoryApi.getExpiry();
      if (res) {
        setExpiryData(res);
      }
    } catch (err) {
      console.error('Failed to load expiry data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExpiry();
  }, []);

  const allBatches = useMemo(() => {
    const list: any[] = [];
    (expiryData.expired || []).forEach((b) => list.push({ ...b, tier: 'EXPIRED' }));
    (expiryData.within7Days || []).forEach((b) => list.push({ ...b, tier: '7DAYS' }));
    (expiryData.within30Days || []).forEach((b) => list.push({ ...b, tier: '30DAYS' }));
    (expiryData.within60Days || []).forEach((b) => list.push({ ...b, tier: '60DAYS' }));
    (expiryData.safe || []).forEach((b) => list.push({ ...b, tier: 'SAFE' }));
    return list;
  }, [expiryData]);

  const uniqueSuppliers = useMemo(() => {
    const set = new Set<string>();
    allBatches.forEach((b) => {
      if (b.supplierName) set.add(b.supplierName);
    });
    return Array.from(set);
  }, [allBatches]);

  const handleOpenDebitNoteModal = () => {
    const expiringBatches = allBatches.filter(
      (b) => b.tier === 'EXPIRED' || b.tier === '7DAYS' || b.tier === '30DAYS' || b.tier === '60DAYS'
    );
    const initial = expiringBatches.map((b, idx) => ({
      id: b._id || b.id || `batch-${idx}`,
      medicineName: b.medicine?.name || b.medicineName || 'Medicine',
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate ? new Date(b.expiryDate).toISOString().split('T')[0] : '',
      tier: b.tier,
      availableQty: b.quantity || 0,
      returnQty: b.quantity || 0,
      purchasePrice: b.purchasePrice || (b.sellingPrice ? Math.round(b.sellingPrice * 0.75) : 25),
      supplierName: b.supplierName || 'Authorized Distributor',
      selected: true,
    }));
    setReturnItemsState(initial);
    setReturnChallanNumber(`RTN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
    setShowDebitNoteModal(true);
  };

  const filteredBatches = useMemo(() => {
    return allBatches.filter((b) => {
      const term = searchTerm.toLowerCase();
      const medName = b.medicine?.name || b.medicineName || '';
      const matchesSearch =
        !term ||
        medName.toLowerCase().includes(term) ||
        b.batchNumber.toLowerCase().includes(term) ||
        (b.supplierName && b.supplierName.toLowerCase().includes(term));

      const matchesTier = selectedTier === 'ALL' || b.tier === selectedTier;
      return matchesSearch && matchesTier;
    });
  }, [allBatches, searchTerm, selectedTier]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-brand-text flex items-center gap-2">
            <ClockAlert className="w-6 h-6 text-pharmagreen-600" />
            Batch-Level Expiry Monitoring & FEFO Tracking
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            Identify exact batch numbers approaching expiration to enforce First-Expiry First-Out (FEFO) dispensing.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          icon={<FileText className="w-4 h-4" />}
          onClick={handleOpenDebitNoteModal}
          className="text-xs font-bold bg-pharmagreen-700 hover:bg-pharmagreen-800 shadow-xs shrink-0"
        >
          Generate Distributor Return Challan (Debit Note)
        </Button>
      </div>

      {/* FEFO Concept Banner */}
      <div className="p-4 rounded-xl bg-pharmagreen-50 border border-pharmagreen-200 text-pharmagreen-950 flex items-start gap-3.5 shadow-2xs">
        <div className="p-2 rounded-lg bg-pharmagreen-600 text-white shrink-0 mt-0.5">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div className="text-xs">
          <h4 className="font-bold text-[#166534]">
            First Expiry, First Out (FEFO) Engine Active
          </h4>
          <p className="text-brand-muted mt-1 leading-relaxed">
            MediSync automatically prioritizes batches with the earliest expiry dates during counter POS billing and hospital prescription dispensing, protecting patient safety and eliminating inventory wastage.
          </p>
        </div>
      </div>

      {/* 5-Tier Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div
          onClick={() => setSelectedTier('EXPIRED')}
          className={`p-3 rounded-xl border cursor-pointer transition-all ${
            selectedTier === 'EXPIRED' ? 'bg-red-50 border-red-400 ring-1 ring-red-400' : 'bg-white border-brand-border hover:border-red-200'
          }`}
        >
          <span className="text-[11px] font-semibold text-red-700 block">Expired</span>
          <div className="text-xl font-bold text-red-800 font-mono mt-0.5">{expiryData.expired?.length || 0}</div>
          <span className="text-[10px] text-red-600">Action: Discard / Return</span>
        </div>

        <div
          onClick={() => setSelectedTier('7DAYS')}
          className={`p-3 rounded-xl border cursor-pointer transition-all ${
            selectedTier === '7DAYS' ? 'bg-orange-50 border-orange-400 ring-1 ring-orange-400' : 'bg-white border-brand-border hover:border-orange-200'
          }`}
        >
          <span className="text-[11px] font-semibold text-orange-700 block">≤ 7 Days</span>
          <div className="text-xl font-bold text-orange-800 font-mono mt-0.5">{expiryData.within7Days?.length || 0}</div>
          <span className="text-[10px] text-orange-600">Urgent FEFO priority</span>
        </div>

        <div
          onClick={() => setSelectedTier('30DAYS')}
          className={`p-3 rounded-xl border cursor-pointer transition-all ${
            selectedTier === '30DAYS' ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-400' : 'bg-white border-brand-border hover:border-amber-200'
          }`}
        >
          <span className="text-[11px] font-semibold text-amber-700 block">≤ 30 Days</span>
          <div className="text-xl font-bold text-amber-800 font-mono mt-0.5">{expiryData.within30Days?.length || 0}</div>
          <span className="text-[10px] text-amber-600">Monitor closely</span>
        </div>

        <div
          onClick={() => setSelectedTier('60DAYS')}
          className={`p-3 rounded-xl border cursor-pointer transition-all ${
            selectedTier === '60DAYS' ? 'bg-blue-50 border-blue-400 ring-1 ring-blue-400' : 'bg-white border-brand-border hover:border-blue-200'
          }`}
        >
          <span className="text-[11px] font-semibold text-blue-700 block">≤ 60 Days</span>
          <div className="text-xl font-bold text-blue-800 font-mono mt-0.5">{expiryData.within60Days?.length || 0}</div>
          <span className="text-[10px] text-blue-600">Normal circulation</span>
        </div>

        <div
          onClick={() => setSelectedTier('SAFE')}
          className={`p-3 rounded-xl border cursor-pointer transition-all ${
            selectedTier === 'SAFE' ? 'bg-emerald-50 border-emerald-400 ring-1 ring-emerald-400' : 'bg-white border-brand-border hover:border-emerald-200'
          }`}
        >
          <span className="text-[11px] font-semibold text-emerald-700 block">Safe (&gt;60 Days)</span>
          <div className="text-xl font-bold text-emerald-800 font-mono mt-0.5">{expiryData.safe?.length || 0}</div>
          <span className="text-[10px] text-emerald-600">Healthy shelf life</span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-xl border border-brand-border p-3 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-2xs">
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
          <input
            type="text"
            placeholder="Search medicine, batch number, distributor..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F8FAF9] border border-brand-border rounded-lg focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <span className="text-[11px] text-brand-muted flex items-center gap-1"><Filter className="w-3 h-3" /> Tier:</span>
          <select
            value={selectedTier}
            onChange={(e) => setSelectedTier(e.target.value as any)}
            className="text-xs bg-[#F8FAF9] border border-brand-border rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
          >
            <option value="ALL">All Batches ({allBatches.length})</option>
            <option value="EXPIRED">Expired ({expiryData.expired?.length || 0})</option>
            <option value="7DAYS">≤ 7 Days ({expiryData.within7Days?.length || 0})</option>
            <option value="30DAYS">≤ 30 Days ({expiryData.within30Days?.length || 0})</option>
            <option value="60DAYS">≤ 60 Days ({expiryData.within60Days?.length || 0})</option>
            <option value="SAFE">Safe ({expiryData.safe?.length || 0})</option>
          </select>
        </div>
      </div>

      {/* Batches Table */}
      {loading ? (
        <div className="text-center py-16 text-xs text-brand-muted">Scanning inventory batch expiry dates...</div>
      ) : filteredBatches.length === 0 ? (
        <div className="bg-white rounded-xl border border-brand-border p-12 text-center text-xs text-brand-muted">
          No batches matching this filter criteria.
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-brand-border overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF9] text-brand-muted font-semibold border-b border-brand-border">
                <tr>
                  <th className="px-4 py-3">Medicine Master</th>
                  <th className="px-4 py-3">Batch / Lot Number</th>
                  <th className="px-4 py-3">Quantity Left</th>
                  <th className="px-4 py-3">Expiry Date</th>
                  <th className="px-4 py-3">Days Remaining</th>
                  <th className="px-4 py-3">Supplier / Distributor</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-border">
                {filteredBatches.map((batch) => {
                  const days = batch.daysRemaining;
                  const isExpired = days < 0;
                  const is7Days = days >= 0 && days <= 7;
                  const is30Days = days > 7 && days <= 30;

                  return (
                    <tr key={batch._id || batch.id} className={`hover:bg-slate-50/70 ${isExpired ? 'bg-red-50/40' : is7Days ? 'bg-orange-50/30' : ''}`}>
                      <td className="px-4 py-3">
                        <div className="font-bold text-gray-900">{batch.medicine?.name || batch.medicineName}</div>
                        <div className="text-[11px] text-brand-muted font-mono">{batch.medicine?.genericName}</div>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-gray-900">
                        {batch.batchNumber}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-gray-900">
                        {batch.quantity} units
                      </td>
                      <td className="px-4 py-3 font-mono text-gray-700">
                        {new Date(batch.expiryDate).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        {isExpired ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-800">
                            Expired ({Math.abs(days)}d ago)
                          </span>
                        ) : is7Days ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-100 text-orange-800">
                            ⚠ {days} days remaining
                          </span>
                        ) : is30Days ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                            {days} days remaining
                          </span>
                        ) : (
                          <span className="text-gray-600 font-mono">{days} days</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-brand-muted">
                        <div className="flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-gray-400" />
                          {batch.supplierName || 'Authorized Distributor'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => navigate(`/medicines/${batch.medicine?._id || batch.medicineId || ''}`)}
                          className="text-[11px] py-1 px-2.5"
                        >
                          View Medicine
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DISTRIBUTOR RETURN CHALLAN (DEBIT NOTE) MODAL */}
      {showDebitNoteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-2xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-brand-border w-full max-w-4xl p-6 text-xs space-y-4 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-brand-border">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-pharmagreen-100 text-pharmagreen-800 flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-gray-900">Distributor Return Challan & Debit Note</h2>
                  <p className="text-[11px] text-brand-muted">
                    Claim credit refunds on expired and near-expiry stock from your pharmaceutical distributors.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDebitNoteModal(false)}
                className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Challan Metadata Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-[#F8FAF9] rounded-xl border border-brand-border">
              <div>
                <span className="text-[10px] text-brand-muted uppercase font-bold block">Challan / Debit Note #</span>
                <span className="font-mono font-bold text-gray-900">{returnChallanNumber}</span>
              </div>
              <div>
                <span className="text-[10px] text-brand-muted uppercase font-bold block">Filter Distributor</span>
                <select
                  value={selectedSupplierForReturn}
                  onChange={(e) => setSelectedSupplierForReturn(e.target.value)}
                  className="w-full mt-0.5 text-xs bg-white border border-brand-border rounded px-2 py-1 focus:outline-none"
                >
                  <option value="ALL">All Distributors ({uniqueSuppliers.length})</option>
                  {uniqueSuppliers.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <span className="text-[10px] text-brand-muted uppercase font-bold block">Challan Date</span>
                <span className="font-mono text-gray-900">{new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</span>
              </div>
            </div>

            {/* Items Table */}
            <div className="border border-brand-border rounded-xl overflow-hidden max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAFBFB] text-gray-600 font-semibold border-b border-brand-border sticky top-0">
                  <tr>
                    <th className="px-3 py-2.5 w-10 text-center">Include</th>
                    <th className="px-3 py-2.5">Medicine Name</th>
                    <th className="px-3 py-2.5">Batch #</th>
                    <th className="px-3 py-2.5">Expiry Date</th>
                    <th className="px-3 py-2.5">Distributor</th>
                    <th className="px-3 py-2.5 text-center">Return Qty</th>
                    <th className="px-3 py-2.5 text-right">Cost Rate</th>
                    <th className="px-3 py-2.5 text-right">Claim Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {returnItemsState
                    .filter((it) => selectedSupplierForReturn === 'ALL' || it.supplierName === selectedSupplierForReturn)
                    .map((item, idx) => {
                      const itemClaim = Number((item.returnQty * item.purchasePrice).toFixed(2));
                      return (
                        <tr key={item.id} className={item.selected ? 'bg-white hover:bg-gray-50' : 'bg-gray-50/50 opacity-50'}>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={(e) => {
                                const updated = [...returnItemsState];
                                const targetIdx = returnItemsState.findIndex((x) => x.id === item.id);
                                if (targetIdx !== -1) {
                                  updated[targetIdx].selected = e.target.checked;
                                  setReturnItemsState(updated);
                                }
                              }}
                              className="rounded border-gray-300 text-pharmagreen-600 focus:ring-pharmagreen-500"
                            />
                          </td>
                          <td className="px-3 py-2 font-bold text-gray-900">{item.medicineName}</td>
                          <td className="px-3 py-2 font-mono text-gray-600">{item.batchNumber}</td>
                          <td className="px-3 py-2 font-mono">
                            <span className={item.tier === 'EXPIRED' ? 'text-red-600 font-bold' : 'text-amber-700 font-semibold'}>
                              {item.expiryDate}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-brand-muted">{item.supplierName}</td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="number"
                              min="1"
                              max={item.availableQty}
                              value={item.returnQty}
                              disabled={!item.selected}
                              onChange={(e) => {
                                const val = Math.min(item.availableQty, Math.max(1, Number(e.target.value) || 1));
                                const updated = [...returnItemsState];
                                const targetIdx = returnItemsState.findIndex((x) => x.id === item.id);
                                if (targetIdx !== -1) {
                                  updated[targetIdx].returnQty = val;
                                  setReturnItemsState(updated);
                                }
                              }}
                              className="w-16 bg-[#F8FAF9] border border-brand-border rounded px-1.5 py-0.5 text-center font-mono text-xs focus:outline-none"
                            />
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-gray-700">₹{item.purchasePrice.toFixed(2)}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-pharmagreen-800">
                            {item.selected ? `₹${itemClaim.toFixed(2)}` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            {/* Total Claim Calculation */}
            {(() => {
              const activeReturnItems = returnItemsState.filter(
                (it) => it.selected && (selectedSupplierForReturn === 'ALL' || it.supplierName === selectedSupplierForReturn)
              );
              const totalItemsCount = activeReturnItems.length;
              const totalUnits = activeReturnItems.reduce((acc, it) => acc + it.returnQty, 0);
              const totalRefundClaim = Number(activeReturnItems.reduce((acc, it) => acc + it.returnQty * it.purchasePrice, 0).toFixed(2));

              return (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl">
                  <div className="flex items-center gap-4 text-xs">
                    <div>
                      <span className="text-gray-500 block">Selected Items:</span>
                      <strong className="text-gray-900 font-mono text-sm">{totalItemsCount} lots</strong>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Total Return Units:</span>
                      <strong className="text-gray-900 font-mono text-sm">{totalUnits} units</strong>
                    </div>
                    <div>
                      <span className="text-emerald-800 font-semibold block">Total Claim Value:</span>
                      <strong className="text-pharmagreen-800 font-mono text-base font-extrabold">₹{totalRefundClaim.toFixed(2)}</strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowDebitNoteModal(false)}
                      className="w-1/2 sm:w-auto text-xs"
                    >
                      Close
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<Printer className="w-4 h-4" />}
                      disabled={totalItemsCount === 0}
                      onClick={() => window.print()}
                      className="w-1/2 sm:w-auto text-xs font-bold bg-pharmagreen-700 hover:bg-pharmagreen-800"
                    >
                      Print Debit Note Challan
                    </Button>
                  </div>
                </div>
              );
            })()}

            {/* Printable Challan Sheet */}
            <div id="printable-challan" className="hidden print:block p-8 font-sans text-xs space-y-4">
              <div className="border-b-2 border-black pb-4 text-center space-y-1">
                <h1 className="text-xl font-bold uppercase">{user?.pharmacyName || 'MediSync Pharmacy'}</h1>
                <p className="text-xs">Retail & Hospital Pharmacy • Expiry Return Debit Note / Goods Delivery Challan</p>
                <div className="flex justify-between text-[11px] pt-2">
                  <span>Challan #: <strong>{returnChallanNumber}</strong></span>
                  <span>Date: <strong>{new Date().toLocaleDateString()}</strong></span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 border border-gray-300 p-3 text-[11px]">
                <div>
                  <strong>From (Sender / Chemist):</strong>
                  <p>{user?.pharmacyName || 'MediSync Pharmacy'}</p>
                  <p>Chemist License / DL: {user?.pharmacy?.licenseNumber || 'MH-MZ-192842'}</p>
                  <p>GSTIN: {user?.pharmacy?.gstNumber || '27AADCB2230M1Z2'}</p>
                </div>
                <div>
                  <strong>To (Distributor / Wholesaler):</strong>
                  <p>{selectedSupplierForReturn === 'ALL' ? 'Authorized Pharmaceutical Distributors' : selectedSupplierForReturn}</p>
                  <p>Purpose: Expiry / Breakage Claim for Credit Adjustment</p>
                </div>
              </div>

              <table className="w-full text-left border-collapse border border-gray-300 text-[11px]">
                <thead>
                  <tr className="bg-gray-100 border-b border-gray-300">
                    <th className="p-2 border border-gray-300">#</th>
                    <th className="p-2 border border-gray-300">Medicine Description</th>
                    <th className="p-2 border border-gray-300">Batch No</th>
                    <th className="p-2 border border-gray-300">Expiry</th>
                    <th className="p-2 border border-gray-300 text-center">Return Qty</th>
                    <th className="p-2 border border-gray-300 text-right">Cost Rate</th>
                    <th className="p-2 border border-gray-300 text-right">Total Claim (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {returnItemsState
                    .filter((it) => it.selected && (selectedSupplierForReturn === 'ALL' || it.supplierName === selectedSupplierForReturn))
                    .map((item, i) => (
                      <tr key={item.id} className="border-b border-gray-200">
                        <td className="p-2 border border-gray-300">{i + 1}</td>
                        <td className="p-2 border border-gray-300 font-semibold">{item.medicineName}</td>
                        <td className="p-2 border border-gray-300 font-mono">{item.batchNumber}</td>
                        <td className="p-2 border border-gray-300 font-mono">{item.expiryDate}</td>
                        <td className="p-2 border border-gray-300 text-center font-bold">{item.returnQty}</td>
                        <td className="p-2 border border-gray-300 text-right">₹{item.purchasePrice.toFixed(2)}</td>
                        <td className="p-2 border border-gray-300 text-right font-bold">
                          ₹{(item.returnQty * item.purchasePrice).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>

              <div className="pt-8 grid grid-cols-2 gap-12 text-[11px]">
                <div className="border-t border-black pt-2 text-center">
                  <p className="font-bold">Authorized Pharmacist Signature & Stamp</p>
                  <p className="text-[10px] text-gray-500 mt-1">Dispensed Goods Handed Over for Credit Refund</p>
                </div>
                <div className="border-t border-black pt-2 text-center">
                  <p className="font-bold">Distributor Receiver Signature & Date</p>
                  <p className="text-[10px] text-gray-500 mt-1">Physical Verification & Credit Note Acknowledgement</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default ExpiryPage;
