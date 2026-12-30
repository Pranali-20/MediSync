import * as pdfjsLib from 'pdfjs-dist';
import {
  parseDistributorBillLines,
  isNonMedicineRow,
  BillTextLine,
} from './distributorBillParser';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export interface ImportedBillRow {
  medicineName: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  purchasePrice: number;
  sellingPrice: number;
  manufacturer?: string;
}

function groupBillSegments(
  segments: Array<{ text: string; x: number; y: number }>,
  tolerance: number
): BillTextLine[] {
  const sorted = [...segments].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: Array<{ y: number; segments: Array<{ text: string; x: number }> }> = [];

  sorted.forEach(({ text, x, y }) => {
    if (!text.trim()) return;
    let line = lines.find((candidate) => Math.abs(candidate.y - y) <= tolerance);
    if (!line) {
      line = { y, segments: [] };
      lines.push(line);
    }
    line.segments.push({ text: text.trim(), x });
  });

  return lines
    .sort((a, b) => a.y - b.y)
    .map(({ segments: lineSegments }) => ({
      segments: lineSegments.sort((a, b) => a.x - b.x),
    }));
}

async function extractImageLines(
  file: File,
  onProgress?: (msg: string) => void
): Promise<BillTextLine[]> {
  onProgress?.('Processing bill photo with local OCR...');
  const { createWorker } = await import('tesseract.js');
  const ocrWorker = await createWorker('eng', 1, {
    logger: (message) => {
      if (message.status === 'recognizing text') {
        onProgress?.(`Recognizing bill text (${Math.round((message.progress || 0) * 100)}%)...`);
      }
    },
  });

  try {
    const { data } = await ocrWorker.recognize(file);
    const words = ((data as any).words || []).map((word: any) => ({
      text: word.text,
      x: word.bbox.x0,
      y: word.bbox.y0,
    }));
    return groupBillSegments(words, 14);
  } finally {
    await ocrWorker.terminate();
  }
}

