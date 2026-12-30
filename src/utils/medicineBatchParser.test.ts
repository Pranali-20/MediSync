import { describe, it, expect } from 'vitest';
import { parseMedicineBatchText, normalizePharmaDate } from './medicineBatchParser';

describe('normalizePharmaDate', () => {
  it('normalizes MM/YYYY for expiry date to the last day of the month', () => {
    expect(normalizePharmaDate('12/2025', true)).toBe('2025-12-31');
    expect(normalizePharmaDate('02/2024', true)).toBe('2024-02-29'); // Leap year
    expect(normalizePharmaDate('04/2025', true)).toBe('2025-04-30');
  });

  it('normalizes MM/YYYY for manufacturing date to first day of month', () => {
    expect(normalizePharmaDate('07/2023', false)).toBe('2023-07-01');
  });

  it('normalizes MM/YY format correctly', () => {
    expect(normalizePharmaDate('07/23', false)).toBe('2023-07-01');
    expect(normalizePharmaDate('12/25', true)).toBe('2025-12-31');
  });

  it('normalizes MMM YYYY format correctly', () => {
    expect(normalizePharmaDate('DEC 2025', true)).toBe('2025-12-31');
    expect(normalizePharmaDate('JUL 2023', false)).toBe('2023-07-01');
  });

  it('normalizes DD/MM/YYYY format correctly', () => {
    expect(normalizePharmaDate('15/12/2025', true)).toBe('2025-12-15');
  });
});

describe('parseMedicineBatchText', () => {
  it('correctly parses user uploaded blister strip format', () => {
    const raw = `
      B.No. S23-012
      MFG. 07/2023 EXP. 12/2025
      M.R.P. Rs. 30.00 / 10 TABS.
      INCL. OF ALL TAXES
    `;

    const result = parseMedicineBatchText(raw);

    expect(result.batchNumber).toBe('S23-012');
    expect(result.manufacturingDate).toBe('2023-07-01');
    expect(result.expiryDate).toBe('2025-12-31');
    expect(result.mrp).toBe(30.00);
    expect(result.packSize).toBe('10 TABS.');
  });

  it('correctly parses compact stamped text without spaces', () => {
    const raw = `
      B.No.S23-012
      MFG.07/2023 EXP.12/2025
      M.R.P.Rs.30.00/10 TABS.
      INCL.OF ALL TAXES
    `;

    const result = parseMedicineBatchText(raw);

    expect(result.batchNumber).toBe('S23-012');
    expect(result.manufacturingDate).toBe('2023-07-01');
    expect(result.expiryDate).toBe('2025-12-31');
    expect(result.mrp).toBe(30.00);
  });

  it('correctly parses batch with LOT prefix and Indian Rupee symbol', () => {
    const raw = `
      LOT NO. BAT-8821
      MFD: 03/24 EXP: 02/27
      MRP ₹ 145.50 / 15 TABLETS
    `;

    const result = parseMedicineBatchText(raw);

    expect(result.batchNumber).toBe('BAT-8821');
    expect(result.manufacturingDate).toBe('2024-03-01');
    expect(result.expiryDate).toBe('2027-02-28');
    expect(result.mrp).toBe(145.50);
    expect(result.packSize).toBe('15 TABLETS');
  });

  it('handles empty or blank input gracefully', () => {
    const result = parseMedicineBatchText('');
    expect(result.batchNumber).toBe('');
    expect(result.expiryDate).toBeUndefined();
    expect(result.mrp).toBeUndefined();
  });
});
