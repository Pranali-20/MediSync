/**
 * Utility for parsing batch, manufacturing date, expiry date, MRP, and pack size
 * from medicine blister strips, foil backing, and packaging stamps.
 */

export interface ExtractedBatchInfo {
  batchNumber: string;
  manufacturingDate?: string; // YYYY-MM-DD
  expiryDate?: string;        // YYYY-MM-DD
  mrp?: number;
  packSize?: string;
  rawText: string;
  confidence?: number;
}

const MONTH_NAMES: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  january: '01', february: '02', march: '03', april: '04',
  june: '06', july: '07', august: '08', september: '09',
  october: '10', november: '11', december: '12',
};

/**
 * Normalizes pharma date strings like "07/2023", "12/2025", "12/25", "DEC 2025", "15/12/2025"
 * into ISO "YYYY-MM-DD" format.
 * For expiry dates, defaults to the last day of the month.
 * For mfg dates, defaults to the first day of the month.
 */
export function normalizePharmaDate(raw: string, isExpiry: boolean = true): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^[^\w]+|[^\w]+$/g, '');

  // 1. Check DD/MM/YYYY or DD-MM-YYYY
  const ddmmyyyy = cleaned.match(/^(\d{1,2})[\/\.\-](\d{1,2})[\/\.\-](\d{4})$/);
  if (ddmmyyyy) {
    const day = ddmmyyyy[1].padStart(2, '0');
    const month = ddmmyyyy[2].padStart(2, '0');
    const year = ddmmyyyy[3];
    return `${year}-${month}-${day}`;
  }

  // 2. Check MM/YYYY or MM-YYYY or MM.YYYY (e.g. 07/2023, 12/2025)
  const mmyyyy = cleaned.match(/^(\d{1,2})[\/\.\-](\d{4})$/);
  if (mmyyyy) {
    const monthNum = parseInt(mmyyyy[1], 10);
    const year = mmyyyy[2];
    if (monthNum >= 1 && monthNum <= 12) {
      const month = String(monthNum).padStart(2, '0');
      if (isExpiry) {
        // Last day of month
        const lastDay = new Date(parseInt(year, 10), monthNum, 0).getDate();
        return `${year}-${month}-${String(lastDay).padStart(2, '0')}`;
      } else {
        return `${year}-${month}-01`;
      }
    }
  }

  // 3. Check MM/YY or MM-YY (e.g. 07/23, 12/25)
  const mmyy = cleaned.match(/^(\d{1,2})[\/\.\-](\d{2})$/);
  if (mmyy) {
    const monthNum = parseInt(mmyy[1], 10);
    const yearNum = parseInt(mmyy[2], 10);
    const fullYear = yearNum >= 70 ? `19${yearNum}` : `20${String(yearNum).padStart(2, '0')}`;
    if (monthNum >= 1 && monthNum <= 12) {
      const month = String(monthNum).padStart(2, '0');
      if (isExpiry) {
        const lastDay = new Date(parseInt(fullYear, 10), monthNum, 0).getDate();
        return `${fullYear}-${month}-${String(lastDay).padStart(2, '0')}`;
      } else {
        return `${fullYear}-${month}-01`;
      }
    }
  }

  // 4. Check Month Name + Year e.g. "DEC 2025", "DEC-25", "JUL/2023", "DEC.2025"
  const mmmYyyy = cleaned.match(/^([a-z]{3,9})[\/\.\-\s]*(\d{2,4})$/i);
  if (mmmYyyy) {
    const monthKey = mmmYyyy[1].toLowerCase();
    const month = MONTH_NAMES[monthKey];
    if (month) {
      let year = mmmYyyy[2];
      if (year.length === 2) {
        year = `20${year}`;
      }
      const monthNum = parseInt(month, 10);
      if (isExpiry) {
        const lastDay = new Date(parseInt(year, 10), monthNum, 0).getDate();
        return `${year}-${month}-${String(lastDay).padStart(2, '0')}`;
      } else {
        return `${year}-${month}-01`;
      }
    }
  }

  return undefined;
}

/**
 * Extracts structured medicine batch details from raw text (OCR result or manual paste).
 */
