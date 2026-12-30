import { Bill, Medicine } from '../types';

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | undefined | null>>): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportSalesGstCsv(bills: Bill[], filenamePrefix = 'medisync-gst-sales'): void {
  const headers = [
    'Invoice Number',
    'Date',
    'Customer Name',
    'Customer Phone',
    'Doctor Name',
    'Payment Method',
    'Tax Mode',
    'Status',
    'Items Count',
    'Subtotal (INR)',
    'Discount (INR)',
    'GST Amount (INR)',
    'Total Amount (INR)',
  ];

  const rows = bills.map((b) => [
    b.invoiceNumber,
    new Date(b.createdAt || b.date || Date.now()).toLocaleString('en-IN'),
    b.customerName || 'Walk-in Customer',
    b.customerPhone || '',
    b.doctorName || '',
    b.paymentMethod,
    b.taxMode || 'inclusive',
    b.status || 'COMPLETED',
    b.items?.length || 0,
    Number(b.subtotal || 0).toFixed(2),
    Number(b.discountAmount || 0).toFixed(2),
    Number(b.taxAmount || 0).toFixed(2),
    Number(b.totalAmount || 0).toFixed(2),
  ]);

  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadCsv(`${filenamePrefix}-${dateStamp}.csv`, headers, rows);
}

export function exportInventoryValuationCsv(medicines: Medicine[]): void {
  const headers = [
    'Medicine Name',
    'Generic Salt',
    'Category',
    'Schedule',
    'GST Rate (%)',
    'Total Stock',
    'Unit',
    'Purchase Price (INR)',
    'Selling Price (INR)',
    'Purchase Value (INR)',
    'Retail Value (INR)',
    'Projected Margin (INR)',
  ];

  const rows = medicines.map((m) => {
    const costVal = (m.totalStock || 0) * (m.purchasePrice || 0);
    const retailVal = (m.totalStock || 0) * (m.unitPrice || m.sellingPrice || 0);
    return [
      m.name,
      m.genericName,
      m.category,
      m.scheduleType || 'General',
      m.gstRate ?? 12,
      m.totalStock || 0,
      m.unit || 'Strip',
      Number(m.purchasePrice || 0).toFixed(2),
      Number(m.unitPrice || m.sellingPrice || 0).toFixed(2),
      costVal.toFixed(2),
      retailVal.toFixed(2),
      (retailVal - costVal).toFixed(2),
    ];
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadCsv(`medisync-inventory-valuation-${dateStamp}.csv`, headers, rows);
}

export function exportDoctorSummaryCsv(bills: Bill[]): void {
  const map: Record<string, { doctor: string; invoices: number; units: number; revenue: number }> = {};

  bills.forEach((b) => {
    const doctor = (b.doctorName || '').trim() || 'Walk-in / Self (No Rx)';
    if (!map[doctor]) {
      map[doctor] = { doctor, invoices: 0, units: 0, revenue: 0 };
    }
    map[doctor].invoices += 1;
    map[doctor].units += (b.items || []).reduce((sum, it) => sum + Number(it.quantity || 0), 0);
    map[doctor].revenue += Number(b.totalAmount || 0);
  });

  const headers = ['Doctor / Source', 'Invoices Count', 'Total Units Sold', 'Total Revenue (INR)'];
  const rows = Object.values(map)
    .sort((a, b) => b.revenue - a.revenue)
    .map((r) => [r.doctor, r.invoices, r.units.toFixed(2), r.revenue.toFixed(2)]);

  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadCsv(`medisync-doctor-sales-${dateStamp}.csv`, headers, rows);
}

export function buildWhatsAppRefillUrl(
  phone: string | undefined,
  customerName: string,
  invoiceNumber: string,
  pharmacyName: string
): string | null {
  const digits = (phone || '').replace(/\D/g, '');
  const normalizedPhone = digits.length === 10 ? `91${digits}` : digits;
  const message = encodeURIComponent(
    `Hello ${customerName || 'Customer'}, this is a friendly reminder from ${pharmacyName} regarding your recent order (${invoiceNumber}). Reply here on WhatsApp if you need a refill or home delivery!`
  );
  return normalizedPhone ? `https://wa.me/${normalizedPhone}?text=${message}` : `https://wa.me/?text=${message}`;
}

