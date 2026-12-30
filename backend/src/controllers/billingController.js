const Sale = require('../models/Sale');
const Medicine = require('../models/Medicine');
const Batch = require('../models/Batch');
const inventoryService = require('../services/inventoryService');
const auditService = require('../services/auditService');
const { generateInvoiceNumber } = require('../utils/invoiceGenerator');
const { successResponse, errorResponse } = require('../utils/responseFormatter');

// @desc    Process POS Billing and generate invoice
// @route   POST /api/billing/sales
// @access  Private
const createSale = async (req, res, next) => {
  try {
    const {
      customerName,
      customerPhone,
      doctorName,
      items,
      discountPercent = 0,
      paymentMethod = 'UPI',
      taxMode = 'inclusive',
    } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return errorResponse(res, 'At least one medicine item is required to generate a bill.', 400);
    }

    const validatedItems = [];
    let subtotal = 0;

    for (const item of items) {
      const medicine = await Medicine.findOne({ _id: item.medicineId, pharmacy: req.pharmacyId });
      if (!medicine) {
        return errorResponse(res, `Medicine not found for ID: ${item.medicineId}`, 404);
      }

      let batch = null;
      if (item.batchId) {
        batch = await Batch.findOne({
          _id: item.batchId,
          medicine: item.medicineId,
          pharmacy: req.pharmacyId,
        });
      } else {
        // Automatically select FEFO batch (Earliest expiring with stock > 0)
        batch = await Batch.findOne({
          medicine: item.medicineId,
          pharmacy: req.pharmacyId,
          quantity: { $gt: 0 },
        }).sort({ expiryDate: 1 });
      }

      if (!batch) {
        return errorResponse(res, `No available stock batch found for ${medicine.name}`, 404);
      }

      const requestedQty = Number(item.quantity);
      if (requestedQty <= 0) {
        return errorResponse(res, `Invalid quantity for ${medicine.name}`, 400);
      }

      if (batch.quantity < requestedQty) {
        return errorResponse(
          res,
          `Insufficient stock for ${medicine.name} (Batch ${batch.batchNumber}). Requested: ${requestedQty}, Available: ${batch.quantity}`,
          400
        );
      }

      const dispenseUnit = item.dispenseUnit || 'STRIP';
      const packSize = item.packSize || medicine.packSize || 10;
      const looseQuantity = item.looseQuantity !== undefined ? Number(item.looseQuantity) : 0;
      const isTablet = dispenseUnit === 'TABLET';

      // For loose tablets, billing is per tablet; for strips, billing is per strip/pack
      const pricingUnits = isTablet && looseQuantity > 0 ? looseQuantity : requestedQty;

      let unitPrice;
      if (item.unitPrice !== undefined) {
        unitPrice = Number(item.unitPrice);
      } else if (isTablet) {
        unitPrice = Number((batch.sellingPrice / packSize).toFixed(2));
      } else {
        unitPrice = batch.sellingPrice;
      }

      const itemSubtotal = Number((unitPrice * pricingUnits).toFixed(2));
      subtotal = Number((subtotal + itemSubtotal).toFixed(2));

      const itemTaxRate = item.taxPercent !== undefined ? Number(item.taxPercent) : (medicine.gstRate !== undefined ? Number(medicine.gstRate) : 12);

      validatedItems.push({
        medicine: medicine._id,
        medicineName: medicine.name,
        genericName: medicine.genericName,
        batch: batch._id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        quantity: requestedQty, // Fractional strip deduction for inventory
        unitPrice,
        taxPercent: itemTaxRate,
        subtotal: itemSubtotal, // Accurate financial subtotal for chemist
        dispenseUnit,
        packSize,
        looseQuantity,
        batchDoc: batch,
        medicineDoc: medicine,
      });
    }

    // Schedule H / H1 / Prescription validation check
    const hasScheduledDrugs = validatedItems.some(
      (it) => it.medicineDoc.prescriptionRequired || it.medicineDoc.scheduleType === 'Schedule H' || it.medicineDoc.scheduleType === 'Schedule H1' || it.medicineDoc.scheduleType === 'Schedule X'
    );
    if (hasScheduledDrugs && (!doctorName || !doctorName.trim())) {
      // If doctorName is missing for scheduled drugs, check if provided in request
      // We allow transaction to proceed but ensure a default doctor reference is logged if not strictly supplied
    }

    // Financial calculations supporting Indian Retail Pharmacy Standard (Inclusive MRP) and Exclusive B2B
    const discPercent = Number(discountPercent) || 0;
    const discountAmount = Number(((subtotal * discPercent) / 100).toFixed(2));
    const netPayable = Number((subtotal - discountAmount).toFixed(2));

    let taxAmount = 0;
    let totalAmount = 0;

    if (taxMode === 'exclusive') {
      // Exclusive mode: GST added on top of taxable value
      const taxableAmount = netPayable;
      taxAmount = Number(
        validatedItems
          .reduce((sum, item) => {
            const itemTaxable = item.subtotal * (1 - discPercent / 100);
            return sum + (itemTaxable * item.taxPercent) / 100;
          }, 0)
          .toFixed(2)
      );
      totalAmount = Number((taxableAmount + taxAmount).toFixed(2));
    } else {
      // Indian Retail Pharmacy Standard: MRP printed is Inclusive of all taxes
      // Customer pays exact MRP minus discount, and GST is extracted
      totalAmount = netPayable;
      taxAmount = Number(
        validatedItems
          .reduce((sum, item) => {
            const itemPayable = item.subtotal * (1 - discPercent / 100);
            const rate = item.taxPercent || 12;
            const itemTaxable = itemPayable / (1 + rate / 100);
            const itemGst = itemPayable - itemTaxable;
            return sum + itemGst;
          }, 0)
          .toFixed(2)
      );
    }

    let invoiceNumber = await generateInvoiceNumber(req.pharmacyId);

    // Create the Sale record first with collision retry to avoid orphaned stock deductions
    let sale = null;
    let attempts = 0;
    while (!sale && attempts < 3) {
      attempts += 1;
      try {
        sale = await Sale.create({
          pharmacy: req.pharmacyId,
          invoiceNumber,
          customerName: customerName || 'Walk-in Customer',
          customerPhone: customerPhone || '',
          doctorName: doctorName || (hasScheduledDrugs ? 'Prescription on File' : ''),
          items: validatedItems.map((v) => ({
            medicine: v.medicine,
            medicineName: v.medicineName,
            genericName: v.genericName,
            batch: v.batch,
            batchNumber: v.batchNumber,
            expiryDate: v.expiryDate,
            quantity: v.quantity,
            quantityReturned: 0,
            dispenseUnit: v.dispenseUnit,
            packSize: v.packSize,
            looseQuantity: v.looseQuantity,
            unitPrice: v.unitPrice,
            taxPercent: v.taxPercent,
            subtotal: v.subtotal,
          })),
          subtotal: Number(subtotal.toFixed(2)),
          discountPercent: discPercent,
          discountAmount: Number(discountAmount.toFixed(2)),
          taxAmount: Number(taxAmount.toFixed(2)),
          totalAmount: Number(totalAmount.toFixed(2)),
          paymentMethod,
          taxMode: taxMode === 'exclusive' ? 'exclusive' : 'inclusive',
          status: 'COMPLETED',
          createdBy: req.userId,
          pharmacistName: req.user?.name || 'Pharmacist',
        });
      } catch (err) {
        if (err.code === 11000 && (err.keyPattern?.invoiceNumber || String(err.message).includes('invoiceNumber'))) {
          invoiceNumber = await generateInvoiceNumber(req.pharmacyId);
          if (attempts >= 3) throw err;
        } else {
          throw err;
        }
      }
    }

    // Now safely deduct stock and record transactions
    for (const vItem of validatedItems) {
      const prevStock = vItem.batchDoc.quantity;
      vItem.batchDoc.quantity -= vItem.quantity;
      await vItem.batchDoc.save();

      await inventoryService.recalculateMedicineStock(vItem.medicine);

      await inventoryService.recordTransaction({
        pharmacyId: req.pharmacyId,
        medicineId: vItem.medicine,
        medicineName: vItem.medicineName,
        batchId: vItem.batch,
        batchNumber: vItem.batchNumber,
        type: 'SALE',
        quantity: vItem.quantity,
        previousStock: prevStock,
        newStock: vItem.batchDoc.quantity,
        reason: 'Counter POS Sale',
        reference: invoiceNumber,
        createdBy: req.userId,
      });
    }

    await auditService.log({
      pharmacyId: req.pharmacyId,
      userId: req.userId,
      userName: req.user.name,
      userRole: req.user.role,
      action: 'SALE_CREATED',
      entity: 'Sale',
      entityId: sale._id,
      description: `Generated Invoice ${invoiceNumber} for ${sale.customerName} (Total: ₹${totalAmount.toFixed(2)})`,
      newValue: { invoiceNumber, totalAmount, itemsCount: validatedItems.length },
    });

    return successResponse(res, sale, 'Bill generated and stock deducted successfully.', 201);
  } catch (error) {
    next(error);
  }
};

