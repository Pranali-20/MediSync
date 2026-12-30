import { describe, it, expect } from 'vitest';
import {
  calculateLineSubtotal,
  calculateBillTotals,
  getItemDisplayAmount,
  BillCalculationItem,
} from './billingCalculator';

describe('billingCalculator', () => {
  describe('calculateLineSubtotal', () => {
    it('calculates loose tablet dispensing accurately without fractional strip loss', () => {
      // Combiflam: pack of 10, unitPrice = ₹5.00/tablet, 4 loose tablets sold
      // quantity = 0.4 strips for inventory deduction
      const tabletItem: BillCalculationItem = {
        dispenseUnit: 'TABLET',
        looseQuantity: 4,
        quantity: 0.4,
        unitPrice: 5.0,
      };

      const subtotal = calculateLineSubtotal(tabletItem);
      // Chemist must receive 4 * 5.00 = 20.00, NOT 0.4 * 5.00 = 2.00!
      expect(subtotal).toBe(20.0);
    });

    it('calculates whole strip dispensing accurately', () => {
      // Paracetamol 650: 3 strips sold @ ₹30.00 per strip
      const stripItem: BillCalculationItem = {
        dispenseUnit: 'STRIP',
        quantity: 3,
        unitPrice: 30.0,
      };

      const subtotal = calculateLineSubtotal(stripItem);
      expect(subtotal).toBe(90.0);
    });
  });

  describe('calculateBillTotals - Tax Inclusive (Standard Indian Retail MRP)', () => {
    it('computes exact payable matching printed MRP with extracted GST', () => {
      // 4 tablets of Combiflam @ ₹5.00 = ₹20.00 (12% GST)
      // 1 strip of Dolo 650 @ ₹30.00 = ₹30.00 (12% GST)
      const items: BillCalculationItem[] = [
        {
          dispenseUnit: 'TABLET',
          looseQuantity: 4,
          quantity: 0.4,
          unitPrice: 5.0,
          taxPercent: 12,
        },
        {
          dispenseUnit: 'STRIP',
          quantity: 1,
          unitPrice: 30.0,
          taxPercent: 12,
        },
      ];

      const result = calculateBillTotals(items, 0, 'inclusive');

      // Gross Subtotal = 20 + 30 = 50.00
      expect(result.subtotal).toBe(50.0);
      expect(result.discountAmount).toBe(0);
      // Grand total paid by customer = 50.00 (exact printed MRP)
      expect(result.grandTotal).toBe(50.0);

      // Taxable Base = 50 / 1.12 ≈ 44.64, GST ≈ 5.36
      expect(result.taxAmount).toBe(5.36);
      expect(result.taxableAmount).toBe(44.64);
      expect(result.taxBreakdown[12]).toBe(5.36);
    });

    it('applies discount correctly in tax-inclusive mode', () => {
      const items: BillCalculationItem[] = [
        {
          dispenseUnit: 'STRIP',
          quantity: 2,
          unitPrice: 50.0, // Subtotal = 100.00
          taxPercent: 12,
        },
      ];

      // 10% discount
      const result = calculateBillTotals(items, 10, 'inclusive');

      expect(result.subtotal).toBe(100.0);
      expect(result.discountAmount).toBe(10.0);
      expect(result.grandTotal).toBe(90.0); // Customer pays 90.00
      // 90 / 1.12 ≈ 80.36 taxable base, 9.64 GST
      expect(result.taxAmount).toBe(9.64);
      expect(result.taxableAmount).toBe(80.36);
    });
  });

  describe('calculateBillTotals - Tax Exclusive (+ GST Extra)', () => {
    it('adds GST on top of taxable value', () => {
      const items: BillCalculationItem[] = [
        {
          dispenseUnit: 'TABLET',
          looseQuantity: 4,
          quantity: 0.4,
          unitPrice: 5.0,
          taxPercent: 12,
        },
      ];

      const result = calculateBillTotals(items, 0, 'exclusive');

      expect(result.subtotal).toBe(20.0);
      expect(result.taxableAmount).toBe(20.0);
      expect(result.taxAmount).toBe(2.4); // 20 * 12% = 2.40
      expect(result.grandTotal).toBe(22.4); // 20 + 2.40 = 22.40
    });
  });

  describe('getItemDisplayAmount', () => {
    it('uses stored subtotal when available', () => {
      expect(
        getItemDisplayAmount({
          subtotal: 20.0,
          quantity: 0.4,
          unitPrice: 5.0,
        })
      ).toBe(20.0);
    });

    it('computes accurately from looseQuantity when subtotal is missing', () => {
      expect(
        getItemDisplayAmount({
          dispenseUnit: 'TABLET',
          looseQuantity: 6,
          quantity: 0.6,
          unitPrice: 4.0,
        })
      ).toBe(24.0);
    });
  });
});
