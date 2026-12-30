import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Receipt,
  Printer,
  CheckCircle2,
  CreditCard,
  Smartphone,
  Banknote,
  RotateCcw,
  Clock,
  Building2,
  X,
  AlertCircle,
  FileText,
  Calendar,
  Sparkles,
  Share2,
  ShieldAlert,
  Scissors,
  BookOpen,
  Check,
  Zap,
  Download,
  MessageCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Bill, Medicine, Batch } from '../types';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { Modal } from '../components/common/Modal';
import { EmptyState } from '../components/common/EmptyState';
import { useToast } from '../context/ToastContext';
import { billingApi } from '../services/billingApi';
import { medicineApi } from '../services/medicineApi';
import { calculateBillTotals, getItemDisplayAmount } from '../utils/billingCalculator';
import { exportSalesGstCsv, buildWhatsAppRefillUrl } from '../utils/reportExporter';
import { buildReceiptWhatsAppUrl } from '../utils/whatsappHelper';

const isBatchExpired = (expiryDate?: string) => {
  if (!expiryDate) return false;
  const exp = new Date(expiryDate);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return exp.getTime() < startOfToday.getTime();
};

export const BillingPage: React.FC = () => {
  const { user } = useAuth();
  const { createBill: createLocalBill, medicines: localMedicines } = useApp();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'pos' | 'history'>('pos');

  // Medicines Catalog for POS
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [salesHistory, setSalesHistory] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [historySearch, setHistorySearch] = useState('');

  // Customer & Bill Details
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Card' | 'UPI' | 'Insurance' | 'Credit / Khata'>('UPI');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [taxMode, setTaxMode] = useState<'inclusive' | 'exclusive'>('inclusive');
  const [billingChannel, setBillingChannel] = useState<'Counter' | 'Outstation' | 'Hospital' | 'Institutional'>('Counter');
  const [receiptFormat, setReceiptFormat] = useState<'thermal' | 'standard'>('thermal');

  // Loose Tablet vs Strip selection state per medicine card
  const [cardDispenseUnit, setCardDispenseUnit] = useState<Record<string, 'STRIP' | 'TABLET'>>({});

  // Khata (Store Credit) Ledger persistent store
  const [khataLedger, setKhataLedger] = useState<Record<string, { name: string; phone: string; balance: number }>>(() => {
    try {
      const saved = localStorage.getItem('pharmaflow_v2_khata_ledger');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Cart State with Loose Tablet & Tax support
  const [cart, setCart] = useState<
    Array<{
      medicine: Medicine;
      selectedBatch: Batch;
      quantity: number; // In strips or fraction of strip
      dispenseUnit: 'STRIP' | 'TABLET';
      packSize: number;
      looseQuantity: number;
      unitPrice: number;
      taxPercent: number;
    }>
  >([]);

  // Generated Invoice for modal
  const [completedBill, setCompletedBill] = useState<Bill | null>(null);
  const [submittingBill, setSubmittingBill] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Return Processing State
  const [returnInvoice, setReturnInvoice] = useState<Bill | null>(null);
  const [returnItems, setReturnItems] = useState<
    Array<{
      saleItemId: string;
      medicineName: string;
      batchNumber: string;
      unitPrice: number;
      maxReturnable: number;
      returnQuantity: number;
      condition: 'SELLABLE' | 'DAMAGED' | 'EXPIRED' | 'NON_RESELLABLE';
    }>
  >([]);
  const [returnReason, setReturnReason] = useState('Customer returned unopened product');
  const [submittingReturn, setSubmittingReturn] = useState(false);

  // Fetch medicines and sales
  const fetchAll = async () => {
    setLoading(true);
    try {
      const [medRes, salesRes] = await Promise.all([
        medicineApi.getMedicines({ limit: 300 }),
        billingApi.getSales({ limit: 100 }),
      ]);
      const fetchedMeds = medRes?.data?.medicines || medRes?.medicines || [];
      setMedicines(fetchedMeds.length > 0 ? fetchedMeds : localMedicines);
      setSalesHistory(salesRes?.data?.sales || salesRes?.sales || []);
    } catch (err) {
      console.warn('Failed to load billing data from server, using local store:', err);
      setMedicines(localMedicines);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, [localMedicines]);

  const categories = useMemo(() => {
    const list = Array.from(new Set(medicines.map((m) => m.category)));
    return ['All', ...list];
  }, [medicines]);

  // Filtered available medicines
  const availableMedicines = useMemo(() => {
    return medicines.filter((m) => {
      const term = searchTerm.toLowerCase();
      const matchesSearch =
        !term ||
        m.name.toLowerCase().includes(term) ||
        m.genericName.toLowerCase().includes(term) ||
        (m.barcode && m.barcode.includes(term)) ||
        (m.batches && m.batches.some((b) => b.batchNumber.toLowerCase().includes(term)));

      const matchesCat = selectedCategory === 'All' || m.category === selectedCategory;
      return matchesSearch && matchesCat;
    });
  }, [medicines, searchTerm, selectedCategory]);

  // Instant Salt / Generic Alternative Suggestions when searched medicine is OOS
  const substituteSuggestions = useMemo(() => {
    if (!searchTerm.trim() || searchTerm.trim().length < 2) return [];
    const term = searchTerm.toLowerCase();

    // Check if searched term matches out-of-stock medicines
    const oosMeds = medicines.filter((m) => {
      const matchesSearch =
        m.name.toLowerCase().includes(term) || m.genericName.toLowerCase().includes(term);
      const isOos = m.totalStock <= 0 || !m.batches || m.batches.every((b) => b.quantity <= 0);
      return matchesSearch && isOos;
    });

    if (oosMeds.length === 0) return [];

    const found: Array<{ original: Medicine; substitutes: Medicine[] }> = [];
    oosMeds.forEach((oos) => {
      const activeSalt = oos.genericName.trim().toLowerCase();
      if (!activeSalt) return;
      const substitutes = medicines.filter(
        (m) =>
          (m._id || m.id) !== (oos._id || oos.id) &&
          m.genericName.trim().toLowerCase() === activeSalt &&
          m.totalStock > 0 &&
          m.batches?.some((b) => b.quantity > 0)
      );
      if (substitutes.length > 0) {
        found.push({ original: oos, substitutes });
      }
    });

    return found;
  }, [medicines, searchTerm]);

  // Schedule H / H1 / Prescription items in active cart
  const scheduledItemsInCart = useMemo(() => {
    return cart.filter(
      (item) =>
        item.medicine.prescriptionRequired ||
        item.medicine.scheduleType === 'Schedule H' ||
        item.medicine.scheduleType === 'Schedule H1' ||
        item.medicine.scheduleType === 'Schedule X'
    );
  }, [cart]);

  // Add to cart with automated FEFO batch resolution, expired-batch blocking, loose tablets, and tax support
  const handleAddToCart = (medicine: Medicine, qtyToAdd: number = 1, unit: 'STRIP' | 'TABLET' = 'STRIP') => {
    const inStockBatches = (medicine.batches || []).filter((b) => b.quantity > 0);
    const activeBatches = inStockBatches
      .filter((b) => !isBatchExpired(b.expiryDate))
      .sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());

    if (activeBatches.length === 0) {
      if (inStockBatches.length > 0) {
        showToast(
          'Expired Batch Blocked',
          `All remaining stock of ${medicine.name} is expired and blocked from sale for patient safety.`,
          'error'
        );
      } else {
        showToast('Out of Stock', `Cannot add ${medicine.name}: Currently out of stock.`, 'error');
      }
      return;
    }

    const fefoBatch = activeBatches[0];
    const packSize = medicine.packSize || 10;
    const isTablet = unit === 'TABLET';
    const stripPrice = fefoBatch.sellingPrice || medicine.sellingPrice || 20;
    const unitPrice = isTablet ? Number((stripPrice / packSize).toFixed(2)) : stripPrice;
    const stripQuantityDeduction = isTablet ? Number((qtyToAdd / packSize).toFixed(3)) : qtyToAdd;

    const existingIndex = cart.findIndex(
      (item) =>
        (item.medicine._id || item.medicine.id) === (medicine._id || medicine.id) &&
        item.selectedBatch.batchNumber === fefoBatch.batchNumber &&
        item.dispenseUnit === unit
    );

    const maxAllowedStrips = fefoBatch.quantity;
    const maxAllowedTabs = Math.floor(maxAllowedStrips * packSize);

    if (existingIndex !== -1) {
      const existing = cart[existingIndex];
      if (isTablet) {
        const newTabs = existing.looseQuantity + qtyToAdd;
        if (newTabs > maxAllowedTabs) {
          showToast('Stock Limit Reached', `Maximum ${maxAllowedTabs} tablets available in Batch ${fefoBatch.batchNumber}.`, 'warning');
          return;
        }
        const updated = [...cart];
        updated[existingIndex].looseQuantity = newTabs;
        updated[existingIndex].quantity = Number((newTabs / packSize).toFixed(3));
        setCart(updated);
        showToast('Cart Updated', `Set ${medicine.name} to ${newTabs} tablets.`, 'info');
      } else {
        const newQty = existing.quantity + qtyToAdd;
        if (newQty > maxAllowedStrips) {
          showToast('Stock Limit Reached', `Maximum ${maxAllowedStrips} strips available in Batch ${fefoBatch.batchNumber}.`, 'warning');
          return;
        }
        const updated = [...cart];
        updated[existingIndex].quantity = newQty;
        setCart(updated);
        showToast('Cart Updated', `Set ${medicine.name} to ${newQty} strips.`, 'info');
      }
    } else {
      setCart([
        ...cart,
        {
          medicine,
          selectedBatch: fefoBatch,
          quantity: stripQuantityDeduction,
          dispenseUnit: unit,
          packSize,
          looseQuantity: isTablet ? qtyToAdd : 0,
          unitPrice,
          taxPercent: medicine.gstRate !== undefined ? medicine.gstRate : 12,
        },
      ]);
      showToast('Added to Bill', `Added ${isTablet ? `${qtyToAdd} tabs` : `${qtyToAdd} strips`} of ${medicine.name}.`, 'success');
    }
  };

  const handleUpdateQty = (index: number, newQty: number) => {
    if (newQty <= 0) {
      setCart(cart.filter((_, i) => i !== index));
      return;
    }
    const item = cart[index];
    const maxStockStrips = item.selectedBatch.quantity;
    const maxStockTabs = Math.floor(maxStockStrips * item.packSize);

    const updated = [...cart];
    if (item.dispenseUnit === 'TABLET') {
      if (newQty > maxStockTabs) {
        showToast('Stock Limit', `Maximum ${maxStockTabs} tablets available.`, 'warning');
        updated[index].looseQuantity = maxStockTabs;
        updated[index].quantity = Number((maxStockTabs / item.packSize).toFixed(3));
      } else {
        updated[index].looseQuantity = newQty;
        updated[index].quantity = Number((newQty / item.packSize).toFixed(3));
      }
    } else {
      if (newQty > maxStockStrips) {
        showToast('Stock Limit', `Maximum ${maxStockStrips} strips available.`, 'warning');
        updated[index].quantity = maxStockStrips;
      } else {
        updated[index].quantity = newQty;
      }
    }
    setCart(updated);
  };

  // Switch Batch for a Cart Item (Manual Override, blocks expired batches)
  const handleSwitchBatch = (cartIndex: number, newBatchId: string) => {
    const item = cart[cartIndex];
    const newBatch = (item.medicine.batches || []).find((b) => (b._id || b.id) === newBatchId);
    if (!newBatch) return;

    if (isBatchExpired(newBatch.expiryDate)) {
      showToast(
        'Expired Batch Blocked',
        `Lot #${newBatch.batchNumber} has expired and cannot be billed.`,
        'error'
      );
      return;
    }

    const updated = [...cart];
    updated[cartIndex].selectedBatch = newBatch;
    updated[cartIndex].unitPrice = newBatch.sellingPrice || updated[cartIndex].unitPrice;
    if (updated[cartIndex].quantity > newBatch.quantity) {
      updated[cartIndex].quantity = Math.max(1, newBatch.quantity);
    }
    setCart(updated);
  };

  // TradePlus-style Same-Day Cash Tally / Day-End Summary
  const todayTally = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayBills = salesHistory.filter(
      (s) => new Date(s.createdAt || s.date || 0).getTime() >= startOfToday.getTime()
    );

    const byPayment: Record<string, number> = {
      Cash: 0,
      UPI: 0,
      Card: 0,
      Insurance: 0,
      Credit: 0,
    };
    let totalRevenue = 0;
    let totalGst = 0;
    let totalDiscount = 0;

    todayBills.forEach((b) => {
      const amt = Number(b.totalAmount || 0);
      totalRevenue += amt;
      totalGst += Number(b.taxAmount || 0);
      totalDiscount += Number(b.discountAmount || 0);
      const pm = b.paymentMethod === 'Credit / Khata' ? 'Credit' : b.paymentMethod || 'Cash';
      byPayment[pm] = (byPayment[pm] || 0) + amt;
    });

    return {
      count: todayBills.length,
      totalRevenue,
      totalGst,
      totalDiscount,
      byPayment,
      bills: todayBills,
    };
  }, [salesHistory]);

  // Doctor-wise / Patient-wise / Invoice search filter
  const filteredSalesHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return salesHistory;
    return salesHistory.filter(
      (s) =>
        (s.invoiceNumber || '').toLowerCase().includes(q) ||
        (s.customerName || '').toLowerCase().includes(q) ||
        (s.customerPhone || '').toLowerCase().includes(q) ||
        (s.doctorName || '').toLowerCase().includes(q) ||
        (s.paymentMethod || '').toLowerCase().includes(q)
    );
  }, [salesHistory, historySearch]);

  // Cart Financials using centralized, penny-perfect billing calculation
  const billTotals = useMemo(() => {
    return calculateBillTotals(cart, discountPercent, taxMode);
  }, [cart, discountPercent, taxMode]);

  const { subtotal, discountAmount, netPayable, taxableAmount, taxAmount, grandTotal, taxBreakdown } = billTotals;

  // Checkout & Submit Sale
  const handleCheckout = async () => {
    if (cart.length === 0) return;

    // 1. Regulatory Validation: Schedule H / H1 check
    if (scheduledItemsInCart.length > 0 && !doctorName.trim()) {
      showToast('Doctor Name Required', 'Schedule H / H1 drugs detected. Prescribing doctor name is required by law.', 'warning');
      const input = document.getElementById('doctor-name-input');
      input?.focus();
      return;
    }

    // 2. Customer validation for Credit / Khata
    if (paymentMethod === 'Credit / Khata' && (!customerName.trim() || customerName === 'Walk-in Customer' || !customerPhone.trim())) {
      showToast('Customer Details Required', 'Please provide customer name and phone number for Store Credit (Khata) records.', 'warning');
      return;
    }

    setSubmittingBill(true);
    setFeedback(null);

    const payload = {
      customerName: customerName.trim() || 'Walk-in Customer',
      customerPhone: customerPhone.trim(),
      doctorName: doctorName.trim(),
      discountPercent,
      paymentMethod,
      taxMode,
      items: cart.map((item) => ({
        medicineId: (item.medicine._id || item.medicine.id) as string,
        batchId: (item.selectedBatch._id || item.selectedBatch.id) as string,
        quantity: item.quantity,
        dispenseUnit: item.dispenseUnit,
        packSize: item.packSize,
        looseQuantity: item.looseQuantity,
        unitPrice: item.unitPrice,
        taxPercent: item.taxPercent,
      })),
    };

    let generatedBill: Bill | null = null;

    try {
      // Primary route: Backend API
      generatedBill = await billingApi.createSale(payload);
    } catch (err: any) {
      console.warn('Backend billing API failed or offline. Completing transaction in local resilient store:', err);
      // Fallback: Local offline execution
      const currentYear = new Date().getFullYear();
      const offlineInvoiceNum = `INV-${currentYear}-${Math.floor(1000 + Math.random() * 9000)}`;
      const offlineBill: Bill = {
        _id: `local-sale-${Date.now()}`,
        id: `local-sale-${Date.now()}`,
        invoiceNumber: offlineInvoiceNum,
        customerName: payload.customerName,
        customerPhone: payload.customerPhone,
        doctorName: payload.doctorName,
        discountPercent: payload.discountPercent,
        discountAmount,
        subtotal,
        taxAmount,
        totalAmount: grandTotal,
        paymentMethod: payload.paymentMethod as any,
        taxMode,
        status: 'COMPLETED',
        createdAt: new Date().toISOString(),
        pharmacistName: user?.name || 'Pharmacist',
        items: cart.map((it, idx) => ({
          _id: `item-${idx}`,
          medicineName: it.medicine.name,
          genericName: it.medicine.genericName,
          batchNumber: it.selectedBatch.batchNumber,
          expiryDate: it.selectedBatch.expiryDate,
          quantity: it.quantity,
          dispenseUnit: it.dispenseUnit,
          packSize: it.packSize,
          looseQuantity: it.looseQuantity,
          unitPrice: it.unitPrice,
          taxPercent: it.taxPercent,
          subtotal: it.dispenseUnit === 'TABLET' ? (it.looseQuantity || 1) * it.unitPrice : it.quantity * it.unitPrice,
        })),
      };

      try {
        createLocalBill(offlineBill);
      } catch (e) {
        console.error('Local bill record error:', e);
      }
      generatedBill = offlineBill;
    }

    if (generatedBill) {
      // Record Khata ledger if payment method is Credit
      if (paymentMethod === 'Credit / Khata' && customerPhone.trim()) {
        const phone = customerPhone.trim();
        const currentKhata = khataLedger[phone] || { name: customerName.trim(), phone, balance: 0 };
        const updatedLedger = {
          ...khataLedger,
          [phone]: {
            ...currentKhata,
            name: customerName.trim(),
            balance: Number((currentKhata.balance + grandTotal).toFixed(2)),
          },
        };
        setKhataLedger(updatedLedger);
        localStorage.setItem('pharmaflow_v2_khata_ledger', JSON.stringify(updatedLedger));
        showToast('Khata Ledger Updated', `Added ₹${grandTotal.toFixed(2)} to ${customerName}'s account. Total due: ₹${(currentKhata.balance + grandTotal).toFixed(2)}`, 'info');
      }

      setCompletedBill(generatedBill);
      showToast('Sale Completed', `Invoice ${generatedBill.invoiceNumber} recorded successfully.`, 'success');
      setCart([]);
      setCustomerName('Walk-in Customer');
      setCustomerPhone('');
      setDoctorName('');
      setDiscountPercent(0);
      fetchAll();
    }
    setSubmittingBill(false);
  };

  // Open Return Processing Modal
  const handleOpenReturnModal = (sale: Bill) => {
    setReturnInvoice(sale);
    setReturnReason('Customer returned unopened product');

    const defaultReturnItems = sale.items.map((it) => {
      const isTablet = it.dispenseUnit === 'TABLET';
      const totalUnits = isTablet && it.looseQuantity && it.looseQuantity > 0 ? it.looseQuantity : it.quantity;
      const maxReturnable = totalUnits - (it.quantityReturned || 0);
      return {
        saleItemId: it._id || '',
        medicineName: `${it.medicineName} (${isTablet ? 'Tablets' : 'Strips'})`,
        batchNumber: it.batchNumber,
        unitPrice: it.unitPrice,
        maxReturnable,
        returnQuantity: 0,
        condition: 'SELLABLE' as const,
      };
    });

    setReturnItems(defaultReturnItems);
  };

  // Submit Sale Return
  const handleSubmitReturn = async () => {
    if (!returnInvoice) return;
    const itemsToReturn = returnItems.filter((i) => i.returnQuantity > 0);
    if (itemsToReturn.length === 0) {
      showToast('Items Required', 'Please specify a return quantity > 0 for at least one item.', 'warning');
      return;
    }

    setSubmittingReturn(true);
    try {
      await billingApi.processSaleReturn(returnInvoice._id || returnInvoice.id || '', {
        reason: returnReason,
        returnItems: itemsToReturn.map((it) => ({
          saleItemId: it.saleItemId,
          quantity: Number(it.returnQuantity),
          condition: it.condition,
        })),
      });

      setFeedback({ type: 'success', text: `Return processed on invoice ${returnInvoice.invoiceNumber}. Inventory restored accordingly.` });
      showToast('Return Processed', `Return processed on invoice ${returnInvoice.invoiceNumber}. Inventory updated.`, 'success');
      setReturnInvoice(null);
      fetchAll();
    } catch (err: any) {
      const msg = err?.toString() || 'Failed to process return.';
      showToast('Error', msg, 'error');
    } finally {
      setSubmittingReturn(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-brand-text flex items-center gap-2">
            <Receipt className="w-6 h-6 text-pharmagreen-600" />
            Point of Sale & Counter Billing
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            Real-time counter POS billing with automatic FEFO batch selection, instant receipt printing, and customer returns.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex border border-brand-border rounded-lg overflow-hidden bg-white text-xs">
            <button
              onClick={() => setActiveTab('pos')}
              className={`px-3 py-1.5 font-semibold transition-colors ${activeTab === 'pos' ? 'bg-pharmagreen-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              POS Billing
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`px-3 py-1.5 font-semibold transition-colors ${activeTab === 'history' ? 'bg-pharmagreen-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              Invoices & Returns ({salesHistory.length})
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div className={`p-3 rounded-lg border text-xs flex items-center justify-between ${feedback.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-gray-500 hover:text-gray-800"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* POS BILLING TAB */}
      {activeTab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Medicine Catalog Browser */}
          <div className="lg:col-span-7 space-y-4">
            {/* Search & Category Filter */}
            <div className="bg-white rounded-xl border border-brand-border p-3.5 flex flex-col sm:flex-row gap-3 shadow-2xs">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="Scan barcode or search medicine name / generic..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F8FAF9] border border-brand-border rounded-lg focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="text-xs bg-[#F8FAF9] border border-brand-border rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* Instant Salt / Generic Alternative Suggestions Banner */}
            {substituteSuggestions.map((subGroup, sIdx) => (
              <div key={sIdx} className="p-3.5 rounded-xl bg-amber-50/90 border-2 border-amber-300 text-xs space-y-2 mb-3 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-amber-900 font-bold">
                    <Sparkles className="w-4 h-4 text-amber-600" />
                    <span>"{subGroup.original.name}" is Out of Stock. Available Generic Alternatives ({subGroup.original.genericName}):</span>
                  </div>
                  <span className="text-[10px] bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded-full font-bold">
                    Same Active Salt
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {subGroup.substitutes.map((subMed) => (
                    <div key={subMed._id || subMed.id} className="p-2.5 bg-white rounded-lg border border-amber-200 flex items-center justify-between gap-2 shadow-2xs">
                      <div className="truncate">
                        <div className="font-bold text-gray-900 truncate">{subMed.name}</div>
                        <div className="text-[10px] text-gray-500 font-mono">
                          ₹{(subMed.sellingPrice ?? subMed.unitPrice ?? 20).toFixed(2)} • {subMed.totalStock} in stock
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddToCart(subMed, 1, 'STRIP')}
                        className="px-2.5 py-1 rounded bg-pharmagreen-700 text-white font-bold text-[10px] hover:bg-pharmagreen-800 flex items-center gap-1 shadow-2xs shrink-0"
                      >
                        <Plus className="w-3 h-3" /> Substitute & Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {/* Medicine Cards List */}
            {loading ? (
              <div className="text-center py-16 text-xs text-brand-muted">Loading medicines catalog...</div>
            ) : availableMedicines.length === 0 ? (
              <div className="bg-white rounded-xl border border-brand-border p-12 text-center text-xs text-brand-muted">
                No matching medicines found in catalog.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {availableMedicines.map((med) => {
                  const activeBatches = (med.batches || []).filter((b) => b.quantity > 0);
                  const totalStock = med.totalStock ?? activeBatches.reduce((acc, b) => acc + b.quantity, 0);
                  const isOutOfStock = totalStock <= 0 || activeBatches.length === 0;
                  const earliestBatch = activeBatches.sort(
                    (a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime()
                  )[0];
                  const inCartItem = cart.find(
                    (item) => (item.medicine._id || item.medicine.id) === (med._id || med.id)
                  );

                  const medIdKey = (med._id || med.id || '') as string;
                  const cardUnit = cardDispenseUnit[medIdKey] || 'STRIP';
                  const packSize = med.packSize || 10;
                  const stripPrice = med.sellingPrice ?? med.unitPrice ?? 20;
                  const tabPrice = Number((stripPrice / packSize).toFixed(2));
                  const isTabletForm = med.dosageForm === 'Tablet' || med.dosageForm === 'Capsule' || !med.dosageForm || med.unit === 'Strip';

                  return (
                    <div
                      key={medIdKey}
                      className={`p-3.5 rounded-xl border transition-all ${
                        isOutOfStock
                          ? 'bg-gray-50 border-gray-200 opacity-60'
                          : inCartItem
                          ? 'bg-emerald-50/40 border-pharmagreen-400 shadow-2xs'
                          : 'bg-white border-brand-border hover:border-pharmagreen-400 hover:shadow-2xs'
                      }`}
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div className="truncate">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="font-bold text-gray-900 text-xs truncate" title={med.name}>
                              {med.name}
                            </h3>
                            {med.scheduleType && med.scheduleType !== 'General' && (
                              <span className="text-[9px] bg-red-100 text-red-800 font-extrabold px-1.5 py-0.2 rounded border border-red-200">
                                Rx: {med.scheduleType}
                              </span>
                            )}
                            <span className="text-[9px] bg-gray-100 text-gray-600 font-mono px-1 py-0.2 rounded">
                              GST {med.gstRate ?? 12}%
                            </span>
                          </div>
                          <span className="text-[10px] text-gray-500 truncate block mt-0.5">
                            {med.genericName} • Pack: {packSize} tabs
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-bold text-xs text-pharmagreen-800 font-mono block">
                            ₹{cardUnit === 'TABLET' ? tabPrice.toFixed(2) : stripPrice.toFixed(2)}
                          </span>
                          <span className="text-[9px] text-brand-muted font-mono">
                            {cardUnit === 'TABLET' ? '/tab' : '/strip'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 pt-2 border-t border-gray-100 flex items-center justify-between text-[11px]">
                        <span className={`font-semibold ${isOutOfStock ? 'text-red-600' : 'text-gray-700'}`}>
                          {isOutOfStock ? '0 in stock' : `${totalStock} in stock`}
                        </span>

                        {inCartItem && (
                          <span className="text-[10px] font-bold text-pharmagreen-700 bg-pharmagreen-100 px-1.5 py-0.5 rounded">
                            {inCartItem.dispenseUnit === 'TABLET' ? `${inCartItem.looseQuantity} tabs in bill` : `${inCartItem.quantity} strips in bill`}
                          </span>
                        )}
                        {!inCartItem && earliestBatch && !isOutOfStock && (
                          <span className="text-[10px] text-gray-500 font-mono">
                            Lot #{earliestBatch.batchNumber}
                          </span>
                        )}
                      </div>

                      {!isOutOfStock && (
                        <div className="mt-2.5 pt-2 border-t border-dashed border-gray-200 space-y-2">
                          {/* Unit Toggle: Strip vs Loose Tablets */}
                          {isTabletForm && (
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-gray-500 font-medium">Dispense Mode:</span>
                              <div className="flex bg-gray-100 p-0.5 rounded-lg border border-gray-200">
                                <button
                                  type="button"
                                  onClick={() => setCardDispenseUnit({ ...cardDispenseUnit, [medIdKey]: 'STRIP' })}
                                  className={`px-2 py-0.5 rounded font-bold transition-all ${cardUnit === 'STRIP' ? 'bg-white text-pharmagreen-800 shadow-2xs' : 'text-gray-600 hover:text-gray-900'}`}
                                >
                                  Whole Strip
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCardDispenseUnit({ ...cardDispenseUnit, [medIdKey]: 'TABLET' })}
                                  className={`px-2 py-0.5 rounded font-bold transition-all ${cardUnit === 'TABLET' ? 'bg-white text-pharmagreen-800 shadow-2xs' : 'text-gray-600 hover:text-gray-900'}`}
                                >
                                  Loose Tabs
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Action Buttons based on mode */}
                          <div className="flex items-center gap-1.5">
                            {cardUnit === 'STRIP' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleAddToCart(med, 1, 'STRIP')}
                                  className="flex-1 py-1 px-2 rounded-md bg-pharmagreen-50 hover:bg-pharmagreen-100 text-pharmagreen-700 text-[11px] font-bold border border-pharmagreen-200 text-center transition-colors flex items-center justify-center gap-1"
                                >
                                  <Plus className="w-3 h-3" /> +1 Strip
                                </button>
                                <div className="flex items-center gap-1">
                                  {[2, 3, 4].map((qty) => (
                                    <button
                                      key={qty}
                                      type="button"
                                      disabled={totalStock < qty}
                                      onClick={() => handleAddToCart(med, qty, 'STRIP')}
                                      className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors ${
                                        totalStock >= qty
                                          ? 'bg-white hover:bg-pharmagreen-50 text-gray-700 border-gray-200 hover:border-pharmagreen-300'
                                          : 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed opacity-50'
                                      }`}
                                      title={`Add ${qty} strips`}
                                    >
                                      +{qty}
                                    </button>
                                  ))}
                                </div>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleAddToCart(med, 2, 'TABLET')}
                                  className="flex-1 py-1 px-2 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold border border-amber-200 text-center transition-colors flex items-center justify-center gap-1"
                                >
                                  <Scissors className="w-3 h-3" /> +2 Tabs
                                </button>
                                <div className="flex items-center gap-1">
                                  {[4, 6, 10].map((tabQty) => (
                                    <button
                                      key={tabQty}
                                      type="button"
                                      onClick={() => handleAddToCart(med, tabQty, 'TABLET')}
                                      className="px-2 py-1 rounded-md text-[10px] font-bold bg-white hover:bg-amber-50 text-gray-700 border border-gray-200 hover:border-amber-300 transition-colors"
                                      title={`Add ${tabQty} loose tablets`}
                                    >
                                      +{tabQty}t
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Active Bill & Cart */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white rounded-xl border border-brand-border p-4 shadow-sm space-y-4 sticky top-4">
              <div className="flex items-center justify-between border-b border-brand-border pb-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-gray-800 flex items-center gap-1.5">
                  <Receipt className="w-4 h-4 text-pharmagreen-600" />
                  Active Invoice Cart ({cart.length} items)
                </h2>
                {cart.length > 0 && (
                  <button
                    onClick={() => setCart([])}
                    className="text-[11px] text-red-500 hover:text-red-700 font-medium"
                  >
                    Clear Cart
                  </button>
                )}
              </div>

              {/* Schedule H / H1 Regulatory Compliance Warning Banner */}
              {scheduledItemsInCart.length > 0 && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-900 text-[11px] flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                  <span>
                    <strong>Schedule H / H1 Item in Cart:</strong> Doctor Name is required by law for drug register records.
                  </span>
                </div>
              )}

              {/* Billing Channel & Special Hospital/Institutional Rates (Module 02 · Sales) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-[#0F3D6E]">
                  <span>Billing Type</span>
                  {(billingChannel === 'Hospital' || billingChannel === 'Institutional') && (
                    <span className="text-emerald-700">Special Rate ({discountPercent}% off)</span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1 text-[10px] font-bold">
                  {(['Counter', 'Outstation', 'Hospital', 'Institutional'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => {
                        setBillingChannel(ch);
                        if (ch === 'Hospital') {
                          setDiscountPercent(10);
                          showToast('Hospital Rate Applied', 'Special 10% hospital rate applied automatically.', 'info');
                        } else if (ch === 'Institutional') {
                          setDiscountPercent(12);
                          showToast('Institutional Rate Applied', 'Special 12% institutional rate applied automatically.', 'info');
                        } else if (ch === 'Counter') {
                          setDiscountPercent(0);
                        }
                      }}
                      className={`py-1 rounded-sm border transition-colors ${
                        billingChannel === ch
                          ? 'bg-[#0F3D6E] text-white border-[#0B2A4A]'
                          : 'bg-white text-slate-600 border-[#CBD5E1] hover:bg-[#EFF6FF]'
                      }`}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>

              {/* Customer Info Form */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <input
                    type="text"
                    placeholder="Customer Name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full bg-[#F8FAF9] border border-brand-border rounded px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    placeholder="Customer Phone"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full bg-[#F8FAF9] border border-brand-border rounded px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                  />
                </div>
                <div className="col-span-2">
                  <input
                    id="doctor-name-input"
                    type="text"
                    placeholder={
                      scheduledItemsInCart.length > 0
                        ? 'Prescribing Doctor Name * (Required for Schedule H/H1)'
                        : 'Prescribing Doctor Name (Optional)'
                    }
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    className={`w-full bg-[#F8FAF9] border rounded px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 ${
                      scheduledItemsInCart.length > 0 && !doctorName.trim()
                        ? 'border-red-400 bg-red-50/40 focus:ring-red-500 text-red-900 font-medium placeholder-red-400'
                        : 'border-brand-border focus:ring-pharmagreen-500'
                    }`}
                  />
                </div>
                {/* Existing Customer Khata Balance Display */}
                {customerPhone && khataLedger[customerPhone.trim()] && (
                  <div className="col-span-2 px-2.5 py-1 bg-amber-50 border border-amber-200 rounded text-[10px] text-amber-900 flex items-center justify-between">
                    <span className="font-semibold flex items-center gap-1">
                      <BookOpen className="w-3 h-3 text-amber-700" /> Existing Khata Balance:
                    </span>
                    <span className="font-mono font-bold text-amber-950">
                      ₹{khataLedger[customerPhone.trim()].balance.toFixed(2)} due
                    </span>
                  </div>
                )}
              </div>

              {/* Cart Items List with Batch Override & Loose Tablet Controls */}
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {cart.length === 0 ? (
                  <div className="py-12 text-center text-xs text-brand-muted border border-dashed border-brand-border rounded-xl">
                    Cart is empty. Click medicines from the catalog to add items.
                  </div>
                ) : (
                  cart.map((item, idx) => {
                    const maxStockStrips = item.selectedBatch.quantity;
                    const maxStockTabs = Math.floor(maxStockStrips * item.packSize);
                    const isTab = item.dispenseUnit === 'TABLET';
                    const itemTotal = Number(
                      (isTab ? item.looseQuantity * item.unitPrice : item.quantity * item.unitPrice).toFixed(2)
                    );

                    return (
                      <div key={idx} className="p-3 bg-[#F8FAF9] rounded-lg border border-brand-border text-xs space-y-2">
                        <div className="flex justify-between items-start">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-gray-900 block">{item.medicine.name}</span>
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.2 rounded border ${
                                  isTab
                                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                                    : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                }`}
                              >
                                {isTab ? 'Loose Tabs' : 'Whole Strip'}
                              </span>
                            </div>
                            <span className="text-[10px] text-gray-500 font-mono">
                              ₹{item.unitPrice.toFixed(2)}/{isTab ? 'tab' : 'strip'} • {isTab ? `${maxStockTabs} tabs in batch` : `${maxStockStrips} in batch`}
                            </span>
                          </div>
                          <span className="font-bold font-mono text-gray-900 text-sm">
                            ₹{itemTotal.toFixed(2)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] gap-2 pt-1 border-t border-gray-100">
                          {/* Batch Selector Dropdown */}
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-brand-muted">Batch:</span>
                            <select
                              value={item.selectedBatch._id || item.selectedBatch.id}
                              onChange={(e) => handleSwitchBatch(idx, e.target.value)}
                              className="bg-white border border-brand-border rounded px-1.5 py-0.5 text-[10px] font-mono font-bold text-pharmagreen-800 focus:outline-none"
                            >
                              {(item.medicine.batches || [])
                                .filter((b) => b.quantity > 0)
                                .map((b) => {
                                  const expired = isBatchExpired(b.expiryDate);
                                  return (
                                    <option
                                      key={b._id || b.id}
                                      value={b._id || b.id}
                                      disabled={expired}
                                    >
                                      #{b.batchNumber} (Exp: {new Date(b.expiryDate).toLocaleDateString()}, {b.quantity} left){expired ? ' — EXPIRED BLOCKED' : ''}
                                    </option>
                                  );
                                })}
                            </select>
                          </div>

                          {/* Quantity Controls */}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(idx, (isTab ? item.looseQuantity : item.quantity) - 1)}
                              className="w-5 h-5 rounded bg-white border border-brand-border flex items-center justify-center hover:bg-gray-100 font-bold"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min="1"
                              max={isTab ? maxStockTabs : maxStockStrips}
                              value={isTab ? item.looseQuantity : item.quantity}
                              onChange={(e) => {
                                const val = parseInt(e.target.value);
                                if (!isNaN(val)) handleUpdateQty(idx, val);
                              }}
                              className="w-12 text-center font-bold font-mono bg-white border border-brand-border rounded py-0.5 text-xs focus:ring-1 focus:ring-pharmagreen-500"
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(idx, (isTab ? item.looseQuantity : item.quantity) + 1)}
                              className="w-5 h-5 rounded bg-white border border-brand-border flex items-center justify-center hover:bg-gray-100 font-bold"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(idx, 0)}
                              className="text-red-400 hover:text-red-600 p-0.5 ml-1"
                              title="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Quick Quantity Presets */}
                        <div className="flex items-center gap-1 pt-1">
                          <span className="text-[10px] text-gray-500">Quick:</span>
                          {(isTab ? [2, 4, 6, 10] : [1, 2, 3, 4]).map((q) => {
                            const currentVal = isTab ? item.looseQuantity : item.quantity;
                            const maxVal = isTab ? maxStockTabs : maxStockStrips;
                            return (
                              <button
                                key={q}
                                type="button"
                                disabled={maxVal < q}
                                onClick={() => handleUpdateQty(idx, q)}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border transition-colors ${
                                  currentVal === q
                                    ? 'bg-pharmagreen-600 text-white border-pharmagreen-600'
                                    : maxVal >= q
                                    ? 'bg-white text-gray-700 border-brand-border hover:bg-pharmagreen-50'
                                    : 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed opacity-50'
                                }`}
                              >
                                {q}{isTab ? 't' : ''}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Payment Method & Discount */}
              {cart.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-brand-border text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-brand-muted">Payment Method:</span>
                      <div className="flex gap-1.5 flex-wrap">
                        {(['UPI', 'Cash', 'Card', 'Credit / Khata'] as const).map((method) => (
                          <button
                            key={method}
                            onClick={() => setPaymentMethod(method)}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                              paymentMethod === method
                                ? 'bg-pharmagreen-600 text-white border-pharmagreen-600'
                                : 'bg-white text-gray-700 border-brand-border hover:bg-gray-50'
                            }`}
                          >
                            {method}
                          </button>
                        ))}
                      </div>
                    </div>
                    {paymentMethod === 'Credit / Khata' && (
                      <div className="text-[10px] text-amber-800 bg-amber-50 p-1.5 rounded border border-amber-200">
                        ⚡ Store Credit (Khata): Sale will be logged under customer's credit ledger.
                      </div>
                    )}
                  </div>

                  {/* Optional Discount Input */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-brand-muted">Discount (%):</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={discountPercent}
                      onChange={(e) => setDiscountPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                      className="w-16 bg-[#F8FAF9] border border-brand-border rounded px-2 py-1 text-xs text-right font-mono focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                    />
                  </div>

                  {/* Pricing / Tax Mode Switcher */}
                  <div className="flex items-center justify-between text-[11px] pt-1">
                    <span className="text-gray-600 font-medium">Pricing Mode:</span>
                    <div className="flex bg-gray-100 p-0.5 rounded border border-brand-border">
                      <button
                        type="button"
                        onClick={() => setTaxMode('inclusive')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                          taxMode === 'inclusive' ? 'bg-white text-pharmagreen-800 shadow-2xs' : 'text-gray-500 hover:text-gray-700'
                        }`}
                        title="Retail standard: Printed MRP already includes GST"
                      >
                        MRP (Tax-Inclusive)
                      </button>
                      <button
                        type="button"
                        onClick={() => setTaxMode('exclusive')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                          taxMode === 'exclusive' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500 hover:text-gray-700'
                        }`}
                        title="B2B standard: GST added on top of taxable rate"
                      >
                        + GST Extra
                      </button>
                    </div>
                  </div>

                  {/* Financial Summary Breakdown with item-level GST */}
                  <div className="space-y-1.5 text-xs pt-2 border-t border-brand-border">
                    <div className="flex justify-between text-gray-600">
                      <span>Subtotal ({cart.length} line items):</span>
                      <span className="font-mono font-medium">₹{subtotal.toFixed(2)}</span>
                    </div>
                    {discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-700 font-medium">
                        <span>Discount ({discountPercent}%):</span>
                        <span className="font-mono">-₹{discountAmount.toFixed(2)}</span>
                      </div>
                    )}
                    {taxMode === 'exclusive' ? (
                      <>
                        <div className="flex justify-between text-gray-600">
                          <span>Taxable Amount:</span>
                          <span className="font-mono">₹{taxableAmount.toFixed(2)}</span>
                        </div>
                        {Object.entries(taxBreakdown).map(([rate, amt]) => (
                          <div key={rate} className="flex justify-between text-gray-500 text-[11px]">
                            <span>GST ({rate}%):</span>
                            <span className="font-mono text-gray-800">+₹{amt.toFixed(2)}</span>
                          </div>
                        ))}
                      </>
                    ) : (
                      <div className="flex justify-between text-gray-500 text-[11px]">
                        <span>Included GST (MRP):</span>
                        <span className="font-mono text-gray-700">₹{taxAmount.toFixed(2)}</span>
                      </div>
                    )}

                    <div className="flex justify-between font-bold text-sm text-gray-900 pt-2 border-t border-brand-border">
                      <span>Total Due:</span>
                      <span className="text-pharmagreen-800 font-mono text-base">₹{grandTotal.toFixed(2)}</span>
                    </div>
                  </div>

                  <Button
                    variant="primary"
                    size="md"
                    loading={submittingBill}
                    onClick={handleCheckout}
                    className="w-full text-xs font-bold bg-pharmagreen-700 hover:bg-pharmagreen-800"
                  >
                    Deduct Stock & Complete Bill (₹{grandTotal.toFixed(2)})
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SALES HISTORY, DAY-END TALLY & RETURNS TAB */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          {/* TradePlus-style Same-Day Cash Tally */}
          <div className="bg-white rounded-xl border border-brand-border p-4 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  <Banknote className="w-4 h-4 text-pharmagreen-600" />
                  Same-Day Cash Tally & Day-End Summary
                </h2>
                <p className="text-[11px] text-brand-muted mt-0.5">
                  Live breakdown of today&apos;s counter collections, GST, discounts, and credit (Khata) bills.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                icon={<Download className="w-3.5 h-3.5" />}
                onClick={() => {
                  const targetBills = filteredSalesHistory.length > 0 ? filteredSalesHistory : salesHistory;
                  if (targetBills.length === 0) {
                    showToast('No Bills to Export', 'Complete a sale first before exporting.', 'warning');
                    return;
                  }
                  exportSalesGstCsv(targetBills);
                  showToast('GST Register Exported', `Downloaded ${targetBills.length} invoice(s) as Tally-ready CSV.`, 'success');
                }}
              >
                Export GST CSV
              </Button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-pharmagreen-50 border border-pharmagreen-100">
                <div className="text-[10px] font-semibold text-pharmagreen-700 uppercase">Today Total ({todayTally.count})</div>
                <div className="text-sm font-bold text-pharmagreen-900 font-mono mt-0.5">₹{todayTally.totalRevenue.toFixed(2)}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F8FAF9] border border-brand-border">
                <div className="text-[10px] font-semibold text-gray-500 uppercase">Cash</div>
                <div className="text-sm font-bold text-gray-900 font-mono mt-0.5">₹{(todayTally.byPayment.Cash || 0).toFixed(2)}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F8FAF9] border border-brand-border">
                <div className="text-[10px] font-semibold text-gray-500 uppercase">UPI / QR</div>
                <div className="text-sm font-bold text-gray-900 font-mono mt-0.5">₹{(todayTally.byPayment.UPI || 0).toFixed(2)}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F8FAF9] border border-brand-border">
                <div className="text-[10px] font-semibold text-gray-500 uppercase">Card / Ins.</div>
                <div className="text-sm font-bold text-gray-900 font-mono mt-0.5">
                  ₹{((todayTally.byPayment.Card || 0) + (todayTally.byPayment.Insurance || 0)).toFixed(2)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-amber-50/60 border border-amber-200">
                <div className="text-[10px] font-semibold text-amber-700 uppercase">Credit / Khata</div>
                <div className="text-sm font-bold text-amber-900 font-mono mt-0.5">₹{(todayTally.byPayment.Credit || 0).toFixed(2)}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-blue-50/60 border border-blue-200">
                <div className="text-[10px] font-semibold text-blue-700 uppercase">GST Collected</div>
                <div className="text-sm font-bold text-blue-900 font-mono mt-0.5">₹{todayTally.totalGst.toFixed(2)}</div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-brand-border p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-pharmagreen-600" />
                Completed Sales Invoices & Customer Returns
              </h2>
              <p className="text-xs text-brand-muted mt-0.5">
                Search by invoice #, patient name, phone, or doctor — print, process returns, or send WhatsApp refill reminders.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Filter by invoice, patient, phone, Dr..."
                className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
              />
            </div>
          </div>

          {filteredSalesHistory.length === 0 ? (
            <div className="bg-white rounded-xl border border-brand-border p-12 text-center text-xs text-brand-muted">
              {salesHistory.length === 0
                ? 'No sales invoices generated yet.'
                : `No invoices match "${historySearch}".`}
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-brand-border overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAF9] text-brand-muted font-semibold border-b border-brand-border">
                    <tr>
                      <th className="px-4 py-3">Invoice #</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Customer / Doctor</th>
                      <th className="px-4 py-3">Items Sold</th>
                      <th className="px-4 py-3">Payment</th>
                      <th className="px-4 py-3">Total Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border">
                    {filteredSalesHistory.map((sale) => (
                      <tr key={sale._id || sale.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-bold text-gray-900">{sale.invoiceNumber}</td>
                        <td className="px-4 py-3 text-brand-muted font-mono text-[11px]">
                          <div>{new Date(sale.createdAt || sale.date || Date.now()).toLocaleDateString('en-IN')}</div>
                          <div className="font-bold text-[#0F3D6E] flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {new Date(sale.createdAt || sale.date || Date.now()).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-gray-800">
                          {sale.customerName}
                          {sale.customerPhone && <span className="block text-[10px] text-gray-400">{sale.customerPhone}</span>}
                          {sale.doctorName && <span className="block text-[10px] text-blue-600 font-semibold">Dr. {sale.doctorName}</span>}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-[11px] space-y-0.5">
                            {sale.items.map((it, idx) => {
                              const isTab = it.dispenseUnit === 'TABLET';
                              const count = isTab && it.looseQuantity && it.looseQuantity > 0 ? it.looseQuantity : it.quantity;
                              const unitLabel = isTab ? 'tabs' : 'strips';
                              return (
                                <div key={idx} className="text-gray-700">
                                  {it.medicineName} (Lot #{it.batchNumber}) × {count} {unitLabel}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-gray-100 text-gray-800">
                            {sale.paymentMethod}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold font-mono text-gray-900">₹{sale.totalAmount?.toFixed(2)}</td>
                        <td className="px-4 py-3">
                          {sale.status === 'RETURNED' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-800">Returned</span>
                          ) : sale.status === 'PARTIALLY_RETURNED' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">Partially Returned</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">Completed</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <a
                              href={buildReceiptWhatsAppUrl(
                                sale,
                                user?.pharmacyName || 'MediSync Pharmacy'
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Send full bill receipt on WhatsApp"
                              className="inline-flex items-center gap-1 text-[11px] font-bold py-1 px-2 rounded-sm border border-emerald-700 bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span className="hidden xl:inline">Receipt</span>
                            </a>
                            <a
                              href={buildWhatsAppRefillUrl(
                                sale.customerPhone,
                                sale.customerName,
                                sale.invoiceNumber,
                                user?.pharmacyName || 'MediSync Pharmacy'
                              ) || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Send WhatsApp refill reminder"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold py-1 px-2 rounded-sm border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span className="hidden xl:inline">Refill</span>
                            </a>
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<Printer className="w-3.5 h-3.5" />}
                              onClick={() => setCompletedBill(sale)}
                              className="text-[11px] py-1 px-2.5"
                            >
                              View / Print
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<RotateCcw className="w-3.5 h-3.5" />}
                              onClick={() => handleOpenReturnModal(sale)}
                              className="text-[11px] py-1 px-2.5"
                            >
                              Process Return
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* COMPLETED SALE RECEIPT MODAL */}
      {completedBill && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-brand-border w-full max-w-md p-6 text-xs space-y-4">
            <div className="text-center pb-3 border-b border-brand-border">
              <div className="w-10 h-10 rounded-full bg-emerald-100 text-pharmagreen-700 flex items-center justify-center mx-auto mb-2">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h2 className="text-base font-bold text-gray-900">Sale Invoice Completed</h2>
              <p className="text-[11px] text-brand-muted font-mono">{completedBill.invoiceNumber}</p>
            </div>

            {/* Receipt Format Switcher */}
            <div className="flex bg-gray-100 p-0.5 rounded-lg border border-brand-border text-[11px] justify-center">
              <button
                type="button"
                onClick={() => setReceiptFormat('thermal')}
                className={`px-3 py-1 rounded font-bold transition-all ${
                  receiptFormat === 'thermal' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                58mm/80mm Thermal POS
              </button>
              <button
                type="button"
                onClick={() => setReceiptFormat('standard')}
                className={`px-3 py-1 rounded font-bold transition-all ${
                  receiptFormat === 'standard' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                Standard A4 Tax Invoice
              </button>
            </div>

            {/* Receipt Preview */}
            {receiptFormat === 'thermal' ? (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] space-y-2 text-slate-800">
                <div className="text-center border-b border-dashed border-slate-300 pb-2">
                  <div className="font-bold uppercase text-xs">{user?.pharmacyName || 'MediSync Pharmacy'}</div>
                  <div className="text-[10px] text-slate-500">Retail Pharmacy Counter</div>
                  <div className="text-[10px] text-slate-500 font-bold">{completedBill.invoiceNumber}</div>
                </div>

                <div className="flex justify-between text-[10px]">
                  <span>Cust: {completedBill.customerName}</span>
                  <span>{new Date().toLocaleDateString()}</span>
                </div>
                {completedBill.doctorName && (
                  <div className="text-[10px] text-slate-600">Dr: {completedBill.doctorName}</div>
                )}

                <div className="border-t border-b border-dashed border-slate-300 py-1.5 space-y-1">
                  {completedBill.items.map((it, idx) => {
                    const isTab = it.dispenseUnit === 'TABLET';
                    const displayQty = isTab ? `${it.looseQuantity || it.quantity}t` : `${it.quantity}s`;
                    return (
                      <div key={idx} className="flex justify-between">
                        <span className="truncate pr-1">
                          {it.medicineName} ({displayQty})
                        </span>
                        <span className="font-bold shrink-0">₹{getItemDisplayAmount(it).toFixed(2)}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span>Subtotal:</span>
                    <span>₹{completedBill.subtotal?.toFixed(2)}</span>
                  </div>
                  {completedBill.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount ({completedBill.discountPercent}%):</span>
                      <span>-₹{completedBill.discountAmount?.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>GST {completedBill.taxMode === 'exclusive' ? '(Extra):' : '(Included):'}</span>
                    <span>₹{completedBill.taxAmount?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-xs pt-1 border-t border-slate-300">
                    <span>TOTAL:</span>
                    <span className="text-pharmagreen-800">₹{completedBill.totalAmount?.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-500 pt-0.5">
                    <span>Mode:</span>
                    <span className="font-bold">{completedBill.paymentMethod}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 font-mono text-[11px] bg-[#F8FAF9] p-3 rounded-lg border border-brand-border">
                <div className="flex justify-between">
                  <span className="text-brand-muted">Customer:</span>
                  <span className="font-bold text-gray-900">{completedBill.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-brand-muted">Payment:</span>
                  <span>{completedBill.paymentMethod}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-brand-muted">Total Paid:</span>
                  <span className="font-bold text-pharmagreen-800">₹{completedBill.totalAmount?.toFixed(2)}</span>
                </div>
                <div className="pt-1 border-t border-gray-200 text-[10px] space-y-0.5 max-h-32 overflow-y-auto">
                  {completedBill.items.map((it, idx) => {
                    const isTab = it.dispenseUnit === 'TABLET';
                    const count = isTab && it.looseQuantity && it.looseQuantity > 0 ? it.looseQuantity : it.quantity;
                    const unitLabel = isTab ? 'tabs' : 'strips';
                    return (
                      <div key={idx} className="flex justify-between">
                        <span>{it.medicineName} ({count} {unitLabel} × ₹{it.unitPrice})</span>
                        <span className="font-bold font-mono">₹{getItemDisplayAmount(it).toFixed(2)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 1-Click WhatsApp Invoicing Button */}
            <Button
              variant="outline"
              size="sm"
              icon={<Share2 className="w-4 h-4 text-emerald-600" />}
              onClick={() => {
                const cleanPhone = (completedBill.customerPhone || '').replace(/\D/g, '');
                const storeName = user?.pharmacyName || 'MediSync Pharmacy';
                const lines = [
                  `🏥 *${storeName}*`,
                  `📄 *Invoice #:* ${completedBill.invoiceNumber}`,
                  `📅 *Date:* ${new Date(completedBill.createdAt || completedBill.date || Date.now()).toLocaleDateString()}`,
                  `👤 *Customer:* ${completedBill.customerName}`,
                  completedBill.doctorName ? `👨‍⚕️ *Doctor:* ${completedBill.doctorName}` : '',
                  `──────────────────────`,
                  ...completedBill.items.map((it) => {
                    const isTab = it.dispenseUnit === 'TABLET';
                    const count = isTab && it.looseQuantity && it.looseQuantity > 0 ? it.looseQuantity : it.quantity;
                    const unitLabel = isTab ? 'tabs' : 'strips';
                    return `• ${it.medicineName} (${count} ${unitLabel} @ ₹${it.unitPrice}) - ₹${getItemDisplayAmount(it).toFixed(2)}`;
                  }),
                  `──────────────────────`,
                  `Subtotal: ₹${completedBill.subtotal?.toFixed(2)}`,
                  completedBill.discountAmount > 0 ? `Discount: -₹${completedBill.discountAmount?.toFixed(2)}` : '',
                  `GST: ₹${completedBill.taxAmount?.toFixed(2)} ${completedBill.taxMode === 'exclusive' ? '' : '(Included)'}`,
                  `*Total Due: ₹${completedBill.totalAmount?.toFixed(2)}*`,
                  `*Payment Mode:* ${completedBill.paymentMethod} ✅`,
                  `──────────────────────`,
                  `_Thank you for your visit! Wishing you good health._`,
                ]
                  .filter(Boolean)
                  .join('\n');

                const url = cleanPhone
                  ? `https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(lines)}`
                  : `https://wa.me/?text=${encodeURIComponent(lines)}`;

                window.open(url, '_blank');
              }}
              className="w-full text-xs font-bold text-emerald-800 border-emerald-300 hover:bg-emerald-50 bg-emerald-50/50"
            >
              Share Bill on WhatsApp
            </Button>

            <div className="pt-2 flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={<Printer className="w-4 h-4" />}
                onClick={() => window.print()}
                className="w-1/2 text-xs"
              >
                Print {receiptFormat === 'thermal' ? 'Thermal Slip' : 'Invoice'}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setCompletedBill(null)}
                className="w-1/2 text-xs font-bold bg-pharmagreen-700 hover:bg-pharmagreen-800"
              >
                Done
              </Button>
            </div>
          </div>

          <div id="printable-receipt" aria-hidden="true">
            <header className="receipt-header">
              <h1>{user?.pharmacyName || 'MediSync Pharmacy'}</h1>
              {user?.pharmacy?.address || user?.address ? (
                <p>{user?.pharmacy?.address || user?.address}</p>
              ) : null}
              {user?.pharmacy?.phone || user?.phone ? (
                <p>Phone: {user?.pharmacy?.phone || user?.phone}</p>
              ) : null}
              {(user?.pharmacy?.gstNumber || user?.gstNumber) && (
                <p>GSTIN: {user?.pharmacy?.gstNumber || user?.gstNumber}</p>
              )}
              {user?.pharmacy?.licenseNumber || user?.licenseNumber ? (
                <p>License: {user?.pharmacy?.licenseNumber || user?.licenseNumber}</p>
              ) : null}
              <h2>SALES RECEIPT</h2>
            </header>

            <section className="receipt-details">
              <div><strong>Invoice:</strong><span>{completedBill.invoiceNumber}</span></div>
              <div>
                <strong>Date:</strong>
                <span>{new Date(completedBill.createdAt || completedBill.date || Date.now()).toLocaleString()}</span>
              </div>
              <div><strong>Customer:</strong><span>{completedBill.customerName || 'Walk-in Customer'}</span></div>
              {completedBill.customerPhone && (
                <div><strong>Phone:</strong><span>{completedBill.customerPhone}</span></div>
              )}
              {completedBill.doctorName && (
                <div><strong>Doctor:</strong><span>{completedBill.doctorName}</span></div>
              )}
              <div><strong>Payment:</strong><span>{completedBill.paymentMethod}</span></div>
            </section>

            <table className="receipt-items">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Rate</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {completedBill.items.map((item, index) => {
                  const isTab = item.dispenseUnit === 'TABLET';
                  const count = isTab && item.looseQuantity && item.looseQuantity > 0 ? item.looseQuantity : item.quantity;
                  const unitLabel = isTab ? 'tabs' : 'strips';
                  return (
                    <tr key={item._id || `${item.medicineName}-${index}`}>
                      <td>
                        <strong>{item.medicineName}</strong>
                        <span className="receipt-item-meta">Batch: {item.batchNumber}</span>
                        {item.expiryDate && (
                          <span className="receipt-item-meta">
                            Expiry: {new Date(item.expiryDate).toLocaleDateString()}
                          </span>
                        )}
                      </td>
                      <td>{count} {unitLabel}</td>
                      <td>₹{Number(item.unitPrice || 0).toFixed(2)}</td>
                      <td>₹{getItemDisplayAmount(item).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <section className="receipt-totals">
              <div><span>Subtotal</span><span>₹{Number(completedBill.subtotal || 0).toFixed(2)}</span></div>
              {completedBill.discountAmount > 0 && (
                <div>
                  <span>Discount ({completedBill.discountPercent || 0}%)</span>
                  <span>-₹{Number(completedBill.discountAmount).toFixed(2)}</span>
                </div>
              )}
              <div><span>GST</span><span>₹{Number(completedBill.taxAmount || 0).toFixed(2)}</span></div>
              <div className="receipt-grand-total">
                <strong>Total Paid</strong>
                <strong>₹{Number(completedBill.totalAmount || 0).toFixed(2)}</strong>
              </div>
            </section>

            <footer className="receipt-footer">
              <p>Served by: {completedBill.pharmacistName || user?.name || 'Pharmacist'}</p>
              <p>Thank you for your visit!</p>
              <p>Please retain this receipt for your records.</p>
            </footer>
          </div>
        </div>
      )}

      {/* PROCESS RETURN MODAL */}
      {returnInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-brand-border w-full max-w-2xl p-6 text-xs space-y-4">
            <div className="flex justify-between items-center pb-3 border-b border-brand-border">
              <div>
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-amber-600" />
                  Process Customer Return (Invoice {returnInvoice.invoiceNumber})
                </h2>
                <p className="text-[11px] text-brand-muted mt-0.5">
                  Inspect returned items. Only items marked as <strong>SELLABLE</strong> will be restored to usable inventory.
                </p>
              </div>
              <button onClick={() => setReturnInvoice(null)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-gray-800">Return Items & Condition Assessment:</label>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {returnItems.map((item, idx) => (
                  <div key={idx} className="p-3 bg-[#F8FAF9] rounded-lg border border-brand-border grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-4">
                      <span className="font-bold text-gray-900 block truncate">{item.medicineName}</span>
                      <span className="text-[10px] text-gray-500 font-mono">Lot #{item.batchNumber} (Max: {item.maxReturnable})</span>
                    </div>

                    <div className="sm:col-span-3">
                      <span className="text-[10px] text-gray-500 block mb-0.5">Return Qty:</span>
                      <input
                        type="number"
                        min="0"
                        max={item.maxReturnable}
                        value={item.returnQuantity}
                        onChange={(e) => {
                          const updated = [...returnItems];
                          updated[idx].returnQuantity = Number(e.target.value);
                          setReturnItems(updated);
                        }}
                        className="w-full bg-white border border-brand-border rounded px-2 py-1 font-bold text-center"
                      />
                    </div>

                    <div className="sm:col-span-5">
                      <span className="text-[10px] text-gray-500 block mb-0.5">Condition:</span>
                      <select
                        value={item.condition}
                        onChange={(e) => {
                          const updated = [...returnItems];
                          updated[idx].condition = e.target.value as any;
                          setReturnItems(updated);
                        }}
                        className="w-full bg-white border border-brand-border rounded px-2 py-1 text-xs"
                      >
                        <option value="SELLABLE">Sellable (Restores Stock)</option>
                        <option value="DAMAGED">Damaged (Quarantine/Loss)</option>
                        <option value="EXPIRED">Expired</option>
                        <option value="NON_RESELLABLE">Non-Resellable</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">Return Reason / Notes</label>
              <input
                type="text"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                className="w-full text-xs bg-[#F8FAF9] border border-brand-border rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
              />
            </div>

            <div className="pt-3 border-t border-brand-border flex items-center justify-between">
              <div className="text-xs font-bold text-gray-800">
                Total Refund Due: <span className="font-mono text-amber-700">₹{returnItems.reduce((sum, it) => sum + it.returnQuantity * it.unitPrice, 0).toFixed(2)}</span>
              </div>

              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setReturnInvoice(null)} className="text-xs">
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={submittingReturn}
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  onClick={handleSubmitReturn}
                  className="text-xs"
                >
                  Confirm Return & Adjust Stock
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default BillingPage;