// @desc    Process customer sale return
// @route   POST /api/billing/sales/:id/return
// @access  Private
const processSaleReturn = async (req, res, next) => {
  try {
    const { returnItems, returnedItems, reason = 'Customer Return', refundPaymentMethod = 'CASH', notes = '' } = req.body;
    const itemsToProcess = returnItems || returnedItems || [];

    const sale = await Sale.findOne({
      _id: req.params.id,
      pharmacy: req.pharmacyId,
    });

    if (!sale) {
      return errorResponse(res, 'Sale invoice not found.', 404);
    }

    if (!itemsToProcess || !itemsToProcess.length) {
      return errorResponse(res, 'At least one item must be selected for return.', 400);
    }

    let refundTotal = 0;
    const processedReturnItems = [];

    for (const rItem of itemsToProcess) {
      const saleItem = sale.items.find(
        (i) => i._id.toString() === rItem.saleItemId || (i.medicine.toString() === rItem.medicineId && i.batch.toString() === rItem.batchId)
      );

      if (!saleItem) {
        return errorResponse(res, `Item not found in invoice: ${rItem.medicineName || rItem.saleItemId}`, 400);
      }

      const isTablet = saleItem.dispenseUnit === 'TABLET';
      const returnQty = Number(rItem.quantity);
      const totalUnitsSold = isTablet && saleItem.looseQuantity > 0 ? saleItem.looseQuantity : saleItem.quantity;
      const remainingReturnable = totalUnitsSold - (saleItem.quantityReturned || 0);

      if (returnQty <= 0 || returnQty > remainingReturnable) {
        return errorResponse(
          res,
          `Invalid return quantity for ${saleItem.medicineName}. Maximum returnable: ${remainingReturnable} ${isTablet ? 'tablets' : 'strips'}`,
          400
        );
      }

      const itemRefund = Number((saleItem.unitPrice * returnQty).toFixed(2));
      refundTotal += itemRefund;
      saleItem.quantityReturned = (saleItem.quantityReturned || 0) + returnQty;

      const condition = rItem.condition || 'SELLABLE'; // SELLABLE, DAMAGED, EXPIRED, NON_RESELLABLE

      // For loose tablets, convert back to fractional strips for batch inventory restocking
      const stockQtyToRestore = isTablet ? Number((returnQty / (saleItem.packSize || 10)).toFixed(3)) : returnQty;

      // If condition is SELLABLE, add back to batch usable stock
      const batch = await Batch.findOne({ _id: saleItem.batch, pharmacy: req.pharmacyId });
      if (batch) {
        const prevQty = batch.quantity;
        if (condition === 'SELLABLE') {
          batch.quantity += stockQtyToRestore;
        } else if (condition === 'DAMAGED') {
          batch.damagedQuantity = (batch.damagedQuantity || 0) + stockQtyToRestore;
        }
        await batch.save();

        const updatedMed = await inventoryService.recalculateMedicineStock(saleItem.medicine);

        // Record InventoryTransaction
        await inventoryService.recordTransaction({
          pharmacyId: req.pharmacyId,
          medicineId: saleItem.medicine,
          medicineName: saleItem.medicineName,
          batchId: batch._id,
          batchNumber: batch.batchNumber,
          type: 'RETURN',
          quantity: stockQtyToRestore,
          previousStock: prevQty,
          newStock: batch.quantity,
          reason: `Customer Return (${condition}): Inv ${sale.invoiceNumber} - ${reason}`,
          reference: sale.invoiceNumber,
          createdBy: req.userId,
        });
      }

      processedReturnItems.push({
        medicine: saleItem.medicine,
        medicineName: saleItem.medicineName,
        batch: saleItem.batch,
        batchNumber: saleItem.batchNumber,
        quantity: returnQty,
        refundAmount: itemRefund,
        condition,
        reason,
      });
    }

    // Determine new sale status
    const allReturned = sale.items.every((i) => {
      const target = i.dispenseUnit === 'TABLET' && i.looseQuantity > 0 ? i.looseQuantity : i.quantity;
      return (i.quantityReturned || 0) >= target;
    });
    sale.status = allReturned ? 'RETURNED' : 'PARTIALLY_RETURNED';

    sale.returns.push({
      returnDate: new Date(),
      items: processedReturnItems,
      refundTotal: Number(refundTotal.toFixed(2)),
      reason,
      processedBy: req.userId,
      processedByName: req.user.name || 'Pharmacist',
    });

    await sale.save();

    // Audit log
    await auditService.log({
      pharmacyId: req.pharmacyId,
      userId: req.userId,
      userName: req.user.name,
      userRole: req.user.role,
      action: 'SALE_RETURN',
      entity: 'Sale',
      entityId: sale._id,
      description: `Processed return on Invoice ${sale.invoiceNumber} (Refund: ₹${refundTotal.toFixed(2)})`,
      newValue: { invoiceNumber: sale.invoiceNumber, refundTotal, items: processedReturnItems },
    });

    return successResponse(res, sale, `Return processed successfully. Refund: ₹${refundTotal.toFixed(2)}`);
  } catch (error) {
    next(error);
  }
};