export function parseMedicineBatchText(rawText: string): ExtractedBatchInfo {
  if (!rawText || !rawText.trim()) {
    return {
      batchNumber: '',
      rawText: rawText || '',
    };
  }

  const text = rawText.replace(/\r\n/g, '\n');
  let batchNumber = '';
  let manufacturingDate: string | undefined;
  let expiryDate: string | undefined;
  let mrp: number | undefined;
  let packSize: string | undefined;

  // 1. BATCH NUMBER PATTERNS
  // Supports: B.No. S23-012, B.No.S23-012, B.NO: S23-012, Batch: S23-012, Lot: S23-012, B/N: S23-012, LOT NO. S23-012
  const batchPatterns = [
    /(?:B\.?\s*No\.?|B\.?\s*NO\.?|Batch\s*(?:No\.?)?|Lot\s*(?:No\.?)?|B\s*\/\s*N)[\s:\.\-#]*([A-Z0-9\-\/]{3,24})/i,
    /(?:B\.?N\.?|LOT)[\s:\.\-#]*([A-Z0-9\-\/]{3,24})/i,
    /\b([A-Z]{1,4}[\d]{2,4}[\-\/][A-Z\d]{2,10})\b/i, // Standalone pharma batch format like S23-012, BAT-4092, PCM-26A01
  ];

  for (const pat of batchPatterns) {
    const match = text.match(pat);
    if (match && match[1]) {
      // Clean up matched batch string
      const candidate = match[1].replace(/^[^\w]+|[^\w]+$/g, '').trim();
      // Ensure candidate doesn't accidentally capture "MFG" or "EXP" keywords
      if (!/^(MFG|EXP|MRP|RS|TABS|CAPS)$/i.test(candidate) && candidate.length >= 3) {
        batchNumber = candidate.toUpperCase();
        break;
      }
    }
  }

  // 2. EXPIRY DATE PATTERNS
  // Supports: EXP. 12/2025, EXP.12/2025, EXPIRY: 12/2025, EXP DT 12/25, USE BEFORE 12/2025
  const expPatterns = [
    /(?:EXP\.?\s*(?:DATE|DT\.?)?|EXPIRY\s*(?:DATE|DT\.?)?|USE\s*BEFORE|EXP)[\s:\.\-#]*([A-Z0-9\/\.\-]+)/i,
    /\bEXP[\s\:\.\-]*([0-9]{1,2}[\/\.\-][0-9]{2,4})\b/i,
  ];

  for (const pat of expPatterns) {
    const match = text.match(pat);
    if (match && match[1]) {
      const normalized = normalizePharmaDate(match[1], true);
      if (normalized) {
        expiryDate = normalized;
        break;
      }
    }
  }

  // 3. MANUFACTURING DATE PATTERNS
  // Supports: MFG. 07/2023, MFG.07/2023, MFG. DATE: 07/2023, MFD: 07/23
  const mfgPatterns = [
    /(?:MFG\.?\s*(?:DATE|DT\.?)?|MFD\.?\s*(?:DATE|DT\.?)?|MFR\.?\s*(?:DATE|DT\.?)?|MFG)[\s:\.\-#]*([A-Z0-9\/\.\-]+)/i,
    /\bMFG[\s\:\.\-]*([0-9]{1,2}[\/\.\-][0-9]{2,4})\b/i,
  ];

  for (const pat of mfgPatterns) {
    const match = text.match(pat);
    if (match && match[1]) {
      const normalized = normalizePharmaDate(match[1], false);
      if (normalized) {
        manufacturingDate = normalized;
        break;
      }
    }
  }

  // Fallback: If both dates were on a single line like "07/2023 EXP. 12/2025" or "MFG 07/2023 EXP 12/2025"
  if (!manufacturingDate || !expiryDate) {
    const dualDateMatch = text.match(/(\d{1,2}[\/\.\-]\d{2,4})\s+(?:EXP\.?|EXPIRY)?\s*(\d{1,2}[\/\.\-]\d{2,4})/i);
    if (dualDateMatch) {
      if (!manufacturingDate) {
        manufacturingDate = normalizePharmaDate(dualDateMatch[1], false);
      }
      if (!expiryDate) {
        expiryDate = normalizePharmaDate(dualDateMatch[2], true);
      }
    }
  }

  // 4. MRP PATTERNS
  // Supports: M.R.P. Rs. 30.00, M.R.P.Rs.30.00, MRP: 30.00, Rs. 30.00/10 TABS., ₹30.00
  const mrpPatterns = [
    /(?:M\.?R\.?P\.?|MAX\.?\s*RETAIL\s*PRICE|MRP)[\s:\.\-#]*(?:Rs\.?|₹|INR)?\s*([0-9]+(?:\.[0-9]{1,2})?)/i,
    /(?:Rs\.?|₹)\s*([0-9]+(?:\.[0-9]{1,2})?)(?:\s*(?:\/|FOR)\s*\d+)?/i,
  ];

  for (const pat of mrpPatterns) {
    const match = text.match(pat);
    if (match && match[1]) {
      const val = parseFloat(match[1]);
      if (!isNaN(val) && val > 0) {
        mrp = val;
        break;
      }
    }
  }

  // 5. PACK SIZE / DOSAGE UNIT PATTERNS
  // Supports: / 10 TABS., / 10 CAPS., 10 TABLETS, 15 CAPSULES, 100 ML
  const packPatterns = [
    /(?:FOR|PER|\/)\s*([0-9]+\s*(?:TABLETS?|TABS?(?:\.)?|CAPSULES?|CAPS?(?:\.)?|STRIPS?|PILLS?|ML|GM|AMP|VIALS?))/i,
    /\b([0-9]+\s*(?:TABLETS?|TABS?(?:\.)?|CAPSULES?|CAPS?(?:\.)?))/i,
  ];

  for (const pat of packPatterns) {
    const match = text.match(pat);
    if (match && match[1]) {
      packSize = match[1].trim();
      break;
    }
  }

  return {
    batchNumber,
    manufacturingDate,
    expiryDate,
    mrp,
    packSize,
    rawText,
  };
}

/**
 * Preprocesses a medicine blister strip / packaging image on an HTML5 canvas
 * to maximize OCR recognition accuracy.
 * Performs contrast stretching and thresholding to overcome metallic reflections and embossed text.
 */
export async function preprocessStripImage(imageSource: CanvasImageSource | File): Promise<HTMLCanvasElement> {
  let img: CanvasImageSource;

  if (imageSource instanceof File) {
    img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (e) => reject(new Error('Failed to load medicine image for processing: ' + e));
      image.src = URL.createObjectURL(imageSource);
    });
  } else {
    img = imageSource;
  }

  const canvas = document.createElement('canvas');
  const maxDimension = 1600;
  let width = (img as any).naturalWidth || (img as any).videoWidth || (img as any).width || 800;
  let height = (img as any).naturalHeight || (img as any).videoHeight || (img as any).height || 600;

  if (width > maxDimension || height > maxDimension) {
    if (width > height) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }
  }

  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // Draw image
  ctx.drawImage(img, 0, 0, width, height);

  // Apply Grayscale and Contrast Enhancement
  try {
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;

    // First pass: Calculate min and max luminance for contrast stretching
    let minLum = 255;
    let maxLum = 0;

    for (let i = 0; i < data.length; i += 4) {
      // Standard luminance calculation
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }

    const lumRange = Math.max(1, maxLum - minLum);

    // Second pass: Contrast stretch and slight sharpening
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      // Normalize and stretch between 0 and 255
      const stretched = Math.min(255, Math.max(0, ((lum - minLum) / lumRange) * 255));
      data[i] = stretched;
      data[i + 1] = stretched;
      data[i + 2] = stretched;
    }

    ctx.putImageData(imageData, 0, 0);
  } catch (err) {
    console.warn('Canvas image pixel filtering bypassed:', err);
  }

  return canvas;
}

/**
 * Extracts batch details from an image file using Tesseract OCR with preprocessing.
 */
export async function extractBatchInfoFromImage(
  fileOrCanvas: File | HTMLCanvasElement,
  onProgress?: (status: string, progress: number) => void
): Promise<ExtractedBatchInfo> {
  const { createWorker } = await import('tesseract.js');

  onProgress?.('Initializing OCR engine...', 10);

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        const percent = Math.round((m.progress || 0) * 80) + 15;
        onProgress?.(`Reading medicine strip text (${Math.round((m.progress || 0) * 100)}%)...`, percent);
      }
    },
  });

  try {
    let processedCanvas: HTMLCanvasElement;
    if (fileOrCanvas instanceof HTMLCanvasElement) {
      processedCanvas = fileOrCanvas;
    } else {
      onProgress?.('Preprocessing foil strip contrast...', 20);
      processedCanvas = await preprocessStripImage(fileOrCanvas);
    }

    onProgress?.('Extracting batch details from image...', 50);
    const { data } = await worker.recognize(processedCanvas);
    const rawText = data.text || '';

    onProgress?.('Parsing batch parameters...', 95);
    const parsed = parseMedicineBatchText(rawText);
    parsed.confidence = data.confidence;

    return parsed;
  } finally {
    await worker.terminate();
  }
}
