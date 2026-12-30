/**
 * PharmaFlow-AI Centralized Billing Calculator
 * Ensures penny-perfect accounting for loose tablet dispensing, whole strips,
 * and Indian retail pharmacy tax calculations (MRP Tax-Inclusive vs +GST Extra).
 */

export interface BillCalculationItem {
  dispenseUnit?: 'STRIP' | 'TABLET';
  looseQuantity?: number;
  quantity: number; // In strips or fraction of strip
  unitPrice: number; // Price per tablet if TABLET, or price per strip if STRIP
  taxPercent?: number;
  subtotal?: number;
}

export interface BillTotalsResult {
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  netPayable: number;
  taxableAmount: number;
  taxAmount: number;
  grandTotal: number;
  taxBreakdown: Record<number, number>;
}

/**
 * Calculates the exact line subtotal for an item based on its dispense unit.
 * For TABLET: looseQuantity * unitPrice
 * For STRIP: quantity * unitPrice
 */
export function calculateLineSubtotal(item: BillCalculationItem): number {
  const isTablet = item.dispenseUnit === 'TABLET';
  const count = isTablet && item.looseQuantity !== undefined && item.looseQuantity > 0
    ? item.looseQuantity
    : item.quantity;
  return Number((count * (item.unitPrice || 0)).toFixed(2));
}

/**
 * Computes all financial totals for a cart or invoice.
 * Supports:
 * - 'inclusive' (Standard Indian Retail Pharmacy MRP):
 *   Gross MRP is tax-inclusive. Customer pays MRP - Discount.
 *   GST is extracted: Taxable = Gross / (1 + rate/100), GST = Gross - Taxable.
 * - 'exclusive' (B2B / Tax Extra):
 *   GST is added on top of the taxable amount.
 */
export function calculateBillTotals(
  items: BillCalculationItem[],
  discountPercent: number = 0,
  taxMode: 'inclusive' | 'exclusive' = 'inclusive'
): BillTotalsResult {
  const discPercent = Math.min(100, Math.max(0, Number(discountPercent) || 0));

  // 1. Calculate Gross Subtotal from all line items
  const subtotal = Number(
    items
      .reduce((sum, item) => sum + calculateLineSubtotal(item), 0)
      .toFixed(2)
  );

  // 2. Discount Amount
  const discountAmount = Number(((subtotal * discPercent) / 100).toFixed(2));
  const netPayable = Number((subtotal - discountAmount).toFixed(2));

  // 3. Tax Breakdown
  const taxBreakdown: Record<number, number> = {};

  items.forEach((item) => {
    const rate = item.taxPercent !== undefined ? Number(item.taxPercent) : 12;
    const itemSub = calculateLineSubtotal(item);
    const itemPayable = itemSub * (1 - discPercent / 100);

    if (taxMode === 'exclusive') {
      const tax = (itemPayable * rate) / 100;
      taxBreakdown[rate] = (taxBreakdown[rate] || 0) + tax;
    } else {
      const itemTaxable = itemPayable / (1 + rate / 100);
      const itemGst = itemPayable - itemTaxable;
      taxBreakdown[rate] = (taxBreakdown[rate] || 0) + itemGst;
    }
  });

  // Round tax values
  Object.keys(taxBreakdown).forEach((rate) => {
    taxBreakdown[Number(rate)] = Number(taxBreakdown[Number(rate)].toFixed(2));
  });

  const taxAmount = Number(
    Object.values(taxBreakdown).reduce((sum, t) => sum + t, 0).toFixed(2)
  );

  let taxableAmount = 0;
  let grandTotal = 0;

  if (taxMode === 'exclusive') {
    taxableAmount = netPayable;
    grandTotal = Number((netPayable + taxAmount).toFixed(2));
  } else {
    // Tax Inclusive MRP
    taxableAmount = Number((netPayable - taxAmount).toFixed(2));
    grandTotal = netPayable;
  }

  return {
    subtotal,
    discountPercent: discPercent,
    discountAmount,
    netPayable,
    taxableAmount,
    taxAmount,
    grandTotal,
    taxBreakdown,
  };
}

/**
 * Returns the display or receipt amount for an item.
 * Preserves stored subtotal if present, otherwise computes based on dispense unit.
 */
export function getItemDisplayAmount(it: {
  subtotal?: number;
  dispenseUnit?: string;
  looseQuantity?: number;
  quantity: number;
  unitPrice: number;
}): number {
  if (it.subtotal !== undefined && it.subtotal > 0) {
    return Number(it.subtotal.toFixed(2));
  }
  const isTablet = it.dispenseUnit === 'TABLET';
  const count = isTablet && it.looseQuantity !== undefined && it.looseQuantity > 0
    ? it.looseQuantity
    : it.quantity;
  return Number((count * (it.unitPrice || 0)).toFixed(2));
}