async function extractPdfLines(
  file: File,
  onProgress?: (msg: string) => void
): Promise<BillTextLine[]> {
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const extractedPages: BillTextLine[][] = [];
  let ocrWorker: Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>> | undefined;

  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      onProgress?.(`Reading PDF page ${pageNumber} of ${pdf.numPages}...`);
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const textSegments = textContent.items.flatMap((item) => {
        if (!('str' in item) || !item.str.trim()) return [];
        return [{ text: item.str, x: item.transform[4], y: -item.transform[5] }];
      });

      const textLines = groupBillSegments(textSegments, 4);
      if (textSegments.length > 3 && parseDistributorBillLines(textLines).length > 0) {
        extractedPages.push(textLines);
        continue;
      }

      onProgress?.(`Scanning image PDF page ${pageNumber} of ${pdf.numPages} locally...`);
      if (!ocrWorker) {
        const { createWorker } = await import('tesseract.js');
        ocrWorker = await createWorker('eng', 1, {
          logger: (message) => {
            if (message.status === 'recognizing text') {
              onProgress?.(`Recognizing bill text (${Math.round((message.progress || 0) * 100)}%)...`);
            }
          },
        });
      }

      const viewport = page.getViewport({ scale: 2.2 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Unable to prepare PDF page for OCR.');
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      const { data } = await ocrWorker.recognize(canvas);
      const words = ((data as any).words || []).map((word: any) => ({
        text: word.text,
        x: word.bbox.x0,
        y: word.bbox.y0,
      }));
      extractedPages.push(groupBillSegments(words, 12));
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    await ocrWorker?.terminate();
  }

  return extractedPages.flat();
}

export async function readDistributorBillFile(
  file: File,
  onProgress?: (msg: string) => void
): Promise<ImportedBillRow[]> {
  const fileName = file.name.toLowerCase();
  const isCsv = fileName.endsWith('.csv') || file.type === 'text/csv' || file.type === 'application/vnd.ms-excel';
  const isPdf = fileName.endsWith('.pdf') || file.type === 'application/pdf';
  const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(fileName);

  if (!isPdf && !isImage && !isCsv) {
    throw new Error('Unsupported format. Please upload a PDF, photo (PNG/JPG/WEBP), or CSV distributor bill.');
  }

  const currentYear = new Date().getFullYear();

  if (isCsv) {
    onProgress?.('Reading CSV distributor invoice...');
    const text = await file.text();
    const rows = text.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
    const parsedRows: ImportedBillRow[] = [];

    const isHeader = rows.length > 0 && /medicine|product|name|item|batch|exp|qty|rate|mrp|ptr/i.test(rows[0]);
    const startIdx = isHeader ? 1 : 0;

    let nameCol = 0;
    let batchCol = 1;
    let expCol = 2;
    let qtyCol = 3;
    let ptrCol = 4;
    let mrpCol = 5;
    let mfrCol = 6;

    if (isHeader) {
      const headerCols = rows[0].split(/,|\t/).map((c) => c.replace(/^["']|["']$/g, '').trim().toLowerCase());
      headerCols.forEach((col, idx) => {
        if (/name|product|medicine|item|description|particulars/i.test(col)) nameCol = idx;
        else if (/batch|lot|b\.?\s*no/i.test(col)) batchCol = idx;
        else if (/exp/i.test(col)) expCol = idx;
        else if (/qty|quantity|units|packs|nos/i.test(col)) qtyCol = idx;
        else if (/rate|ptr|cost|price|unit\s*price/i.test(col)) ptrCol = idx;
        else if (/mrp|retail/i.test(col)) mrpCol = idx;
        else if (/mfr|mfg|company|manufacturer/i.test(col)) mfrCol = idx;
      });
    }

    for (let i = startIdx; i < rows.length; i++) {
      const cols = rows[i].split(/,|\t/).map((c) => c.replace(/^["']|["']$/g, '').trim());
      const rawName = cols[nameCol] || cols[0] || '';
      if (rawName && !isNonMedicineRow(rawName)) {
        const rawPtr = Number(cols[ptrCol]) || 20;
        const rawMrp = Number(cols[mrpCol]) || Number((rawPtr * 1.25).toFixed(2));
        parsedRows.push({
          medicineName: rawName,
          batchNumber: cols[batchCol] || `LOT-${currentYear}-${Math.floor(1000 + Math.random() * 9000)}`,
          expiryDate: cols[expCol] && /\d/.test(cols[expCol]) ? cols[expCol] : `${currentYear + 2}-12-31`,
          quantity: Math.max(1, Number(cols[qtyCol]) || 10),
          purchasePrice: Math.max(0.01, rawPtr),
          sellingPrice: Math.max(0.01, rawMrp),
          manufacturer: cols[mfrCol] || 'Distributor Supply',
        });
      }
    }

    if (!parsedRows.length) {
      throw new Error('No valid medicine rows found in CSV.');
    }
    return parsedRows;
  }

  const lines = isPdf
    ? await extractPdfLines(file, onProgress)
    : await extractImageLines(file, onProgress);

  onProgress?.('Extracting ordered medicines from bill...');
  const parsed = parseDistributorBillLines(lines);

  if (!parsed.length) {
    throw new Error(
      'No medicine rows could be recognized in this PDF/photo. Please verify the bill is clear and contains medicine product rows.'
    );
  }

  return parsed.map((item) => ({
    medicineName: item.medicineName,
    quantity: Math.max(1, Number(item.quantity) || 1),
    purchasePrice: Math.max(0.01, Number(item.purchasePrice) || 10),
    sellingPrice:
      item.sellingPrice && item.sellingPrice > 0
        ? Number(item.sellingPrice)
        : Number(((item.purchasePrice || 10) * 1.25).toFixed(2)),
    batchNumber:
      item.batchNumber && item.batchNumber.trim()
        ? item.batchNumber.trim()
        : `LOT-${currentYear}-${Math.floor(1000 + Math.random() * 9000)}`,
    expiryDate:
      item.expiryDate && item.expiryDate.trim()
        ? item.expiryDate.trim()
        : `${currentYear + 2}-12-31`,
    manufacturer: item.manufacturer,
  }));
}

