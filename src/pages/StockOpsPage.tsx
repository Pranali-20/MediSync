import React, { useState, useMemo } from 'react';
import {
  Warehouse,
  ArrowRightLeft,
  AlertOctagon,
  PackageX,
  Plus,
  Download,
  ClockAlert,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { Card } from '../components/common/Card';
import { StatCard } from '../components/common/StatCard';
import { Button } from '../components/common/Button';
import { downloadCsv } from '../utils/reportExporter';
import {
  StockTransfer,
  BreakageEntry,
  ERP_STORAGE_KEYS,
  loadErpList,
  saveErpList,
} from '../utils/erpStore';

const LOCATIONS = ['Godown / Warehouse', 'Main Shop Counter', 'Cold Storage', 'Hospital Store', 'Branch-In'];

export const StockOpsPage: React.FC = () => {
  const { medicines, bills } = useApp();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'transfers' | 'breakage' | 'nonmoving'>('transfers');

  const [transfers, setTransfers] = useState<StockTransfer[]>(() => loadErpList(ERP_STORAGE_KEYS.TRANSFERS));
  const [breakage, setBreakage] = useState<BreakageEntry[]>(() => loadErpList(ERP_STORAGE_KEYS.BREAKAGE));

  const [transferForm, setTransferForm] = useState({
    medicineName: '',
    batchNumber: '',
    quantity: '1',
    fromLocation: 'Godown / Warehouse',
    toLocation: 'Main Shop Counter',
    transferType: 'WAREHOUSE_TO_SHOP' as StockTransfer['transferType'],
    note: '',
  });

  const [breakageForm, setBreakageForm] = useState({
    medicineName: '',
    batchNumber: '',
    quantity: '1',
    estimatedLoss: '',
    reason: 'Breakage' as BreakageEntry['reason'],
    location: 'Main Shop Counter',
  });

  // Automatically identify non-moving medicines (stock > 0, zero sales recorded)
  const nonMovingItems = useMemo(() => {
    const soldNames = new Set<string>();
    bills.forEach((b) =>
      (b.items || []).forEach((it) => soldNames.add((it.medicineName || '').trim().toLowerCase()))
    );
    return medicines.filter(
      (m) => (m.totalStock || 0) > 0 && !soldNames.has(m.name.trim().toLowerCase())
    );
  }, [medicines, bills]);

  const totalBreakageLoss = useMemo(
    () => breakage.reduce((sum, b) => sum + Number(b.estimatedLoss || 0), 0),
    [breakage]
  );

  const handleAddTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferForm.medicineName.trim()) return;
    const next: StockTransfer = {
      id: `trf-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      medicineName: transferForm.medicineName.trim(),
      batchNumber: transferForm.batchNumber.trim(),
      quantity: Math.max(1, Number(transferForm.quantity) || 1),
      fromLocation: transferForm.fromLocation,
      toLocation: transferForm.toLocation,
      transferType: transferForm.transferType,
      note: transferForm.note.trim(),
    };
    const updated = [next, ...transfers];
    setTransfers(updated);
    saveErpList(ERP_STORAGE_KEYS.TRANSFERS, updated);
    setTransferForm({ ...transferForm, medicineName: '', batchNumber: '', quantity: '1', note: '' });
    showToast('Transfer Recorded', `${next.quantity} × ${next.medicineName}: ${next.fromLocation} → ${next.toLocation}.`, 'success');
  };

  const handleAddBreakage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!breakageForm.medicineName.trim()) return;
    const next: BreakageEntry = {
      id: `brk-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      medicineName: breakageForm.medicineName.trim(),
      batchNumber: breakageForm.batchNumber.trim(),
      quantity: Math.max(1, Number(breakageForm.quantity) || 1),
      estimatedLoss: Math.max(0, Number(breakageForm.estimatedLoss) || 0),
      reason: breakageForm.reason,
      location: breakageForm.location,
    };
    const updated = [next, ...breakage];
    setBreakage(updated);
    saveErpList(ERP_STORAGE_KEYS.BREAKAGE, updated);
    setBreakageForm({ ...breakageForm, medicineName: '', batchNumber: '', quantity: '1', estimatedLoss: '' });
    showToast('Breakage Logged', `${next.medicineName} (${next.reason}) recorded.`, 'warning');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#B6C6D8] rounded-sm p-3.5 shadow-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-[#0F3D6E] uppercase tracking-wide flex items-center gap-2">
            <Warehouse className="w-5 h-5 text-[#1D4ED8]" />
            03 · Godown, Stock Transfers, Opening Stock &amp; Breakage
          </h1>
          <p className="text-[11px] text-brand-muted mt-0.5">
            Warehouse-to-shop internal stock transfers, Branch-In handling, Opening stock logs, Breakage/Expiry write-offs, and Non-Moving items.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          icon={<Download className="w-3.5 h-3.5" />}
          onClick={() => {
            downloadCsv(
              `medisync-non-moving-${new Date().toISOString().slice(0, 10)}.csv`,
              ['Medicine', 'Shelf/Location', 'Stock', 'Purchase Price', 'Locked Value (INR)'],
              nonMovingItems.map((m) => [
                m.name,
                m.rackLocation || m.location || 'Unassigned',
                m.totalStock,
                (m.purchasePrice || 0).toFixed(2),
                ((m.totalStock || 0) * (m.purchasePrice || 0)).toFixed(2),
              ])
            );
            showToast('Exported', 'Non-moving stock report downloaded.', 'success');
          }}
        >
          Export Non-Moving CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title="Stock Transfers"
          value={transfers.length}
          subtitle="Godown ↔ Shop / Branch-In"
          icon={<ArrowRightLeft className="w-5 h-5 text-[#0F3D6E]" />}
        />
        <StatCard
          title="Breakage / Write-Offs"
          value={breakage.length}
          subtitle={`Est. loss: ₹${totalBreakageLoss.toFixed(2)}`}
          icon={<AlertOctagon className="w-5 h-5 text-rose-600" />}
          variant={breakage.length > 0 ? 'danger' : 'default'}
        />
        <StatCard
          title="Non-Moving Items"
          value={nonMovingItems.length}
          subtitle="In stock with 0 recorded sales"
          icon={<PackageX className="w-5 h-5 text-amber-600" />}
          variant={nonMovingItems.length > 0 ? 'warning' : 'default'}
        />
        <StatCard
          title="Active Stock SKUs"
          value={medicines.length}
          subtitle="Tracked across shelves & godown"
          icon={<ClockAlert className="w-5 h-5 text-[#1D4ED8]" />}
        />
      </div>

      <div className="flex flex-wrap gap-1.5 bg-[#F1F5F9] p-1.5 border border-[#CBD5E1] rounded-sm">
        {[
          { id: 'transfers', label: 'Opening Stock, Branch-In & Godown Transfers' },
          { id: 'breakage', label: 'Breakage & Expiry Write-Off Log' },
          { id: 'nonmoving', label: `Non-Moving Stock (${nonMovingItems.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as any)}
            className={`px-3 py-1.5 text-[11px] font-bold rounded-sm border transition-colors ${
              activeTab === t.id
                ? 'bg-[#0F3D6E] text-white border-[#0B2A4A]'
                : 'bg-white text-slate-700 border-[#CBD5E1] hover:bg-[#EFF6FF]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'transfers' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card title="Record Internal Transfer / Opening Stock">
            <form onSubmit={handleAddTransfer} className="space-y-2.5 text-xs">
              <select
                value={transferForm.transferType}
                onChange={(e) => setTransferForm({ ...transferForm, transferType: e.target.value as any })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2 py-1.5"
              >
                <option value="WAREHOUSE_TO_SHOP">Internal: Warehouse → Shop</option>
                <option value="BRANCH_IN">Branch-In Transfer</option>
                <option value="OPENING_STOCK">Opening Stock Entry</option>
                <option value="ADJUSTMENT">Stock Adjustment</option>
              </select>
              <input
                type="text"
                list="med-suggestions"
                required
                placeholder="Medicine Name *"
                value={transferForm.medicineName}
                onChange={(e) => setTransferForm({ ...transferForm, medicineName: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5"
              />
              <datalist id="med-suggestions">
                {medicines.map((m) => (
                  <option key={m.id || m._id} value={m.name} />
                ))}
              </datalist>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Batch #"
                  value={transferForm.batchNumber}
                  onChange={(e) => setTransferForm({ ...transferForm, batchNumber: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2.5 py-1.5 font-mono"
                />
                <input
                  type="number"
                  min="1"
                  required
                  placeholder="Qty *"
                  value={transferForm.quantity}
                  onChange={(e) => setTransferForm({ ...transferForm, quantity: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2.5 py-1.5 font-mono font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={transferForm.fromLocation}
                  onChange={(e) => setTransferForm({ ...transferForm, fromLocation: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2 py-1.5 text-[11px]"
                >
                  {LOCATIONS.map((loc) => <option key={loc}>{loc}</option>)}
                </select>
                <select
                  value={transferForm.toLocation}
                  onChange={(e) => setTransferForm({ ...transferForm, toLocation: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2 py-1.5 text-[11px]"
                >
                  {LOCATIONS.map((loc) => <option key={loc}>{loc}</option>)}
                </select>
              </div>
              <input
                type="text"
                placeholder="Note / Challan #"
                value={transferForm.note}
                onChange={(e) => setTransferForm({ ...transferForm, note: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5"
              />
              <Button type="submit" variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} className="w-full">
                Save Stock Movement
              </Button>
            </form>
          </Card>

          <Card title={`Transfer & Opening Stock Log (${transfers.length})`} className="lg:col-span-2" noPadding>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Medicine / Batch</th>
                  <th className="px-3 py-2">From → To</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-brand-muted">
                      No godown transfers or opening stock entries yet.
                    </td>
                  </tr>
                ) : (
                  transfers.map((tr) => (
                    <tr key={tr.id} className="hover:bg-[#EFF6FF]">
                      <td className="px-3 py-2 font-mono">{tr.date}</td>
                      <td className="px-3 py-2 text-[10px] font-bold">{tr.transferType.replace(/_/g, ' ')}</td>
                      <td className="px-3 py-2">
                        <span className="font-semibold">{tr.medicineName}</span>
                        {tr.batchNumber && <span className="ml-1.5 font-mono text-[10px] text-slate-500">#{tr.batchNumber}</span>}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{tr.fromLocation} → <strong>{tr.toLocation}</strong></td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#0F3D6E]">{tr.quantity}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {activeTab === 'breakage' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card title="Log Breakage / Expiry Loss">
            <form onSubmit={handleAddBreakage} className="space-y-2.5 text-xs">
              <input
                type="text"
                list="med-suggestions-brk"
                required
                placeholder="Medicine Name *"
                value={breakageForm.medicineName}
                onChange={(e) => setBreakageForm({ ...breakageForm, medicineName: e.target.value })}
                className="w-full border border-[#9FB3C8] rounded-sm px-2.5 py-1.5"
              />
              <datalist id="med-suggestions-brk">
                {medicines.map((m) => (
                  <option key={m.id || m._id} value={m.name} />
                ))}
              </datalist>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={breakageForm.reason}
                  onChange={(e) => setBreakageForm({ ...breakageForm, reason: e.target.value as any })}
                  className="border border-[#9FB3C8] rounded-sm px-2 py-1.5"
                >
                  <option>Breakage</option>
                  <option>Expired</option>
                  <option>Damaged in Transit</option>
                  <option>Shortage</option>
                </select>
                <select
                  value={breakageForm.location}
                  onChange={(e) => setBreakageForm({ ...breakageForm, location: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2 py-1.5"
                >
                  {LOCATIONS.map((loc) => <option key={loc}>{loc}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="1"
                  required
                  placeholder="Qty *"
                  value={breakageForm.quantity}
                  onChange={(e) => setBreakageForm({ ...breakageForm, quantity: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2.5 py-1.5 font-mono"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Est. Loss (₹)"
                  value={breakageForm.estimatedLoss}
                  onChange={(e) => setBreakageForm({ ...breakageForm, estimatedLoss: e.target.value })}
                  className="border border-[#9FB3C8] rounded-sm px-2.5 py-1.5 font-mono"
                />
              </div>
              <Button type="submit" variant="danger" size="sm" icon={<Plus className="w-3.5 h-3.5" />} className="w-full">
                Record Write-Off
              </Button>
            </form>
          </Card>

          <Card title={`Breakage & Loss Register (${breakage.length})`} className="lg:col-span-2" noPadding>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Medicine</th>
                  <th className="px-3 py-2">Reason</th>
                  <th className="px-3 py-2">Location</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Loss (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {breakage.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-brand-muted">
                      No breakage or expiry write-offs recorded.
                    </td>
                  </tr>
                ) : (
                  breakage.map((b) => (
                    <tr key={b.id} className="hover:bg-red-50/40">
                      <td className="px-3 py-2 font-mono">{b.date}</td>
                      <td className="px-3 py-2 font-semibold">{b.medicineName}</td>
                      <td className="px-3 py-2 text-rose-700 font-bold text-[10px]">{b.reason}</td>
                      <td className="px-3 py-2 text-slate-600">{b.location}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold">{b.quantity}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-rose-700">₹{b.estimatedLoss.toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {activeTab === 'nonmoving' && (
        <Card title="Non-Moving Stock Report" subtitle="Products currently holding stock with zero recorded sales" noPadding>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
              <tr>
                <th className="px-3 py-2">Medicine Name</th>
                <th className="px-3 py-2">Shelf / Rack</th>
                <th className="px-3 py-2 text-right">Stock</th>
                <th className="px-3 py-2 text-right">Cost / Unit</th>
                <th className="px-3 py-2 text-right">Locked Capital</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {nonMovingItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-brand-muted">
                    No non-moving items found.
                  </td>
                </tr>
              ) : (
                nonMovingItems.map((m) => (
                  <tr key={m.id || m._id} className="hover:bg-amber-50/40">
                    <td className="px-3 py-2 font-semibold">{m.name}</td>
                    <td className="px-3 py-2 text-slate-600">{m.rackLocation || m.location || 'Rack A - Shelf 1'}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">{m.totalStock}</td>
                    <td className="px-3 py-2 text-right font-mono">₹{(m.purchasePrice || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-amber-800">
                      ₹{((m.totalStock || 0) * (m.purchasePrice || 0)).toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
};
export default StockOpsPage;

