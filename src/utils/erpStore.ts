export interface CreditDebitNote {
  id: string;
  noteNumber: string;
  type: 'CREDIT_NOTE' | 'DEBIT_NOTE';
  partyName: string;
  partyType: 'Customer' | 'Distributor';
  date: string;
  amount: number;
  reason: string;
  invoiceRef?: string;
}

export interface BankEntry {
  id: string;
  date: string;
  bankAccount: string;
  entryType: 'DEPOSIT' | 'WITHDRAWAL' | 'CHEQUE_IN' | 'CHEQUE_OUT' | 'SLIP_BOOK';
  partyName: string;
  chequeNumber?: string;
  amount: number;
  reconciled: boolean;
  bounced: boolean;
  note?: string;
}

export interface ChartAccount {
  id: string;
  name: string;
  group: 'Creditor' | 'Debtor' | 'Bank' | 'Cash' | 'Expense' | 'Income';
  openingBalance: number;
  phone?: string;
  accountNo?: string;
}

export interface JournalVoucher {
  id: string;
  voucherNumber: string;
  type: 'CASH_RECEIPT' | 'CASH_PAYMENT' | 'CHEQUE_RECEIPT' | 'CHEQUE_PAYMENT' | 'JOURNAL';
  date: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  narration: string;
}

export interface StockTransfer {
  id: string;
  date: string;
  medicineName: string;
  batchNumber?: string;
  quantity: number;
  fromLocation: string;
  toLocation: string;
  transferType: 'WAREHOUSE_TO_SHOP' | 'BRANCH_IN' | 'OPENING_STOCK' | 'ADJUSTMENT';
  note?: string;
}

export interface BreakageEntry {
  id: string;
  date: string;
  medicineName: string;
  batchNumber?: string;
  quantity: number;
  estimatedLoss: number;
  reason: 'Breakage' | 'Expired' | 'Damaged in Transit' | 'Shortage';
  location: string;
}

export interface PurchaseRequest {
  id: string;
  requestNumber: string;
  createdAt: string;
  medicineName: string;
  distributorName: string;
  basis: 'MIN_MAX' | 'SALES_WISE' | 'DISTRIBUTOR_WISE' | 'MANUAL';
  requestedQty: number;
  estimatedCost: number;
  status: 'DRAFT' | 'SENT' | 'ORDERED' | 'RECEIVED';
}

export const ERP_STORAGE_KEYS = {
  NOTES: 'medisync_erp_notes',
  BANK: 'medisync_erp_bank',
  ACCOUNTS: 'medisync_erp_accounts',
  VOUCHERS: 'medisync_erp_vouchers',
  TRANSFERS: 'medisync_erp_transfers',
  BREAKAGE: 'medisync_erp_breakage',
  PO_REQUESTS: 'medisync_erp_purchase_requests',
};

export const DEFAULT_ACCOUNTS: ChartAccount[] = [
  { id: 'acc-cash', name: 'Main Cash Counter', group: 'Cash', openingBalance: 0 },
  { id: 'acc-bank', name: 'Primary Bank Account', group: 'Bank', openingBalance: 0, accountNo: 'Add A/C #' },
  { id: 'acc-vbank', name: 'Virtual Collection (UPI/QR)', group: 'Bank', openingBalance: 0 },
  { id: 'acc-sales', name: 'Pharmacy Sales A/C', group: 'Income', openingBalance: 0 },
  { id: 'acc-purchase', name: 'Medicine Purchase A/C', group: 'Expense', openingBalance: 0 },
  { id: 'acc-rent', name: 'Shop Rent & Utilities', group: 'Expense', openingBalance: 0 },
];

export function loadErpList<T>(key: string, fallback: T[] = []): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function saveErpList<T>(key: string, data: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export function exportFullBackupJson(): string {
  const keysToBackup = [
    'pharmaflow_v2_medicines',
    'pharmaflow_v2_suppliers',
    'pharmaflow_v2_bills',
    'pharmaflow_v2_notifications',
    'pharmaflow_v2_settings',
    'pharmaflow_v2_khata_ledger',
    'medisync_payment_settlements',
    'medisync_whatsapp_number',
    ...Object.values(ERP_STORAGE_KEYS),
  ];

  const payload: Record<string, unknown> = {
    app: 'MediSync ERP',
    exportedAt: new Date().toISOString(),
    version: 2,
    data: {} as Record<string, unknown>,
  };

  keysToBackup.forEach((k) => {
    const raw = localStorage.getItem(k);
    if (raw !== null) {
      try {
        (payload.data as Record<string, unknown>)[k] = JSON.parse(raw);
      } catch {
        (payload.data as Record<string, unknown>)[k] = raw;
      }
    }
  });

  return JSON.stringify(payload, null, 2);
}

export function restoreFullBackupJson(jsonText: string): { restoredKeys: number } {
  const parsed = JSON.parse(jsonText);
  const dataObj = parsed?.data;
  if (!dataObj || typeof dataObj !== 'object') {
    throw new Error('Invalid MediSync backup file format.');
  }
  let restoredKeys = 0;
  Object.entries(dataObj).forEach(([k, v]) => {
    if (k.startsWith('pharmaflow_') || k.startsWith('medisync_')) {
      localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      restoredKeys += 1;
    }
  });
  return { restoredKeys };
}

