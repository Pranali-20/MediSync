import React, { useState, useMemo } from 'react';
import {
  FileBarChart2,
  Download,
  Layers,
  TrendingUp,
  AlertTriangle,
  Database,
  ShoppingCart,
  Plus,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import {
  downloadCsv,
  exportSalesGstCsv,
  exportInventoryValuationCsv,
  exportDoctorSummaryCsv,
} from '../utils/reportExporter';
import {
  PurchaseRequest,
  ERP_STORAGE_KEYS,
  loadErpList,
  saveErpList,
} from '../utils/erpStore';

type ReportTab = 'shelf' | 'profit' | 'oos' | 'master' | 'catalog';

export const ReportsCenterPage: React.FC = () => {
  const { medicines, bills, suppliers } = useApp();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<ReportTab>('shelf');

  // Auto-indent / Purchase Requests (Module 01)
  const [requests, setRequests] = useState<PurchaseRequest[]>(() => loadErpList(ERP_STORAGE_KEYS.PO_REQUESTS));
  const [basisFilter, setBasisFilter] = useState<PurchaseRequest['basis']>('MIN_MAX');

  // Shelf-wise stock report
  const shelfRows = useMemo(() => {
    const map: Record<string, { shelf: string; skus: number; units: number; costValue: number; retailValue: number }> = {};
    medicines.forEach((m) => {
      const shelf = m.rackLocation || m.location || 'Rack A - Shelf 1';
      if (!map[shelf]) map[shelf] = { shelf, skus: 0, units: 0, costValue: 0, retailValue: 0 };
      map[shelf].skus += 1;
      map[shelf].units += Number(m.totalStock || 0);
      map[shelf].costValue += Number(m.totalStock || 0) * Number(m.purchasePrice || 0);
      map[shelf].retailValue += Number(m.totalStock || 0) * Number(m.unitPrice || m.sellingPrice || 0);
    });
    return Object.values(map).sort((a, b) => b.retailValue - a.retailValue);
  }, [medicines]);

  // Product-wise profit % report
  const profitRows = useMemo(() => {
    return medicines
      .map((m) => {
        const cost = Number(m.purchasePrice || 0);
        const mrp = Number(m.unitPrice || m.sellingPrice || 0);
        const profit = mrp - cost;
        const pct = mrp > 0 ? (profit / mrp) * 100 : 0;
        return {
          name: m.name,
          generic: m.genericName,
          stock: m.totalStock || 0,
          cost,
          mrp,
          profit,
          pct,
        };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [medicines]);

  // Automatic Out-of-Stock / Below Min-Max list (Module 01)
  const oosProducts = useMemo(() => {
    return medicines.filter((m) => (m.totalStock || 0) <= (m.minStockAlert || 20));
  }, [medicines]);

  const handleRaisePurchaseRequest = (medName: string, qty: number, cost: number, distributorName: string) => {
    const next: PurchaseRequest = {
      id: `req-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      requestNumber: `REQ-${new Date().getFullYear()}-${String(requests.length + 1).padStart(4, '0')}`,
      createdAt: new Date().toISOString().slice(0, 10),
      medicineName: medName,
      distributorName,
      basis: basisFilter,
      requestedQty: Math.max(10, qty),
      estimatedCost: Math.max(10, qty) * cost,
      status: 'DRAFT',
    };
    const updated = [next, ...requests];
    setRequests(updated);
    saveErpList(ERP_STORAGE_KEYS.PO_REQUESTS, updated);
    showToast('Purchase Request Raised', `${next.requestNumber} created for ${medName}.`, 'success');
  };

  const handleUploadRequestsCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const added: PurchaseRequest[] = [];
      lines.slice(1).forEach((line, idx) => {
        const [med, dist, qty, rate] = line.split(',').map((s) => s.replace(/^["']|["']$/g, '').trim());
        if (med) {
          const q = Math.max(1, Number(qty) || 20);
          const r = Math.max(0, Number(rate) || 0);
          added.push({
            id: `req-up-${Date.now()}-${idx}`,
            requestNumber: `REQ-IMP-${idx + 1}`,
            createdAt: new Date().toISOString().slice(0, 10),
            medicineName: med,
            distributorName: dist || 'Authorized Distributor',
            basis: 'MANUAL',
            requestedQty: q,
            estimatedCost: q * r,
            status: 'DRAFT',
          });
        }
      });
      if (!added.length) throw new Error('No request rows found in CSV.');
      const updated = [...added, ...requests];
      setRequests(updated);
      saveErpList(ERP_STORAGE_KEYS.PO_REQUESTS, updated);
      showToast('Requests Uploaded', `Imported ${added.length} purchase request(s).`, 'success');
    } catch (err: any) {
      showToast('Upload Failed', err?.message || 'Invalid CSV.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const exportMasterReport = (kind: 'products' | 'shelf' | 'suppliers' | 'operators') => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'products') {
      exportInventoryValuationCsv(medicines);
    } else if (kind === 'shelf') {
      downloadCsv(
        `medisync-shelf-stock-${stamp}.csv`,
        ['Shelf / Location', 'SKUs', 'Total Units', 'Cost Value (INR)', 'Retail Value (INR)'],
        shelfRows.map((r) => [r.shelf, r.skus, r.units, r.costValue.toFixed(2), r.retailValue.toFixed(2)])
      );
    } else if (kind === 'suppliers') {
      downloadCsv(
        `medisync-suppliers-master-${stamp}.csv`,
        ['Name', 'Phone', 'Email', 'GST', 'Status'],
        suppliers.map((s) => [s.name, s.phone, s.email, s.gstin || s.gstNumber || '', s.status || 'Active'])
      );
    } else {
      downloadCsv(
        `medisync-operators-master-${stamp}.csv`,
        ['Operator Name', 'Email', 'Role', 'Pharmacy'],
        [[user?.name || 'Pharmacist', user?.email || '', user?.role || 'pharmacist', user?.pharmacyName || 'MediSync']]
      );
    }
    showToast('Exported', `${kind.toUpperCase()} master report downloaded.`, 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#B6C6D8] rounded-sm p-3.5 shadow-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-[#0F3D6E] uppercase tracking-wide flex items-center gap-2">
            <FileBarChart2 className="w-5 h-5 text-[#1D4ED8]" />
            05 · TradePlus Reports Center &amp; 01 · Auto-Indent Purchase Requests
          </h1>
          <p className="text-[11px] text-brand-muted mt-0.5">
            Shelf-wise stock, product-wise profit %, automatic out-of-stock purchase requests (min/max, sales-wise, distributor-wise), master data exports, and GST reports.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon={<Download className="w-3.5 h-3.5" />}
          onClick={() => exportSalesGstCsv(bills)}
        >
          Export Sales GST CSV
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-[#F1F5F9] p-1.5 border border-[#CBD5E1] rounded-sm">
        {[
          { id: 'shelf', label: 'Shelf-Wise Stock', icon: Layers },
          { id: 'profit', label: 'Product-Wise Profit %', icon: TrendingUp },
          { id: 'oos', label: `Out-of-Stock & Purchase Requests (${oosProducts.length})`, icon: ShoppingCart },
          { id: 'master', label: 'Master Data Exports', icon: Database },
          { id: 'catalog', label: 'All Reports Hub', icon: FileBarChart2 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as ReportTab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-sm border transition-colors ${
                activeTab === t.id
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

      {/* SHELF-WISE STOCK */}
      {activeTab === 'shelf' && (
        <Card
          title="Shelf-Wise Stock Report"
          subtitle="Stock counts and asset values grouped by rack/shelf"
          action={
            <Button variant="outline" size="sm" icon={<Download className="w-3.5 h-3.5" />} onClick={() => exportMasterReport('shelf')}>
              Export CSV
            </Button>
          }
          noPadding
        >
          <table className="w-full text-left text-xs">
            <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
              <tr>
                <th className="px-3 py-2">Shelf / Rack Location</th>
                <th className="px-3 py-2 text-right">SKUs</th>
                <th className="px-3 py-2 text-right">Total Units</th>
                <th className="px-3 py-2 text-right">Cost Value</th>
                <th className="px-3 py-2 text-right">Retail Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {shelfRows.length === 0 ? (
                <tr><td colSpan={5} className="px-3 py-8 text-center text-brand-muted">Add medicines to generate shelf-wise stock report.</td></tr>
              ) : (
                shelfRows.map((r) => (
                  <tr key={r.shelf} className="hover:bg-[#EFF6FF]">
                    <td className="px-3 py-2 font-bold text-[#0F3D6E]">{r.shelf}</td>
                    <td className="px-3 py-2 text-right font-mono">{r.skus}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">{r.units}</td>
                    <td className="px-3 py-2 text-right font-mono">₹{r.costValue.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">₹{r.retailValue.toFixed(2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      )}

      {/* PRODUCT-WISE PROFIT % */}
      {activeTab === 'profit' && (
        <Card
          title="Product-Wise Profit Margin (%)"
          subtitle="Ranked from highest to lowest margin between purchase rate & MRP"
          noPadding
        >
          <table className="w-full text-left text-xs">
            <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
              <tr>
                <th className="px-3 py-2">Medicine</th>
                <th className="px-3 py-2">Salt</th>
                <th className="px-3 py-2 text-right">Stock</th>
                <th className="px-3 py-2 text-right">Cost</th>
                <th className="px-3 py-2 text-right">MRP</th>
                <th className="px-3 py-2 text-right">Profit / Unit</th>
                <th className="px-3 py-2 text-right">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {profitRows.length === 0 ? (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-brand-muted">No medicines found yet.</td></tr>
              ) : (
                profitRows.map((p) => (
                  <tr key={p.name} className="hover:bg-[#EFF6FF]">
                    <td className="px-3 py-2 font-semibold">{p.name}</td>
                    <td className="px-3 py-2 text-slate-500">{p.generic}</td>
                    <td className="px-3 py-2 text-right font-mono">{p.stock}</td>
                    <td className="px-3 py-2 text-right font-mono">₹{p.cost.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono">₹{p.mrp.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">₹{p.profit.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-[#0F3D6E]">{p.pct.toFixed(1)}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      )}

      {/* AUTO OUT-OF-STOCK & PURCHASE REQUESTS (MODULE 01) */}
      {activeTab === 'oos' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#B6C6D8] rounded-sm p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#0F3D6E]">Raise Basis:</span>
              <select
                value={basisFilter}
                onChange={(e) => setBasisFilter(e.target.value as any)}
                className="border border-[#9FB3C8] rounded-sm px-2 py-1"
              >
                <option value="MIN_MAX">Min / Max Stock Level</option>
                <option value="SALES_WISE">Sales-Wise Velocity</option>
                <option value="DISTRIBUTOR_WISE">Distributor-Wise</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-[#9FB3C8] rounded-sm font-semibold cursor-pointer hover:bg-[#EFF6FF]">
                <input type="file" accept=".csv" onChange={handleUploadRequestsCsv} className="hidden" />
                <Upload className="w-3.5 h-3.5 text-[#0F3D6E]" />
                Upload Requests CSV
              </label>
              <Button
                variant="outline"
                size="sm"
                icon={<Download className="w-3.5 h-3.5" />}
                onClick={() => {
                  downloadCsv(
                    `medisync-purchase-requests-${new Date().toISOString().slice(0, 10)}.csv`,
                    ['Medicine', 'Distributor', 'Qty', 'Est Cost (INR)', 'Basis', 'Status'],
                    requests.map((r) => [r.medicineName, r.distributorName, r.requestedQty, r.estimatedCost.toFixed(2), r.basis, r.status])
                  );
                  showToast('Exported', 'Purchase requests CSV downloaded.', 'success');
                }}
              >
                Download Requests CSV
              </Button>
            </div>
          </div>

          <Card title="Automatic Out-of-Stock & Low-Stock Products" subtitle="Products at or below min reorder level" noPadding>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
                <tr>
                  <th className="px-3 py-2">Medicine</th>
                  <th className="px-3 py-2 text-right">Stock / Min</th>
                  <th className="px-3 py-2 text-right">Est. Cost</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {oosProducts.length === 0 ? (
                  <tr><td colSpan={4} className="px-3 py-8 text-center text-brand-muted">All products are currently above minimum stock levels.</td></tr>
                ) : (
                  oosProducts.map((m) => (
                    <tr key={m.id || m._id} className="hover:bg-amber-50/40">
                      <td className="px-3 py-2 font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                        {m.name}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-rose-700">
                        {m.totalStock} / {m.minStockAlert || 20}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">₹{(m.purchasePrice || 0).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right">
                        <Button
                          variant="primary"
                          size="sm"
                          icon={<Plus className="w-3 h-3" />}
                          onClick={() =>
                            handleRaisePurchaseRequest(
                              m.name,
                              Math.max(20, (m.minStockAlert || 20) * 2 - (m.totalStock || 0)),
                              m.purchasePrice || 0,
                              suppliers[0]?.name || 'Authorized Distributor'
                            )
                          }
                        >
                          Raise Request
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>

          <Card title={`Tracked Purchase Requests (${requests.length})`} noPadding>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
                <tr>
                  <th className="px-3 py-2">Request #</th>
                  <th className="px-3 py-2">Medicine</th>
                  <th className="px-3 py-2">Distributor</th>
                  <th className="px-3 py-2">Basis</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {requests.length === 0 ? (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-brand-muted">No purchase requests raised yet.</td></tr>
                ) : (
                  requests.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-mono font-bold text-[#0F3D6E]">{r.requestNumber}</td>
                      <td className="px-3 py-2 font-semibold">{r.medicineName}</td>
                      <td className="px-3 py-2 text-slate-600">{r.distributorName}</td>
                      <td className="px-3 py-2 text-[10px] font-bold">{r.basis.replace('_', ' ')}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold">{r.requestedQty}</td>
                      <td className="px-3 py-2">
                        <select
                          value={r.status}
                          onChange={(e) => {
                            const updated = requests.map((x) =>
                              x.id === r.id ? { ...x, status: e.target.value as any } : x
                            );
                            setRequests(updated);
                            saveErpList(ERP_STORAGE_KEYS.PO_REQUESTS, updated);
                          }}
                          className="border border-slate-300 rounded-sm px-1.5 py-0.5 text-[10px] font-bold"
                        >
                          <option value="DRAFT">DRAFT</option>
                          <option value="SENT">SENT</option>
                          <option value="ORDERED">ORDERED</option>
                          <option value="RECEIVED">RECEIVED</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {/* MASTER DATA EXPORTS */}
      {activeTab === 'master' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { key: 'products', title: 'Products Master', desc: 'All medicines, generic salts, GST, MRP & stock' },
            { key: 'shelf', title: 'Shelf / Rack Master', desc: 'Rack-wise SKU counts & inventory value' },
            { key: 'suppliers', title: 'Suppliers / Distributors', desc: 'Directory, GSTIN, contacts & status' },
            { key: 'operators', title: 'Operators & Salesmen', desc: 'Active staff account & role directory' },
          ].map((m) => (
            <Card key={m.key} title={m.title} subtitle={m.desc}>
              <Button variant="primary" size="sm" icon={<Download className="w-3.5 h-3.5" />} className="w-full" onClick={() => exportMasterReport(m.key as any)}>
                Download CSV
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* ALL REPORTS QUICK CATALOG */}
      {activeTab === 'catalog' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {[
            { title: 'Sales & GST Register', action: () => exportSalesGstCsv(bills) },
            { title: 'Doctor-Wise Sales Summary', action: () => exportDoctorSummaryCsv(bills) },
            { title: 'Inventory Valuation Report', action: () => exportInventoryValuationCsv(medicines) },
            { title: 'Shelf-Wise Stock Report', action: () => exportMasterReport('shelf') },
            { title: 'Distributor Master Statement', action: () => exportMasterReport('suppliers') },
            { title: 'Operators & Salesmen Master', action: () => exportMasterReport('operators') },
          ].map((rep) => (
            <Card key={rep.title} title={rep.title}>
              <Button variant="outline" size="sm" icon={<Download className="w-3.5 h-3.5" />} onClick={rep.action} className="w-full">
                Export Excel / CSV
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
export default ReportsCenterPage;

