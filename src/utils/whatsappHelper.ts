import { Bill } from '../types';

export function formatWhatsAppPhone(phone?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length === 10 ? `91${digits}` : digits;
}

export function buildWhatsAppUrl(phone: string | undefined, message: string): string {
  const formatted = formatWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message);
  return formatted ? `https://wa.me/${formatted}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildReceiptWhatsAppUrl(bill: Bill, pharmacyName: string): string {
  const paidAt = new Date(bill.createdAt || bill.date || Date.now());
  const dateStr = paidAt.toLocaleDateString('en-IN');
  const timeStr = paidAt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const itemLines = (bill.items || [])
    .slice(0, 10)
    .map((it) => {
      const isTab = it.dispenseUnit === 'TABLET';
      const qty = isTab && it.looseQuantity && it.looseQuantity > 0 ? `${it.looseQuantity} tabs` : `${it.quantity} strips`;
      const amt = Number(it.subtotal || it.total || (it.unitPrice || 0) * (isTab ? it.looseQuantity || 1 : it.quantity || 1)).toFixed(2);
      return `• ${it.medicineName} (${qty}) - ₹${amt}`;
    })
    .join('\n');

  const lines = [
    `*${pharmacyName}* — Payment Receipt`,
    `Invoice: ${bill.invoiceNumber}`,
    `Customer: ${bill.customerName || 'Walk-in Customer'}`,
    `Date: ${dateStr} | Time: ${timeStr}`,
    `Payment Mode: ${bill.paymentMethod}`,
    bill.doctorName ? `Doctor: Dr. ${bill.doctorName}` : '',
    '',
    '*Items:*',
    itemLines || '• Pharmacy items',
    '',
    `Subtotal: ₹${Number(bill.subtotal || 0).toFixed(2)}`,
    Number(bill.discountAmount || 0) > 0 ? `Discount: -₹${Number(bill.discountAmount || 0).toFixed(2)}` : '',
    `GST: ₹${Number(bill.taxAmount || 0).toFixed(2)}`,
    `*Total Paid: ₹${Number(bill.totalAmount || 0).toFixed(2)}*`,
    '',
    'Thank you for visiting! Reply here for medicine refills or home delivery.',
  ]
    .filter((l) => l !== '')
    .join('\n');

  return buildWhatsAppUrl(bill.customerPhone, lines);
}

export function buildPaymentConfirmationUrl(
  customerName: string,
  phone: string | undefined,
  amount: number,
  mode: string,
  paidAt: Date,
  pharmacyName: string,
  reference?: string
): string {
  const message = [
    `*${pharmacyName}* — Payment Received`,
    `Hello ${customerName || 'Customer'},`,
    `We have received your payment of *₹${amount.toFixed(2)}* via *${mode}*.`,
    `Date: ${paidAt.toLocaleDateString('en-IN')} at ${paidAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`,
    reference ? `Ref: ${reference}` : '',
    'Thank you!',
  ]
    .filter(Boolean)
    .join('\n');

  return buildWhatsAppUrl(phone, message);
}

export function buildKhataReminderUrl(
  customerName: string,
  phone: string | undefined,
  balance: number,
  pharmacyName: string
): string {
  const message = [
    `Hello ${customerName || 'Customer'},`,
    `This is a gentle reminder from *${pharmacyName}* regarding your pending account (Khata) balance of *₹${balance.toFixed(2)}*.`,
    'You can pay via Cash or UPI at the counter, or reply here on WhatsApp.',
    'Thank you!',
  ].join('\n');

  return buildWhatsAppUrl(phone, message);
}

export function getStoredWhatsAppNumber(): string {
  try {
    return localStorage.getItem('medisync_whatsapp_number') || '';
  } catch {
    return '';
  }
}

export function setStoredWhatsAppNumber(phone: string): void {
  try {
    localStorage.setItem('medisync_whatsapp_number', phone.trim());
  } catch {
    // ignore storage errors
  }
}

