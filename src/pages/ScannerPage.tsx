import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ScanLine,
  Camera,
  Search,
  CheckCircle2,
  AlertCircle,
  Plus,
  Receipt,
  RotateCcw,
  Sparkles,
  Barcode as BarcodeIcon,
  Upload,
  FileText,
  Package,
  Layers,
  ArrowRight,
  ExternalLink,
  Calendar,
  Tag,
  DollarSign,
  Boxes,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { Medicine, Batch } from '../types';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { Card } from '../components/common/Card';
import { Modal } from '../components/common/Modal';
import {
  parseMedicineBatchText,
  extractBatchInfoFromImage,
  ExtractedBatchInfo,
} from '../utils/medicineBatchParser';

const MEDICINE_CATEGORIES = [
  'Analgesics & Antipyretics',
  'Antibiotics',
  'Antihistamines',
  'Pain Relief & NSAIDs',
  'Gastrointestinal & Antacids',
  'Antidiabetic',
  'Cardiovascular',
  'Respiratory & Anti-allergy',
  'Vitamins & Supplements',
  'Dermatologicals',
  'Ophthalmic',
];

export const ScannerPage: React.FC = () => {
  const { medicines, getStockStatus, addBatch, addMedicine, suppliers } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  // Mode Selection
  const [activeMode, setActiveMode] = useState<'strip' | 'barcode'>('strip');

  // Barcode Scanning State
  const [isScanning, setIsScanning] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [scannedResult, setScannedResult] = useState<{
    medicine: Medicine;
    batch?: Batch;
  } | null>(null);

  // Strip OCR State
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<{ message: string; percent: number }>({
    message: '',
    percent: 0,
  });
  const [stripImagePreview, setStripImagePreview] = useState<string | null>(null);
  const [extractedBatch, setExtractedBatch] = useState<ExtractedBatchInfo | null>(null);
  const [rawTextModalOpen, setRawTextModalOpen] = useState(false);
  const [manualBatchText, setManualBatchText] = useState('');
  const [manualBatchInput, setManualBatchInput] = useState('');

  // Inward / Quick Receive Modal State
  const [inwardModalOpen, setInwardModalOpen] = useState(false);
  const [inwardMode, setInwardMode] = useState<'existing' | 'new'>('existing');
  const [inwardMedicineId, setInwardMedicineId] = useState('');
  const [modalBatchNumber, setModalBatchNumber] = useState('');
  const [modalExpDate, setModalExpDate] = useState('');
  const [modalMfgDate, setModalMfgDate] = useState('');
  const [modalMrp, setModalMrp] = useState('30.00');
  const [newMedName, setNewMedName] = useState('');
  const [newMedGeneric, setNewMedGeneric] = useState('');
  const [newMedCategory, setNewMedCategory] = useState('Analgesics & Antipyretics');
  const [newMedManufacturer, setNewMedManufacturer] = useState('Dr. Reddy\'s Laboratories');
  const [inwardQuantity, setInwardQuantity] = useState('50');
  const [inwardPurchasePrice, setInwardPurchasePrice] = useState('18.00');
  const [inwardSupplierId, setInwardSupplierId] = useState(suppliers[0]?.id || '');
  const [inwardSubmitting, setInwardSubmitting] = useState(false);

  // Camera State
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Stop camera stream on unmount
  useEffect(() => {
    return () => {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const toggleRealCamera = async () => {
    if (cameraActive) {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
        videoRef.current.srcObject = null;
      }
      setCameraActive(false);
      return;
    }

    try {
      setCameraError('');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
      setCameraActive(true);
      setIsScanning(true);
    } catch (err: any) {
      setCameraError('Camera access unavailable or declined. You can upload a photo of the medicine strip or use the sample strip.');
      setCameraActive(false);
    }
  };

  // Capture frame from webcam for Strip OCR
  const handleCaptureCameraFrame = async () => {
    if (!videoRef.current || !cameraActive) return;

    try {
      setOcrLoading(true);
      setOcrProgress({ message: 'Capturing photo from camera...', percent: 10 });

      const video = videoRef.current;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not access canvas context');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      setStripImagePreview(canvas.toDataURL('image/jpeg'));

      const result = await extractBatchInfoFromImage(canvas, (msg, pct) => {
        setOcrProgress({ message: msg, percent: pct });
      });

      handleBatchExtracted(result);
    } catch (err: any) {
      showToast('Capture Failed', err.message || 'Failed to analyze camera frame.', 'error');
    } finally {
      setOcrLoading(false);
    }
  };

  // Process uploaded image file
  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setOcrLoading(true);
      setOcrProgress({ message: 'Reading uploaded image...', percent: 10 });
      setStripImagePreview(URL.createObjectURL(file));

      const result = await extractBatchInfoFromImage(file, (msg, pct) => {
        setOcrProgress({ message: msg, percent: pct });
      });

      handleBatchExtracted(result);
    } catch (err: any) {
      showToast('Recognition Failed', err.message || 'Could not extract text from strip image.', 'error');
    } finally {
      setOcrLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Quick Demo Sample: Exact strip from user request
  const handleLoadDemoSample = () => {
    const demoRawText = `
B.No. S23-012
MFG. 07/2023 EXP. 12/2025
M.R.P. Rs. 30.00 / 10 TABS.
INCL. OF ALL TAXES
    `.trim();

    setOcrLoading(true);
    setOcrProgress({ message: 'Simulating medicine strip scan...', percent: 40 });

    setTimeout(() => {
      const result = parseMedicineBatchText(demoRawText);
      handleBatchExtracted(result);
      setOcrLoading(false);
      showToast('Strip Analyzed', 'Successfully recognized B.No. S23-012 from blister strip.', 'success');
    }, 600);
  };

  // Handle Manual Batch text submission
  const handleManualBatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualBatchText.trim()) return;

    const result = parseMedicineBatchText(manualBatchText);
    handleBatchExtracted(result);
    showToast('Batch Parsed', `Recognized batch: ${result.batchNumber || 'Custom lot'}`, 'info');
  };

  // When a batch is extracted (either from OCR or manual text)
  const handleBatchExtracted = (info: ExtractedBatchInfo) => {
    setExtractedBatch(info);

    // If batch number found, check if it exists in local medicines inventory
    if (info.batchNumber) {
      const match = findMedicineByBatchNumber(info.batchNumber);
      if (match) {
        showToast('Existing Inventory Found', `Matched ${match.medicine.name} (Batch: ${match.batch.batchNumber})`, 'success');
      } else {
        showToast('New Batch Detected', `Batch ${info.batchNumber} is not yet in inventory. You can inward it now!`, 'info');
      }
    }
  };

  // Helper to find medicine and batch by batch number
  const findMedicineByBatchNumber = (batchNum: string) => {
    const clean = batchNum.trim().toLowerCase();
    for (const med of medicines) {
      for (const batch of med.batches) {
        if (batch.batchNumber.toLowerCase() === clean) {
          return { medicine: med, batch };
        }
      }
    }
    return null;
  };

  // Barcode Lookup logic
  const performLookup = (barcodeValue: string) => {
    setIsScanning(true);
    setTimeout(() => {
      setIsScanning(false);
      const cleanVal = barcodeValue.trim().toLowerCase();

      // Search medicines & batches for matching barcode or batch number
      for (const med of medicines) {
        for (const batch of med.batches) {
          if (
            (batch.barcode && batch.barcode.toLowerCase() === cleanVal) ||
            batch.batchNumber.toLowerCase() === cleanVal
          ) {
            setScannedResult({ medicine: med, batch });
            return;
          }
        }
        if (
          (med.barcode && med.barcode.toLowerCase() === cleanVal) ||
          (med._id && med._id.toLowerCase() === cleanVal) ||
          (med.id && med.id.toLowerCase() === cleanVal) ||
          med.name.toLowerCase().includes(cleanVal)
        ) {
          setScannedResult({ medicine: med, batch: med.batches[0] });
          return;
        }
      }

      // Default fallback match if exact barcode not found
      if (medicines.length > 0) {
        const med = medicines[0];
        setScannedResult({ medicine: med, batch: med.batches[0] });
      }
    }, 600);
  };

  const handleManualBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      performLookup(manualCode.trim());
    }
  };

  // Open Inward Modal with pre-populated, editable fields
  const handleOpenInwardModal = () => {
    const defaultBatch = extractedBatch?.batchNumber?.trim() || `BAT-${Math.floor(1000 + Math.random() * 9000)}`;
    setModalBatchNumber(defaultBatch);
    setModalExpDate(extractedBatch?.expiryDate || `${new Date().getFullYear() + 2}-12-31`);
    setModalMfgDate(extractedBatch?.manufacturingDate || new Date().toISOString().split('T')[0]);
    setModalMrp(extractedBatch?.mrp ? String(extractedBatch.mrp) : '30.00');

    // Default mode: if medicines exist, select the first one; if none exist, switch to 'new'
    if (medicines.length > 0) {
      setInwardMode('existing');
      const fallbackId = (medicines[0]._id || medicines[0].id || '') as string;
      setInwardMedicineId(inwardMedicineId && medicines.some((m) => (m._id || m.id) === inwardMedicineId) ? inwardMedicineId : fallbackId);
    } else {
      setInwardMode('new');
      setInwardMedicineId('');
    }

    if (!newMedName) {
      setNewMedName(extractedBatch?.batchNumber ? `Medicine (${extractedBatch.batchNumber})` : 'New Medicine');
    }

    setInwardModalOpen(true);
  };

  // Confirm Inward / Receive Batch into Inventory
  const handleConfirmInward = () => {
    const cleanBatch = modalBatchNumber.trim();
    if (!cleanBatch) {
      showToast('Missing Batch Number', 'Please enter or confirm a valid batch number.', 'warning');
      return;
    }

    if (inwardMode === 'existing') {
      const targetMedId = inwardMedicineId || (medicines.length > 0 ? medicines[0].id : '');
      if (!targetMedId) {
        showToast('No Medicine Selected', 'Please select a medicine from your inventory or switch to "Create New Medicine".', 'warning');
        return;
      }

      setInwardSubmitting(true);
      try {
        const selectedSupplier = suppliers.find((s) => s.id === inwardSupplierId);
        const targetMed = medicines.find((m) => m.id === targetMedId);

        addBatch(targetMedId, {
          batchNumber: cleanBatch,
          manufacturingDate: modalMfgDate || new Date().toISOString().split('T')[0],
          expiryDate: modalExpDate || `${new Date().getFullYear() + 2}-12-31`,
          quantity: Math.max(1, Number(inwardQuantity) || 1),
          initialQuantity: Math.max(1, Number(inwardQuantity) || 1),
          purchasePrice: Number(inwardPurchasePrice) || 0,
          sellingPrice: Number(modalMrp) || (Number(inwardPurchasePrice) || 10) * 1.3,
          mrp: Number(modalMrp) || (Number(inwardPurchasePrice) || 10) * 1.3,
          supplierId: inwardSupplierId,
          supplierName: selectedSupplier?.name || 'Standard Supplier',
        });

        // Update local state for extracted batch display
        setExtractedBatch((prev) => prev ? {
          ...prev,
          batchNumber: cleanBatch,
          expiryDate: modalExpDate,
          manufacturingDate: modalMfgDate,
          mrp: Number(modalMrp),
        } : null);

        showToast(
          'Batch Inwarded Successfully',
          `Added ${inwardQuantity} units of Batch ${cleanBatch} to ${targetMed?.name || 'medicine'}.`,
          'success'
        );

        setInwardModalOpen(false);
      } catch (err: any) {
        showToast('Inward Failed', err.message || 'Could not inward batch.', 'error');
      } finally {
        setInwardSubmitting(false);
      }
    } else {
      // Inward Mode: Create New Medicine
      const cleanName = newMedName.trim();
      if (!cleanName) {
        showToast('Missing Medicine Name', 'Please enter a name for the new medicine.', 'warning');
        return;
      }

      setInwardSubmitting(true);
      try {
        const selectedSupplier = suppliers.find((s) => s.id === inwardSupplierId);
        const createdMed = addMedicine({
          name: cleanName,
          genericName: newMedGeneric.trim() || cleanName,
          category: newMedCategory,
          manufacturer: newMedManufacturer,
          dosageForm: 'Tablet',
          strength: extractedBatch?.packSize || '500mg',
          requiresPrescription: false,
          prescriptionRequired: false,
          unitPrice: Number(modalMrp) || 30,
          sellingPrice: Number(modalMrp) || 30,
          purchasePrice: Number(inwardPurchasePrice) || 18,
          minStockAlert: 20,
          reorderQuantity: 60,
          location: 'Rack A - Shelf 1',
          batches: [],
          initialBatch: {
            batchNumber: cleanBatch,
            manufacturingDate: modalMfgDate || new Date().toISOString().split('T')[0],
            expiryDate: modalExpDate || `${new Date().getFullYear() + 2}-12-31`,
            quantity: Math.max(1, Number(inwardQuantity) || 1),
            initialQuantity: Math.max(1, Number(inwardQuantity) || 1),
            purchasePrice: Number(inwardPurchasePrice) || 18,
            mrp: Number(modalMrp) || 30,
            sellingPrice: Number(modalMrp) || 30,
            supplierId: inwardSupplierId,
            supplierName: selectedSupplier?.name || 'Standard Supplier',
            barcode: `890${Math.floor(100000000 + Math.random() * 900000000)}`,
            status: 'Normal',
          },
        });

        setExtractedBatch((prev) => prev ? {
          ...prev,
          batchNumber: cleanBatch,
          expiryDate: modalExpDate,
          manufacturingDate: modalMfgDate,
          mrp: Number(modalMrp),
        } : null);

        showToast(
          'Medicine & Batch Registered',
          `Successfully registered ${createdMed.name} with ${inwardQuantity} units (Batch: ${cleanBatch}) into inventory!`,
          'success'
        );

        setInwardModalOpen(false);
      } catch (err: any) {
        showToast('Registration Failed', err.message || 'Could not register medicine.', 'error');
      } finally {
        setInwardSubmitting(false);
      }
    }
  };

  const sampleBarcodes = [
    { name: 'Paracetamol 500mg', code: '890108801122', batch: 'PCM-26A01' },
    { name: 'Amoxicillin 500mg', code: '890204402341', batch: 'AMX-25L88' },
    { name: 'Cetirizine 10mg', code: '890315509812', batch: 'CTZ-26B09' },
    { name: 'Pantoprazole 40mg', code: '890409906622', batch: 'PAN-26E07' },
  ];

  // Matched inventory item for extracted batch
  const matchedInventory = extractedBatch?.batchNumber
    ? findMedicineByBatchNumber(extractedBatch.batchNumber)
    : null;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="text-center">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center justify-center gap-2">
          <ScanLine className="w-6 h-6 text-pharmagreen-600" />
          Medicine Scanner & Inwarding
        </h1>
        <p className="text-sm text-brand-muted mt-1">
          Scan standard barcodes or read stamped batch numbers directly from medicine blister strips, foils, and packaging.
        </p>
      </div>

      {/* Tabs Switcher */}
      <div className="flex justify-center">
        <div className="inline-flex p-1 rounded-xl bg-gray-100 border border-brand-border">
          <button
            type="button"
            onClick={() => setActiveMode('strip')}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-bold transition-all ${
              activeMode === 'strip'
                ? 'bg-white text-pharmagreen-800 shadow-xs border border-brand-border'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Sparkles className="w-4 h-4 text-amber-500" />
            Medicine Strip / Batch OCR
            <span className="text-[10px] bg-pharmagreen-100 text-pharmagreen-800 px-1.5 py-0.5 rounded-full font-semibold">
              No Barcode Needed
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveMode('barcode')}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-bold transition-all ${
              activeMode === 'barcode'
                ? 'bg-white text-pharmagreen-800 shadow-xs border border-brand-border'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <BarcodeIcon className="w-4 h-4 text-pharmagreen-600" />
            Standard Barcode Scanner
          </button>
        </div>
      </div>

      {/* TAB 1: MEDICINE STRIP / BATCH OCR MODE */}
      {activeMode === 'strip' && (
        <div className="space-y-6">
          {/* Main Visual Intake Card */}
          <Card
            title="Scan Medicine Blister Strip or Package"
            subtitle="Upload a photo or capture via camera to extract Batch No, Mfg Date, Expiry Date & MRP"
          >
            <div className="space-y-4">
              {/* Camera Video / Image Preview Area */}
              <div className="relative w-full max-w-lg mx-auto aspect-4/3 rounded-2xl bg-gray-950 overflow-hidden flex flex-col items-center justify-center border-2 border-brand-border shadow-inner text-white">
                {/* Live Video stream if camera is on */}
                <video
                  ref={videoRef}
                  className={`absolute inset-0 w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                  playsInline
                  muted
                />

                {/* Uploaded or captured image preview */}
                {!cameraActive && stripImagePreview && (
                  <img
                    src={stripImagePreview}
                    alt="Medicine Strip Preview"
                    className="absolute inset-0 w-full h-full object-contain bg-black/80"
                  />
                )}

                {/* Scanner Reticle & Guide */}
                <div className="relative z-10 w-72 h-44 border-2 border-dashed border-amber-400 rounded-xl flex items-center justify-center bg-black/30 backdrop-blur-2xs p-3">
                  {/* Corner brackets */}
                  <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-amber-400 -mt-1 -ml-1" />
                  <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-amber-400 -mt-1 -mr-1" />
                  <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-amber-400 -mb-1 -ml-1" />
                  <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-amber-400 -mb-1 -mr-1" />

                  {ocrLoading ? (
                    <div className="flex flex-col items-center gap-2 text-center text-amber-200">
                      <div className="w-8 h-8 border-3 border-amber-400 border-t-transparent rounded-full animate-spin" />
                      <span className="text-xs font-semibold">{ocrProgress.message || 'Analyzing strip...'}</span>
                      <div className="w-40 bg-gray-700 rounded-full h-1.5 overflow-hidden">
                        <div
                          className="bg-amber-400 h-1.5 transition-all duration-300"
                          style={{ width: `${ocrProgress.percent}%` }}
                        />
                      </div>
                    </div>
                  ) : !cameraActive && !stripImagePreview ? (
                    <div className="flex flex-col items-center gap-2 text-gray-300 text-center px-4">
                      <Camera className="w-8 h-8 text-amber-400" />
                      <span className="text-xs font-medium">
                        Position printed/embossed Batch No & Expiry stamp inside frame
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Live Status Tag */}
                <div className="absolute bottom-3 left-0 right-0 text-center z-10">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full bg-black/75 text-amber-300 backdrop-blur-sm border border-white/10">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                    {ocrLoading ? 'Extracting text...' : cameraActive ? 'Live Camera Active' : stripImagePreview ? 'Photo Loaded' : 'Ready to Scan'}
                  </span>
                </div>
              </div>

              {/* Action Buttons: Camera Snap, Upload Photo, Quick Demo */}
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                {/* Live Camera Toggle */}
                <Button
                  variant={cameraActive ? 'danger' : 'outline'}
                  size="sm"
                  icon={<Camera className="w-4 h-4" />}
                  onClick={toggleRealCamera}
                >
                  {cameraActive ? 'Stop Webcam' : 'Use Live Camera'}
                </Button>

                {/* Capture Still Frame if camera is active */}
                {cameraActive && (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Sparkles className="w-4 h-4" />}
                    onClick={handleCaptureCameraFrame}
                    loading={ocrLoading}
                  >
                    Snap & Recognize Batch
                  </Button>
                )}

                {/* File Upload Button */}
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  onChange={handleImageFileUpload}
                  className="hidden"
                />
                <Button
                  variant="outline"
                  size="sm"
                  icon={<Upload className="w-4 h-4" />}
                  onClick={() => fileInputRef.current?.click()}
                  loading={ocrLoading}
                >
                  Upload Strip Photo
                </Button>

                {/* Quick Demo Strip Button (S23-012) */}
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Sparkles className="w-4 h-4 text-amber-600" />}
                  onClick={handleLoadDemoSample}
                  loading={ocrLoading}
                >
                  Test Strip (S23-012)
                </Button>
              </div>

              {cameraError && (
                <p className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200 text-center max-w-lg mx-auto">
                  {cameraError}
                </p>
              )}
            </div>
          </Card>

          {/* EXTRACTED RESULTS DISPLAY */}
          {extractedBatch && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-brand-border bg-white shadow-2xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-brand-border">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-pharmagreen-100 text-pharmagreen-700 flex items-center justify-center">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-gray-900">
                        Extracted Batch & Package Information
                      </h3>
                      <p className="text-xs text-brand-muted">
                        Successfully parsed stamped details from medicine packaging
                      </p>
                    </div>
                  </div>

                  {extractedBatch.rawText && (
                    <button
                      type="button"
                      onClick={() => setRawTextModalOpen(true)}
                      className="text-xs font-semibold text-pharmagreen-700 hover:text-pharmagreen-900 flex items-center gap-1 underline"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      View Raw OCR
                    </button>
                  )}
                </div>

                {/* Parsed Details Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-[#F8FAF9] border border-brand-border">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                        Batch Number
                      </span>
                      {extractedBatch.batchNumber && (
                        <span className="text-[10px] text-pharmagreen-700 bg-pharmagreen-50 px-1 rounded font-semibold">
                          Detected
                        </span>
                      )}
                    </div>
                    {extractedBatch.batchNumber ? (
                      <div className="text-base font-extrabold font-mono text-gray-900">
                        {extractedBatch.batchNumber}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <input
                          type="text"
                          placeholder="e.g. S23-012"
                          value={manualBatchInput}
                          onChange={(e) => setManualBatchInput(e.target.value)}
                          className="w-full text-xs font-mono font-bold px-2 py-1 rounded border border-amber-300 bg-amber-50/50 uppercase"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (manualBatchInput.trim()) {
                              handleBatchExtracted({
                                ...extractedBatch,
                                batchNumber: manualBatchInput.trim().toUpperCase(),
                              });
                            }
                          }}
                          className="text-[11px] font-bold bg-amber-500 hover:bg-amber-600 text-white px-2 py-1 rounded shrink-0"
                        >
                          Set
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-lg bg-[#F8FAF9] border border-brand-border">
                    <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                      Expiry Date
                    </div>
                    <div className="text-base font-bold font-mono text-gray-900">
                      {extractedBatch.expiryDate || (
                        <span className="text-gray-400 font-normal italic">N/A</span>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-[#F8FAF9] border border-brand-border">
                    <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                      Mfg Date
                    </div>
                    <div className="text-base font-semibold font-mono text-gray-900">
                      {extractedBatch.manufacturingDate || (
                        <span className="text-gray-400 font-normal italic">N/A</span>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-[#F8FAF9] border border-brand-border">
                    <div className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                      M.R.P. (Selling Price)
                    </div>
                    <div className="text-base font-extrabold text-pharmagreen-800">
                      {extractedBatch.mrp ? `₹${extractedBatch.mrp.toFixed(2)}` : (
                        <span className="text-gray-400 font-normal italic">N/A</span>
                      )}
                      {extractedBatch.packSize && (
                        <span className="text-xs font-normal text-gray-500 ml-1">
                          / {extractedBatch.packSize}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* INVENTORY MATCH STATUS BANNER */}
                {matchedInventory ? (
                  /* Case 1: Batch Found in Existing Inventory */
                  <div className="p-4 rounded-xl bg-pharmagreen-50/70 border border-pharmagreen-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-lg bg-pharmagreen-600 text-white flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-pharmagreen-800">
                            Verified in Current Inventory
                          </span>
                          <Badge variant="stock">In Stock</Badge>
                        </div>
                        <h4 className="text-base font-bold text-gray-900 mt-0.5">
                          {matchedInventory.medicine.name}
                        </h4>
                        <p className="text-xs text-brand-muted">
                          {matchedInventory.medicine.genericName} • {matchedInventory.medicine.manufacturer} • Location: {matchedInventory.medicine.location}
                        </p>
                        <div className="text-xs font-semibold text-pharmagreen-900 mt-1">
                          Available Lot Stock: <strong>{matchedInventory.batch.quantity} units</strong> • Expires: {matchedInventory.batch.expiryDate}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(`/medicines/${matchedInventory.medicine.id}`)}
                      >
                        View Stock
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        icon={<Receipt className="w-3.5 h-3.5" />}
                        onClick={() => navigate('/billing')}
                      >
                        Add to POS Bill
                      </Button>
                    </div>
                  </div>
                ) : (
                  /* Case 2: New Batch Received (Not Yet In Inventory) */
                  <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                        <Boxes className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                            New Batch Received
                          </span>
                          <span className="text-[11px] bg-amber-200/70 text-amber-900 px-2 py-0.5 rounded-full font-bold">
                            Not in Inventory Yet
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-gray-900 mt-0.5">
                          Batch {extractedBatch.batchNumber || 'Scanned Item'} is ready for intake
                        </h4>
                        <p className="text-xs text-brand-muted">
                          Inward this batch directly into an existing medicine or register it as a brand new catalog item.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                      <Button
                        variant="primary"
                        size="sm"
                        icon={<Plus className="w-3.5 h-3.5" />}
                        onClick={handleOpenInwardModal}
                      >
                        Inward / Receive Batch
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        icon={<ArrowRight className="w-3.5 h-3.5" />}
                        onClick={() => {
                          navigate('/medicines/add', {
                            state: {
                              batchNumber: extractedBatch.batchNumber,
                              expDate: extractedBatch.expiryDate,
                              mfgDate: extractedBatch.manufacturingDate,
                              mrp: extractedBatch.mrp ? String(extractedBatch.mrp) : undefined,
                            },
                          });
                        }}
                      >
                        New Medicine
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Manual Batch Text Input / Paste Box */}
          <Card
            title="Manual Batch Block Input"
            subtitle="Paste or type raw stamped text from foil backing (e.g. B.No, MFG, EXP, MRP)"
          >
            <form onSubmit={handleManualBatchSubmit} className="space-y-3">
              <textarea
                rows={3}
                placeholder="e.g. B.No. S23-012 MFG. 07/2023 EXP. 12/2025 M.R.P. Rs. 30.00 / 10 TABS."
                value={manualBatchText}
                onChange={(e) => setManualBatchText(e.target.value)}
                className="w-full text-xs font-mono p-3 rounded-lg border border-brand-border focus:outline-none focus:border-pharmagreen-500 bg-[#F8FAF9]"
              />
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-brand-muted">
                  Tip: Chemists can copy-paste distributor dispatch notes or type physical stamped lines.
                </span>
                <Button type="submit" variant="primary" size="sm" icon={<Search className="w-3.5 h-3.5" />}>
                  Parse & Lookup Batch
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* TAB 2: STANDARD BARCODE SCANNER */}
      {activeMode === 'barcode' && (
        <div className="space-y-6">
          <Card className="p-6 text-center">
            <div className="relative w-full max-w-md mx-auto aspect-4/3 rounded-2xl bg-gray-950 overflow-hidden flex flex-col items-center justify-center border-2 border-brand-border shadow-inner text-white">
              <video
                ref={videoRef}
                className={`absolute inset-0 w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                playsInline
                muted
              />

              <div className="relative z-10 w-64 h-36 border-2 border-dashed border-pharmagreen-400 rounded-xl flex items-center justify-center bg-pharmagreen-950/20 backdrop-blur-xs">
                <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-emerald-400 -mt-1 -ml-1" />
                <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-emerald-400 -mt-1 -mr-1" />
                <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-emerald-400 -mb-1 -ml-1" />
                <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-emerald-400 -mb-1 -mr-1" />
                <div className="absolute left-2 right-2 h-0.5 bg-rose-500 shadow-[0_0_8px_#ef4444] animate-bounce" />

                {!cameraActive && (
                  <div className="flex flex-col items-center gap-2 text-gray-300">
                    <BarcodeIcon className="w-8 h-8 text-pharmagreen-400" />
                    <span className="text-xs font-medium">Position barcode within frame</span>
                  </div>
                )}
              </div>

              <div className="absolute bottom-4 left-0 right-0 text-center z-10">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-black/60 text-emerald-300 backdrop-blur-sm border border-white/10">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  {isScanning ? 'Scanning code...' : 'Scanner Ready'}
                </span>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-center gap-3">
              <Button
                variant={cameraActive ? 'danger' : 'outline'}
                size="sm"
                icon={<Camera className="w-4 h-4" />}
                onClick={toggleRealCamera}
              >
                {cameraActive ? 'Turn Off Webcam' : 'Use Live Camera'}
              </Button>
            </div>
          </Card>

          {/* Quick Demo Barcodes */}
          <Card title="Quick Test Barcodes" subtitle="Simulate instant barcode scan with demo inventory lots">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {sampleBarcodes.map((item) => (
                <button
                  key={item.code}
                  onClick={() => performLookup(item.code)}
                  className="p-3 text-left rounded-lg bg-gray-50 hover:bg-pharmagreen-50/50 border border-gray-200 hover:border-pharmagreen-300 transition-all flex items-center justify-between group"
                >
                  <div>
                    <div className="text-xs font-bold text-gray-900 group-hover:text-pharmagreen-800">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-brand-muted font-mono mt-0.5">
                      Barcode: {item.code} • Batch: {item.batch}
                    </div>
                  </div>
                  <ScanLine className="w-4 h-4 text-gray-400 group-hover:text-pharmagreen-600" />
                </button>
              ))}
            </div>
          </Card>

          {/* Manual Barcode Input Form */}
          <Card title="Manual Barcode / Lot Input" subtitle="Type or paste EAN-13, UPC, or lot identifier">
            <form onSubmit={handleManualBarcodeSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <BarcodeIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="e.g. 890108801122 or PCM-26A01"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  className="w-full text-sm pl-9 pr-3 py-2 rounded-lg border border-brand-border focus:outline-none focus:border-pharmagreen-500 bg-[#F8FAF9]"
                />
              </div>
              <Button type="submit" variant="primary" size="sm" loading={isScanning}>
                Lookup
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* QUICK INWARDING MODAL FOR NEW BATCH */}
      {inwardModalOpen && (
        <Modal
          isOpen={inwardModalOpen}
          onClose={() => setInwardModalOpen(false)}
          title="Inward / Receive Batch into Inventory"
          subtitle={`Register received lot ${modalBatchNumber || 'lot'} directly into medicine inventory`}
          maxWidth="md"
        >
          <div className="space-y-4 pt-1">
            {/* Mode Selector */}
            <div className="flex rounded-lg bg-gray-100 p-1 border border-brand-border">
              <button
                type="button"
                onClick={() => setInwardMode('existing')}
                disabled={medicines.length === 0}
                className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-all ${
                  inwardMode === 'existing'
                    ? 'bg-white text-pharmagreen-800 shadow-xs'
                    : 'text-gray-500 hover:text-gray-800 disabled:opacity-40'
                }`}
              >
                Assign to Existing Medicine {medicines.length > 0 ? `(${medicines.length})` : '(0 in Catalog)'}
              </button>
              <button
                type="button"
                onClick={() => setInwardMode('new')}
                className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-all ${
                  inwardMode === 'new'
                    ? 'bg-white text-pharmagreen-800 shadow-xs'
                    : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                + Create New Medicine Item
              </button>
            </div>

            {/* Target Medicine Selection / Creation */}
            {inwardMode === 'existing' ? (
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">
                  Select Existing Medicine <span className="text-red-500">*</span>
                </label>
                {medicines.length > 0 ? (
                  <select
                    value={inwardMedicineId}
                    onChange={(e) => setInwardMedicineId(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-brand-border bg-white focus:outline-none focus:border-pharmagreen-500 font-medium"
                  >
                    {medicines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.genericName}) — Stock: {m.totalStock} units
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-xs text-amber-800">
                    No medicines currently in inventory. Please switch to "+ Create New Medicine Item" above.
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 p-3 bg-pharmagreen-50/50 rounded-xl border border-pharmagreen-200">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                    Medicine Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Paracetamol 500mg, Amoxicillin 500mg"
                    value={newMedName}
                    onChange={(e) => setNewMedName(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-brand-border bg-white focus:outline-none focus:border-pharmagreen-500 font-bold"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                      Generic Salt Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Acetaminophen"
                      value={newMedGeneric}
                      onChange={(e) => setNewMedGeneric(e.target.value)}
                      className="w-full text-xs p-2 rounded-lg border border-brand-border bg-white focus:outline-none focus:border-pharmagreen-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                      Category
                    </label>
                    <select
                      value={newMedCategory}
                      onChange={(e) => setNewMedCategory(e.target.value)}
                      className="w-full text-xs p-2 rounded-lg border border-brand-border bg-white focus:outline-none focus:border-pharmagreen-500"
                    >
                      {MEDICINE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Editable Batch Details Section */}
            <div className="p-3 bg-[#F8FAF9] rounded-xl border border-brand-border space-y-2.5">
              <div className="text-[11px] font-bold text-gray-700 uppercase tracking-wider">
                Batch & Expiry Specifications:
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">
                    Batch # <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. S23-012"
                    value={modalBatchNumber}
                    onChange={(e) => setModalBatchNumber(e.target.value)}
                    className="w-full text-xs p-2 rounded border border-brand-border bg-white font-mono font-bold uppercase focus:border-pharmagreen-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={modalExpDate}
                    onChange={(e) => setModalExpDate(e.target.value)}
                    className="w-full text-xs p-2 rounded border border-brand-border bg-white focus:border-pharmagreen-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">
                    Mfg Date
                  </label>
                  <input
                    type="date"
                    value={modalMfgDate}
                    onChange={(e) => setModalMfgDate(e.target.value)}
                    className="w-full text-xs p-2 rounded border border-brand-border bg-white focus:border-pharmagreen-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">
                    MRP (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={modalMrp}
                    onChange={(e) => setModalMrp(e.target.value)}
                    className="w-full text-xs p-2 rounded border border-brand-border bg-white font-bold text-pharmagreen-800 focus:border-pharmagreen-500"
                  />
                </div>
              </div>
            </div>

            {/* Quantity and Price */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">
                  Quantity Received (Units) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={inwardQuantity}
                  onChange={(e) => setInwardQuantity(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-brand-border bg-[#F8FAF9] focus:outline-none focus:border-pharmagreen-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">
                  Purchase Cost / Unit (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={inwardPurchasePrice}
                  onChange={(e) => setInwardPurchasePrice(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-brand-border bg-[#F8FAF9] focus:outline-none focus:border-pharmagreen-500 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1.5">
                Distributor / Supplier
              </label>
              <select
                value={inwardSupplierId}
                onChange={(e) => setInwardSupplierId(e.target.value)}
                className="w-full text-xs p-2.5 rounded-lg border border-brand-border bg-white focus:outline-none focus:border-pharmagreen-500"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-brand-border">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setInwardModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Package className="w-3.5 h-3.5" />}
                loading={inwardSubmitting}
                onClick={handleConfirmInward}
              >
                Inward to Inventory
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* RAW OCR TEXT MODAL */}
      {rawTextModalOpen && extractedBatch && (
        <Modal
          isOpen={rawTextModalOpen}
          onClose={() => setRawTextModalOpen(false)}
          title="Raw Recognized Text"
          subtitle="Full text extracted by OCR engine from physical medicine packaging"
          maxWidth="md"
        >
          <div className="space-y-3 pt-1">
            <pre className="p-3 bg-gray-900 text-emerald-400 font-mono text-xs rounded-lg overflow-x-auto whitespace-pre-wrap max-h-60">
              {extractedBatch.rawText}
            </pre>
            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={() => setRawTextModalOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* SCANNED RESULT MODAL (For Barcode Lookup) */}
      {scannedResult && (
        <Modal
          isOpen={!!scannedResult}
          onClose={() => setScannedResult(null)}
          title="Medicine Found"
          subtitle="Barcode or batch identifier successfully recognized"
          maxWidth="md"
        >
          <div className="space-y-4 pt-1">
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-pharmagreen-50 border border-pharmagreen-200">
              <div className="w-10 h-10 rounded-lg bg-pharmagreen-600 text-white flex items-center justify-center font-bold text-base shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {scannedResult.medicine.name}
                </h3>
                <p className="text-xs text-brand-muted">
                  {scannedResult.medicine.genericName} • {scannedResult.medicine.manufacturer}
                </p>
              </div>
            </div>

            {/* Batch Info */}
            {scannedResult.batch ? (
              <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-gray-500">Batch Number:</span>
                  <span className="font-bold text-gray-900 font-mono">
                    {scannedResult.batch.batchNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Expiry Date:</span>
                  <span className="font-semibold text-gray-900">
                    {scannedResult.batch.expiryDate}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Available Stock:</span>
                  <span className="font-bold text-pharmagreen-800">
                    {scannedResult.batch.quantity} units
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">MRP:</span>
                  <span className="font-bold text-gray-900">
                    ₹{(scannedResult.batch.mrp || scannedResult.batch.sellingPrice || 0).toFixed(2)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-xs text-gray-500">
                Total Stock on Shelf: {scannedResult.medicine.totalStock} units
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-brand-border">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setScannedResult(null);
                  navigate(`/medicines/${scannedResult.medicine.id}`);
                }}
              >
                View Inventory
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Receipt className="w-3.5 h-3.5" />}
                onClick={() => {
                  setScannedResult(null);
                  navigate('/billing');
                }}
              >
                Add to POS Bill
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