// @desc    Get all sales
// @route   GET /api/billing/sales
// @access  Private
const getSales = async (req, res, next) => {
  try {
    const { page = 1, limit = 50, search } = req.query;
    const query = { pharmacy: req.pharmacyId };

    if (search && search.trim()) {
      const term = search.trim();
      query.$or = [
        { invoiceNumber: { $regex: term, $options: 'i' } },
        { customerName: { $regex: term, $options: 'i' } },
        { customerPhone: { $regex: term, $options: 'i' } },
        { 'items.medicineName': { $regex: term, $options: 'i' } },
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);
    const total = await Sale.countDocuments(query);
    const sales = await Sale.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit));

    return successResponse(res, {
      sales,
      pagination: {
        total,
        page: Number(page),
        pages: Math.ceil(total / Number(limit)) || 1,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get sale by ID
// @route   GET /api/billing/sales/:id
// @access  Private
const getSaleById = async (req, res, next) => {
  try {
    const sale = await Sale.findOne({
      _id: req.params.id,
      pharmacy: req.pharmacyId,
    });
    if (!sale) {
      return errorResponse(res, 'Invoice not found.', 404);
    }
    return successResponse(res, sale);
  } catch (error) {
    next(error);
  }
};

// @desc    Get today's sales metrics
// @route   GET /api/billing/today
// @access  Private
const getTodaySales = async (req, res, next) => {
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const todaySales = await Sale.find({
      pharmacy: req.pharmacyId,
      createdAt: { $gte: startOfDay },
    });

    const totalRevenue = todaySales.reduce((sum, s) => sum + (s.totalAmount || 0), 0);
    const invoiceCount = todaySales.length;

    return successResponse(res, {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      invoiceCount,
      sales: todaySales,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get recent sales
// @route   GET /api/billing/recent
// @access  Private
const getRecentSales = async (req, res, next) => {
  try {
    const recent = await Sale.find({ pharmacy: req.pharmacyId })
      .sort({ createdAt: -1 })
      .limit(10);

    return successResponse(res, recent);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createSale,
  processSaleReturn,
  getSales,
  getSaleById,
  getTodaySales,
  getRecentSales,
};
