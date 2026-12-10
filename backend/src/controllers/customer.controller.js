// ============================================================================
// CUSTOMER CONTROLLER — Data Layer for the Customer Management Hub
// ============================================================================
// Handles CRUD operations for the 4,500+ customer roster.
// All monetary values are cast through Decimal.js.
// Soft-deleted records (isActive: false) are excluded from all queries.
// ============================================================================

const { Decimal } = require('decimal.js');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { createCustomerSchema } = require('../validators/customer.validator');
const { runBillingCycle } = require('../workers/billing.worker');
const { addToBlacklist, removeFromBlacklist } = require('../utils/blacklist');
const { matchesBilingualQuery } = require('../utils/nepaliSearch');

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

function extractFestivalBonusStatus(incomeEntries = []) {
  const returnedIds = new Set(
    incomeEntries
      .filter((tx) => tx.isSalesReturn && tx.returnRefId)
      .map((tx) => tx.returnRefId)
  );
  const validBonusTx = incomeEntries.find(
    (tx) =>
      !tx.isSalesReturn &&
      !returnedIds.has(tx.id) &&
      (
        (tx.incomeCategory?.name === 'Festival Bonus Fee' && Number(tx.amount) > 0) ||
        Number(tx.bonusAmount || 0) > 0
      )
  );
  if (!validBonusTx) {
    return {
      festivalBonusPaidAt: null,
      festivalBonusPaidAmount: null,
      festivalBonusReceiptId: null,
    };
  }
  const paidBonusAmt = Number(validBonusTx.bonusAmount || 0) > 0
    ? validBonusTx.bonusAmount.toString()
    : validBonusTx.amount.toString();
  return {
    festivalBonusPaidAt: validBonusTx.date,
    festivalBonusPaidAmount: paidBonusAmt,
    festivalBonusReceiptId: validBonusTx.id,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 1. GET ALL CUSTOMERS (Paginated + Area Filter)
// ────────────────────────────────────────────────────────────────────────────
async function getAllCustomers(req, res) {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const skip = (page - 1) * limit;
    const searchQuery = req.query.search?.trim();
    const statusFilter = (req.query.status || 'active').toString().toLowerCase();
    const isAdmin = req.user && req.user.role === 'ADMIN';

    const where = {
      customerId: { not: 'MANUAL_ENTRY' }
    };

    if (isAdmin && statusFilter === 'inactive') {
      where.isActive = false;
    } else if ((isAdmin && statusFilter === 'all') || (searchQuery && req.user?.role === 'STAFF')) {
      // Include both active and inactive customers for Admin 'All' or Staff search (so staff see leaving reason)
    } else {
      where.isActive = true;
    }

    const customerSelect = {
      customerId: true,
      name: true,
      phone: true,
      assignedArea: true,
      vatNumber: true,
      billingCycleDay: true,
      monthlyFee: true,
      increasedFee: true,
      festivalBonus: true,
      outstandingPayment: true,
      advanceBalance: true,
      isActive: true,
      deactivationReason: true,
      createdAt: true,
      debtStartDate: true,
      dueStartDate: true,
      dueEndDate: true,
      advanceStartDate: true,
      advanceEndDate: true,
      incomeEntries: {
        where: {
          isDeleted: false,
          OR: [
            { incomeCategory: { name: 'Festival Bonus Fee' } },
            { bonusAmount: { gt: 0 } },
            { bonusAmount: { lt: 0 } },
          ],
        },
        orderBy: { date: 'desc' },
        select: {
          id: true,
          date: true,
          amount: true,
          bonusAmount: true,
          isSalesReturn: true,
          returnRefId: true,
          incomeCategory: { select: { name: true } },
        },
      },
    };

    let customers;
    let totalCount;

    if (searchQuery) {
      const candidates = await prisma.customer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        select: {
          customerId: true,
          name: true,
          phone: true,
          assignedArea: true,
        },
      });

      const qLower = searchQuery.toLowerCase();
      const matchedIds = candidates
        .filter((c) => matchesBilingualQuery([c.customerId, c.name, c.phone, c.assignedArea], searchQuery))
        .map((c, idx) => {
          const idLower = String(c.customerId || '').toLowerCase();
          const nameLower = String(c.name || '').toLowerCase();
          const phoneLower = String(c.phone || '').toLowerCase();
          let score = 10;
          if (idLower === qLower) score = 100;
          else if (idLower.startsWith(qLower)) score = 80;
          else if (idLower.includes(qLower)) score = 60;
          else if (nameLower.startsWith(qLower) || phoneLower.startsWith(qLower)) score = 50;
          else if (nameLower.includes(qLower) || phoneLower.includes(qLower)) score = 30;
          return { customerId: c.customerId, score, idx };
        })
        .sort((a, b) => (b.score - a.score) || (a.idx - b.idx))
        .map((c) => c.customerId);

      totalCount = matchedIds.length;
      const pageIds = matchedIds.slice(skip, skip + limit);

      if (pageIds.length > 0) {
        const fetched = await prisma.customer.findMany({
          where: { customerId: { in: pageIds } },
          select: customerSelect,
        });
        const orderMap = new Map(pageIds.map((id, idx) => [id, idx]));
        customers = fetched.sort((a, b) => (orderMap.get(a.customerId) ?? 0) - (orderMap.get(b.customerId) ?? 0));
      } else {
        customers = [];
      }
    } else {
      [customers, totalCount] = await Promise.all([
        prisma.customer.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          select: customerSelect,
        }),
        prisma.customer.count({ where }),
      ]);
    }

    const formatted = customers.map((c) => {
      const { incomeEntries, ...rest } = c;
      const bonusStatus = extractFestivalBonusStatus(incomeEntries);
      return {
        ...rest,
        monthlyFee: c.monthlyFee.toString(),
        increasedFee: c.increasedFee ? c.increasedFee.toString() : null,
        festivalBonus: c.festivalBonus ? c.festivalBonus.toString() : '0.00',
        ...bonusStatus,
        outstandingPayment: c.outstandingPayment.toString(),
        advanceBalance: c.advanceBalance.toString(),
      };
    });

    return res.status(200).json({
      success: true,
      data: formatted,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    });
  } catch (error) {
    console.error('[CUSTOMER CTRL] getAllCustomers error:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve customer roster.',
    });
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 2. CREATE CUSTOMER
// ────────────────────────────────────────────────────────────────────────────
async function createCustomer(req, res) {
  try {
    // 1. Validate input via Zod
    const parseResult = createCustomerSchema.safeParse(req.body);
    if (!parseResult.success) {
      const errors = parseResult.error.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      return res.status(400).json({ success: false, errors });
    }

    const { customerId, name, phone, password, assignedArea, vatNumber, billingCycleDay, monthlyFee, increasedFee, festivalBonus, outstandingPayment, advanceBalance, dueStartDate, dueEndDate, advanceStartDate, advanceEndDate } = parseResult.data;

    // 2. Check for duplicate customerId
    const existing = await prisma.customer.findUnique({
      where: { customerId },
    });

    if (existing) {
      if (!existing.isActive) {
        return res.status(409).json({
          success: false,
          error: `Customer with ID '${customerId}' already exists as a DEACTIVATED account (${existing.name}). Switch to the 'Inactive' or 'All' filter in Customer Management to view or reactivate it.`,
        });
      }
      return res.status(409).json({
        success: false,
        error: `Customer with ID '${customerId}' already exists.`,
      });
    }

    // 3. Hash the password (stored in pinHash column for backwards compatibility)
    const pinHash = await bcrypt.hash(password, 12);

    // 4. Cast starting debt to Decimal for safe storage
    const startingDebt = new Decimal(outstandingPayment);

    // 5. Determine if customer starts in debt
    const debtStartDate = startingDebt.gt(0) ? new Date() : null;

    // 6. Insert
    let customer = await prisma.customer.create({
      data: {
        customerId,
        name,
        phone: phone || null,
        pinHash,
        assignedArea,
        vatNumber: vatNumber || null,
        billingCycleDay: billingCycleDay || null,
        monthlyFee: new Decimal(monthlyFee).toFixed(2),
        increasedFee: increasedFee ? new Decimal(increasedFee).toFixed(2) : null,
        festivalBonus: new Decimal(festivalBonus || '0.00').toFixed(2),
        outstandingPayment: startingDebt.toFixed(2),
        advanceBalance: new Decimal(advanceBalance).toFixed(2),
        debtStartDate,
        dueStartDate,
        dueEndDate,
        advanceStartDate,
        advanceEndDate,
      },
    });

    // Check if this customer is eligible for immediate billing today (e.g. custom/global billing day is today)
    try {
      const billRes = await runBillingCycle({ customerId: customer.customerId });
      if (billRes.totalBilled > 0) {
        customer = await prisma.customer.findUnique({ where: { customerId: customer.customerId } });
      }
    } catch (billErr) {
      console.warn('[CUSTOMER CTRL] Immediate billing check after create warning:', billErr.message);
    }

    return res.status(201).json({
      success: true,
      data: {
        customerId: customer.customerId,
        name: customer.name,
        phone: customer.phone,
        assignedArea: customer.assignedArea,
        vatNumber: customer.vatNumber,
        billingCycleDay: customer.billingCycleDay,
        monthlyFee: customer.monthlyFee.toString(),
        increasedFee: customer.increasedFee ? customer.increasedFee.toString() : null,
        festivalBonus: customer.festivalBonus ? customer.festivalBonus.toString() : '0.00',
        outstandingPayment: customer.outstandingPayment.toString(),
        advanceBalance: customer.advanceBalance.toString(),
        createdAt: customer.createdAt,
        debtStartDate: customer.debtStartDate,
        dueStartDate: customer.dueStartDate,
        dueEndDate: customer.dueEndDate,
        advanceStartDate: customer.advanceStartDate,
        advanceEndDate: customer.advanceEndDate,
      },
    });
  } catch (error) {
    console.error('[CUSTOMER CTRL] createCustomer error:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to create customer record.',
    });
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 3. GET CUSTOMER PROFILE (with Transaction History)
// ────────────────────────────────────────────────────────────────────────────
async function getCustomerProfile(req, res) {
  try {
    const { customerId } = req.params;

    if (!customerId || !/^[A-Za-z0-9-]+$/.test(customerId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid customer ID format.',
      });
    }

    // RBAC: If a customer is making the request, they can only view their own profile
    if (req.user && req.user.role === 'CUSTOMER' && req.user.id !== customerId) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You can only view your own profile.',
      });
    }

    const customer = await prisma.customer.findUnique({
      where: { customerId },
      include: {
        incomeEntries: {
          where: { isDeleted: false },
          orderBy: { date: 'desc' },
          select: {
            id: true,
            date: true,
            amount: true,
            baseAmount: true,
            vatAmount: true,
            paymentMethod: true,
            source: true,
            status: true,
            note: true,
            paymentForStartDate: true,
            paymentForEndDate: true,
            printCount: true,
            clearedDebtAmount: true,
            addedToAdvanceAmount: true,
            bonusAmount: true,
            bonusRemark: true,
            isSalesReturn: true,
            returnRefId: true,
            createdAt: true,
            collectedBy: {
              select: {
                name: true,
              },
            },
            incomeCategory: {
              select: {
                name: true,
              },
            },
          },
        },
        billingEntries: {
          orderBy: { date: 'desc' },
          select: {
            id: true,
            date: true,
            amount: true,
            description: true,
            createdAt: true,
          }
        }
      },
    });

    if (!customer || (!customer.isActive && req.user?.role !== 'ADMIN' && req.user?.role !== 'STAFF')) {
      return res.status(404).json({
        success: false,
        error: `Customer '${customerId}' not found or has been deactivated.`,
      });
    }

    const bonusStatus = extractFestivalBonusStatus(customer.incomeEntries);

    // Cast all Decimal fields to strings
    const formatted = {
      customerId: customer.customerId,
      name: customer.name,
      isActive: customer.isActive,
      deactivationReason: customer.deactivationReason || null,
      phone: customer.phone,
      assignedArea: customer.assignedArea,
      vatNumber: customer.vatNumber,
      billingCycleDay: customer.billingCycleDay,
      monthlyFee: customer.monthlyFee.toString(),
      increasedFee: customer.increasedFee ? customer.increasedFee.toString() : null,
      festivalBonus: customer.festivalBonus ? customer.festivalBonus.toString() : '0.00',
      ...bonusStatus,
      outstandingPayment: customer.outstandingPayment.toString(),
      advanceBalance: customer.advanceBalance.toString(),
      debtStartDate: customer.debtStartDate,
      dueStartDate: customer.dueStartDate,
      dueEndDate: customer.dueEndDate,
      advanceStartDate: customer.advanceStartDate,
      advanceEndDate: customer.advanceEndDate,
      lastBilledDate: customer.lastBilledDate,
      createdAt: customer.createdAt,
      transactions: [
        ...customer.incomeEntries.map((tx) => ({
          type: 'PAYMENT',
          id: tx.id,
          date: tx.date,
          amount: tx.amount.toString(),
          baseAmount: tx.baseAmount.toString(),
          vatAmount: tx.vatAmount.toString(),
          paymentMethod: tx.paymentMethod,
          source: tx.source,
          status: tx.status,
          note: tx.note,
          paymentForStartDate: tx.paymentForStartDate,
          paymentForEndDate: tx.paymentForEndDate,
          printCount: tx.printCount || 0,
          categoryName: tx.incomeCategory?.name || null,
          isSalesReturn: tx.isSalesReturn || false,
          returnRefId: tx.returnRefId || null,
          clearedDebtAmount: tx.clearedDebtAmount?.toString() || '0.00',
          addedToAdvanceAmount: tx.addedToAdvanceAmount?.toString() || '0.00',
          bonusAmount: tx.bonusAmount?.toString() || '0.00',
          bonusRemark: tx.bonusRemark || null,
          collectedBy: tx.collectedBy?.name || 'System / Admin',
          createdAt: tx.createdAt,
        })),
        ...customer.billingEntries.map((tx) => ({
          type: 'CHARGE',
          id: tx.id,
          date: tx.date,
          amount: tx.amount.toString(),
          description: tx.description,
          createdAt: tx.createdAt,
        }))
      ].sort((a, b) => new Date(b.date) - new Date(a.date)),
    };

    return res.status(200).json({
      success: true,
      data: formatted,
    });
  } catch (error) {
    console.error('[CUSTOMER CTRL] getCustomerProfile error:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve customer profile.',
    });
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 4. RESET PASSWORD (Sudo-Protected)
// ────────────────────────────────────────────────────────────────────────────
async function resetCustomerPassword(req, res) {
  try {
    const { customerId } = req.params;
    const { sudoPassword } = req.body;

    if (!sudoPassword) {
      return res.status(400).json({ success: false, error: 'Admin sudo password is required.' });
    }

    const adminUser = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!adminUser || adminUser.role !== 'ADMIN') {
      return res.status(403).json({ success: false, error: 'Forbidden. Admin access required.' });
    }

    const isSudoValid = await bcrypt.compare(sudoPassword, adminUser.passwordHash);
    if (!isSudoValid) {
      return res.status(401).json({ success: false, error: 'Invalid admin password.' });
    }

    // Generate strict 8-character alphanumeric password
    const newPassword = crypto.randomBytes(4).toString('hex');
    const pinHash = await bcrypt.hash(newPassword, 12);

    await prisma.customer.update({
      where: { customerId },
      data: { pinHash },
    });

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully.',
      data: { newPassword },
    });
  } catch (error) {
    console.error('[CUSTOMER CTRL] resetCustomerPassword error:', error);
    return res.status(500).json({ success: false, error: 'Failed to reset password.' });
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 5. UPDATE CUSTOMER
// ────────────────────────────────────────────────────────────────────────────
async function updateCustomer(req, res) {
  try {
    const { customerId } = req.params;
    
    // RBAC: Only ADMIN can update customer details
    const adminUser = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!adminUser || adminUser.role !== 'ADMIN') {
      return res.status(403).json({ success: false, error: 'Forbidden. Admin access required to update customer details.' });
    }

    const parseResult = require('../validators/customer.validator').updateCustomerSchema.safeParse(req.body);
    if (!parseResult.success) {
      const errors = parseResult.error.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      return res.status(400).json({ success: false, errors });
    }

    const { name, phone, assignedArea, vatNumber, monthlyFee, increasedFee, festivalBonus, billingCycleDay, outstandingPayment, advanceBalance, dueStartDate, dueEndDate, advanceStartDate, advanceEndDate, isActive, deactivationReason, sudoPassword, newCustomerId } = parseResult.data;

    // Verify sudo password
    const isPasswordValid = await bcrypt.compare(sudoPassword, adminUser.passwordHash);
    if (!isPasswordValid) {
      return res.status(403).json({ success: false, error: 'Invalid admin password.' });
    }

    const updateData = {};
    if (name) updateData.name = name;
    if (phone !== undefined) updateData.phone = phone || null;
    if (assignedArea) updateData.assignedArea = assignedArea;
    if (vatNumber !== undefined) updateData.vatNumber = vatNumber || null;
    if (monthlyFee) updateData.monthlyFee = new Decimal(monthlyFee).toFixed(2);
    if (increasedFee !== undefined) updateData.increasedFee = increasedFee ? new Decimal(increasedFee).toFixed(2) : null;
    if (festivalBonus !== undefined) updateData.festivalBonus = festivalBonus ? new Decimal(festivalBonus).toFixed(2) : '0.00';
    if (outstandingPayment !== undefined) updateData.outstandingPayment = new Decimal(outstandingPayment).toFixed(2);
    if (advanceBalance !== undefined) updateData.advanceBalance = new Decimal(advanceBalance).toFixed(2);
    if (dueStartDate !== undefined) updateData.dueStartDate = dueStartDate;
    if (dueEndDate !== undefined) updateData.dueEndDate = dueEndDate;
    if (advanceStartDate !== undefined) updateData.advanceStartDate = advanceStartDate;
    if (advanceEndDate !== undefined) updateData.advanceEndDate = advanceEndDate;
    if (billingCycleDay !== undefined) updateData.billingCycleDay = billingCycleDay;
    if (isActive !== undefined) {
      updateData.isActive = isActive;
      if (isActive === true) {
        updateData.deactivationReason = null;
      }
    }
    if (deactivationReason !== undefined && isActive !== true) {
      updateData.deactivationReason = deactivationReason || null;
    }
    
    if (newCustomerId && newCustomerId !== customerId) {
      const existing = await prisma.customer.findUnique({ where: { customerId: newCustomerId } });
      if (existing) {
        return res.status(400).json({ success: false, error: 'Customer ID already exists.' });
      }
      updateData.customerId = newCustomerId;
    }

    let updatedCustomer = await prisma.customer.update({
      where: { customerId },
      data: updateData,
    });

    if (isActive === false) {
      addToBlacklist('customer', updatedCustomer.customerId);
    } else if (isActive === true) {
      removeFromBlacklist('customer', updatedCustomer.customerId);
    }

    // Check if this customer is eligible for immediate billing today (e.g. advance payment + billingCycleDay is today)
    try {
      const billRes = await runBillingCycle({ customerId: updatedCustomer.customerId });
      if (billRes.totalBilled > 0) {
        updatedCustomer = await prisma.customer.findUnique({ where: { customerId: updatedCustomer.customerId } });
      }
    } catch (billErr) {
      console.warn('[CUSTOMER CTRL] Immediate billing check after update warning:', billErr.message);
    }

    return res.status(200).json({
      success: true,
      message: 'Customer updated successfully.',
      data: {
        customerId: updatedCustomer.customerId,
        name: updatedCustomer.name,
        phone: updatedCustomer.phone,
        assignedArea: updatedCustomer.assignedArea,
        vatNumber: updatedCustomer.vatNumber,
        billingCycleDay: updatedCustomer.billingCycleDay,
        monthlyFee: updatedCustomer.monthlyFee.toString(),
        increasedFee: updatedCustomer.increasedFee ? updatedCustomer.increasedFee.toString() : null,
        festivalBonus: updatedCustomer.festivalBonus ? updatedCustomer.festivalBonus.toString() : '0.00',
        outstandingPayment: updatedCustomer.outstandingPayment.toString(),
        advanceBalance: updatedCustomer.advanceBalance.toString(),
        isActive: updatedCustomer.isActive,
        deactivationReason: updatedCustomer.deactivationReason || null,
        debtStartDate: updatedCustomer.debtStartDate,
        dueStartDate: updatedCustomer.dueStartDate,
        dueEndDate: updatedCustomer.dueEndDate,
        advanceStartDate: updatedCustomer.advanceStartDate,
        advanceEndDate: updatedCustomer.advanceEndDate,
      },
    });
  } catch (error) {
    console.error('[CUSTOMER CTRL] updateCustomer error:', error);
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, error: 'Customer not found.' });
    }
    return res.status(500).json({ success: false, error: 'Failed to update customer.' });
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 6. GET LATEST DRIVER LOCATIONS (For Customer Map)
// ────────────────────────────────────────────────────────────────────────────
async function getLatestDriverLocations(req, res) {
  try {
    // 1. Fetch latest driver locations
    const locations = await prisma.latestDriverLocation.findMany();

    // 2. Fetch corresponding vehicle details and assigned users
    const validVehicleIds = locations
      .map(loc => parseInt(loc.vehicleId, 10))
      .filter(id => !isNaN(id));

    const vehicles = await prisma.vehicle.findMany({
      where: { id: { in: validVehicleIds } },
      select: {
        id: true,
        registrationNumber: true,
        type: true,
        assignedUsers: {
          select: { name: true, phone: true, role: true }
        }
      }
    });

    // 3. Map the data together
    const driverData = locations.map(loc => {
      const vehicle = vehicles.find(v => String(v.id) === String(loc.vehicleId));
      // Find the currently assigned driver from the vehicle's assignedUsers relation
      const assignedDriver = vehicle?.assignedUsers?.find(u => u.role === 'DRIVER');
      
      const driverName = assignedDriver ? assignedDriver.name : 'Unknown Driver';
      const driverPhone = assignedDriver?.phone || null;
      const plateNumber = vehicle?.registrationNumber || 'Unknown';
      const vehicleType = vehicle?.type || 'Vehicle';
      
      return {
        vehicleId: loc.vehicleId,
        lat: loc.lat,
        lng: loc.lng,
        timestamp: loc.updatedAt,
        plateNumber,
        driverName,
        driverPhone,
        vehicleType
      };
    });

    res.json({ success: true, drivers: driverData });
  } catch (err) {
    console.error('[API ERROR] Failed to fetch latest driver locations for customer map:', err);
    res.status(500).json({ success: false, message: 'Server error loading vehicle locations.' });
  }
}

module.exports = {
  getAllCustomers,
  createCustomer,
  getCustomerProfile,
  resetCustomerPassword,
  updateCustomer,
  getLatestDriverLocations
};
