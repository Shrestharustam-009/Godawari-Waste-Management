// ============================================================================
// PAYMENT SERVICE — Financial Collection Engine
// ============================================================================
// This is the SOLE authority for payment processing logic in the system.
// Express controllers call these functions — they never touch Prisma directly
// for financial mutations.
//
// INVARIANTS ENFORCED:
//   1. ALL arithmetic uses Decimal.js — zero native JS operators on money
//   2. ALL mutations run inside prisma.$transaction — full ACID rollback
//   3. Idempotency keys are checked BEFORE any mutation begins
//   4. 13% VAT is auto-split on every collection (Nepal tax law)
//   5. Smart Wallet: overpayments route to advanceBalance automatically
//
// VAT FORMULA (Nepal 13%):
//   grossAmount  = amount received from customer (VAT-inclusive)
//   baseRevenue  = grossAmount / 1.13   (revenue excluding VAT)
//   vatAmount    = grossAmount - baseRevenue  (VAT component)
//
// IMPORTANT: The `amount` field in IncomeLedger stores the GROSS (VAT-inclusive)
// amount. The `baseAmount` and `vatAmount` fields store the split components.
// This ensures:  amount === baseAmount + vatAmount  (always, to the paisa)
// ============================================================================

const { Decimal } = require('decimal.js');
const prisma = require('../lib/prisma');
const NepaliDate = require('nepali-date-converter').default;

function getMonthStartOffsetDate(dateInput, offsetMonths = 0, calendarType = 'BS') {
  if (!dateInput) return null;
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return null;

  const nepalStr = d.toLocaleString('en-US', { timeZone: 'Asia/Kathmandu' });
  const wall = new Date(nepalStr);

  if (calendarType === 'BS') {
    const bs = new NepaliDate(wall).getBS();
    const totalMonths = bs.year * 12 + bs.month + offsetMonths;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = ((totalMonths % 12) + 12) % 12;
    const targetAd = new NepaliDate(targetYear, targetMonth, 1).getAD();
    return new Date(Date.UTC(targetAd.year, targetAd.month, targetAd.date));
  }

  const totalMonths = wall.getFullYear() * 12 + wall.getMonth() + offsetMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  return new Date(Date.UTC(targetYear, targetMonth, 1));
}

function getNextMonthStartDate(dateInput, calendarType = 'BS') {
  return getMonthStartOffsetDate(dateInput, 1, calendarType);
}

// ── Configure Decimal.js for financial precision ──
// Use ROUND_HALF_UP (banker's rounding) to match standard accounting behavior
Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

// ── Nepal VAT rate: 13% ──
const VAT_RATE = new Decimal('1.13');
const VAT_MULTIPLIER = new Decimal('0.13');

// ============================================================================
// 1. PROCESS FIELD PAYMENT — The core collection function
// ============================================================================
/**
 * Processes a payment collected in the field (or via customer portal).
 *
 * This function implements the complete financial collection pipeline:
 *   1. Idempotency check (prevents double-charging)
 *   2. 13% VAT split (base revenue + VAT component)
 *   3. Smart Wallet routing (normal deduction vs. advance credit)
 *   4. ACID transaction (all-or-nothing: ledger + balance update)
 *   5. Audit-ready response with full financial breakdown
 *
 * @param {Object} params
 * @param {string}  params.customerId       — Manual string PK (e.g., "GDW-0001")
 * @param {string}  params.amountReceived   — Gross amount as STRING (e.g., "500.00")
 * @param {boolean} params.isAdvancePayment — If true, overpayment goes to Smart Wallet
 * @param {number}  params.staffId          — User ID of the collecting staff member
 * @param {string}  params.idempotencyKey   — Unique key to prevent duplicate submissions
 * @param {string}  params.paymentMethod    — 'CASH' or 'DIGITAL_GATEWAY'
 * @param {number}  params.incomeCategoryId — FK to IncomeCategory
 * @param {string|null} params.referenceId  — External payment gateway transaction ID
 * @param {string|null} params.note         — Optional descriptive note
 *
 * @returns {Promise<Object>} Result object with shape:
 *   {
 *     isIdempotent: boolean,        — true if this was a duplicate submission
 *     income: IncomeLedger,         — The created (or existing) ledger record
 *     vatBreakdown: { gross, base, vat },
 *     balanceSnapshot: { previousOutstanding, newOutstanding, previousAdvance, newAdvance },
 *     route: 'NORMAL' | 'ADVANCE',
 *   }
 *
 * @throws {Error} 'CUSTOMER_NOT_FOUND' — No customer with this ID
 * @throws {Error} 'CUSTOMER_INACTIVE'  — Customer account is deactivated
 * @throws {Error} 'OVERPAYMENT_NOT_ALLOWED' — Overpayment without isAdvancePayment flag
 * @throws {Error} 'CATEGORY_NOT_FOUND' — Invalid incomeCategoryId
 */
async function processFieldPayment({
  customerId,
  amountReceived,
  isAdvancePayment = false,
  staffId,
  idempotencyKey,
  paymentMethod = 'CASH',
  incomeCategoryId,
  referenceId = null,
  note = null,
  paymentForStartDate = null,
  paymentForEndDate = null,
  discountAmount = null,
  bonusFee = null,
  bonusRemark = null,
}) {
  // ──────────────────────────────────────────────────────────────────────
  // STEP 1: Parse and validate the gross amount using Decimal.js
  // ──────────────────────────────────────────────────────────────────────
  // The amount arrives as a STRING (enforced by Zod validator).
  // We convert to Decimal.js immediately — no native JS float ever touches it.

  const grossAmount = new Decimal(amountReceived || '0.00');
  const discount = discountAmount ? new Decimal(discountAmount) : new Decimal('0.00');
  const bonusAmount = bonusFee ? new Decimal(bonusFee) : new Decimal('0.00');

  if (discount.lt(0)) {
    throw Object.assign(
      new Error('Discount amount cannot be negative.'),
      { code: 'INVALID_DISCOUNT' }
    );
  }

  // GUARD: Reject negative amounts or when both main payment and bonus are zero
  if (grossAmount.lt(0) || bonusAmount.lt(0) || (grossAmount.eq(0) && bonusAmount.eq(0))) {
    throw Object.assign(
      new Error('Payment amount or festival bonus fee must be greater than zero.'),
      { code: 'INVALID_AMOUNT' }
    );
  }

  // ──────────────────────────────────────────────────────────────────────
  // STEP 2: IDEMPOTENCY CHECK — Return existing record if duplicate
  // ──────────────────────────────────────────────────────────────────────
  // This MUST happen OUTSIDE the transaction to avoid unnecessary locks.
  // If the key exists, we return the original result with a 200 OK flag.

  if (idempotencyKey) {
    const existingEntry = await prisma.incomeLedger.findUnique({
      where: { idempotencyKey },
      include: {
        customer: {
          select: {
            customerId: true,
            name: true,
            outstandingPayment: true,
            advanceBalance: true,
          },
        },
      },
    });

    if (existingEntry) {
      // Return the existing record — the client should treat this as success
      return {
        isIdempotent: true,
        income: existingEntry,
        vatBreakdown: {
          gross: existingEntry.amount.toString(),
          base: existingEntry.baseAmount.toString(),
          vat: existingEntry.vatAmount.toString(),
        },
        balanceSnapshot: {
          currentOutstanding: existingEntry.customer.outstandingPayment.toString(),
          currentAdvance: existingEntry.customer.advanceBalance.toString(),
        },
        route: 'EXISTING_IDEMPOTENT',
      };
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // STEP 3: VAT SPLIT — Calculate base revenue and VAT on combined (Fee + Bonus)
  // ──────────────────────────────────────────────────────────────────────
  // Nepal VAT: 13% inclusive on (grossAmount + bonusAmount)
  //   baseRevenue = totalReceiptAmount / 1.13
  //   vatAmount   = totalReceiptAmount - baseRevenue
  //
  // We use Decimal.js division with ROUND_HALF_UP, then derive VAT as
  // the remainder to guarantee:  total === base + vat  (no rounding leak)

  const totalReceiptAmount = grossAmount.plus(bonusAmount);
  const baseRevenue = totalReceiptAmount.dividedBy(VAT_RATE).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const vatAmount = totalReceiptAmount.minus(baseRevenue);

  // ASSERTION: The identity must hold — if it doesn't, Decimal.js has a bug
  // (This should never fire, but we check for audit defensibility)
  const reconstructed = baseRevenue.plus(vatAmount);
  if (!reconstructed.eq(totalReceiptAmount)) {
    throw Object.assign(
      new Error(`VAT split integrity failure: ${baseRevenue} + ${vatAmount} ≠ ${totalReceiptAmount}`),
      { code: 'VAT_INTEGRITY_ERROR' }
    );
  }

  // ──────────────────────────────────────────────────────────────────────
  // STEP 4: Validate the income category exists
  // ──────────────────────────────────────────────────────────────────────

  const category = await prisma.incomeCategory.findUnique({
    where: { id: incomeCategoryId },
    select: { id: true, isActive: true },
  });

  if (!category || !category.isActive) {
    throw Object.assign(
      new Error('Income category not found or inactive.'),
      { code: 'CATEGORY_NOT_FOUND' }
    );
  }

  // ──────────────────────────────────────────────────────────────────────
  // STEP 5: ACID TRANSACTION — All-or-nothing financial mutation
  // ──────────────────────────────────────────────────────────────────────
  // Everything inside this block either FULLY COMMITS or FULLY ROLLS BACK.
  // If the IncomeLedger insert succeeds but the Customer balance update
  // fails, the ledger entry is also rolled back — zero partial state.

  const result = await prisma.$transaction(async (tx) => {
    // ── 5a. Fetch the customer with row-level lock (FOR UPDATE) ──
    const lockedRows = await tx.$queryRaw`
      SELECT "customerId", "name", "outstandingPayment"::text, "advanceBalance"::text, "isActive",
             "dueStartDate", "dueEndDate", "advanceStartDate", "advanceEndDate",
             "monthlyFee"::text, "increasedFee"::text
      FROM "customers"
      WHERE "customerId" = ${customerId}
      FOR UPDATE
    `;
    const customer = lockedRows[0];

    if (!customer) {
      throw Object.assign(
        new Error(`Customer '${customerId}' not found.`),
        { code: 'CUSTOMER_NOT_FOUND' }
      );
    }

    if (!customer.isActive) {
      throw Object.assign(
        new Error(`Customer '${customerId}' account is deactivated.`),
        { code: 'CUSTOMER_INACTIVE' }
      );
    }

    // ── 5b. Read current balances as Decimal.js (NEVER as native JS float) ──
    const previousOutstanding = new Decimal(customer.outstandingPayment.toString());
    const previousAdvance = new Decimal(customer.advanceBalance.toString());

    // ── 5c. SMART WALLET & DISCOUNT ROUTING LOGIC ──
    if (!isAdvancePayment && discount.gt(previousOutstanding)) {
      throw Object.assign(
        new Error(`Discount of रु ${discount.toFixed(2)} cannot exceed customer outstanding debt of रु ${previousOutstanding.toFixed(2)} unless Advance Payment is enabled.`),
        { code: 'INVALID_DISCOUNT' }
      );
    }

    let newOutstanding;
    let newAdvance;
    let route;
    let clearedDebtAmount = new Decimal(0);
    let addedToAdvanceAmount = new Decimal(0);
    const totalCredit = grossAmount.plus(discount);

    if (totalCredit.lte(previousOutstanding)) {
      newOutstanding = previousOutstanding.minus(totalCredit);
      newAdvance = previousAdvance;
      clearedDebtAmount = totalCredit;
      addedToAdvanceAmount = new Decimal(0);
      route = 'NORMAL';

    } else if (isAdvancePayment) {
      const remainingDebtAfterDiscount = previousOutstanding.minus(discount);
      const excess = grossAmount.minus(remainingDebtAfterDiscount);
      newOutstanding = new Decimal('0.00');
      newAdvance = previousAdvance.plus(excess);
      clearedDebtAmount = previousOutstanding;
      addedToAdvanceAmount = excess;
      route = 'ADVANCE';

    } else {
      throw Object.assign(
        new Error(
          `Total payment + discount (रु ${totalCredit.toFixed(2)}) exceeds outstanding balance of ` +
          `रु ${previousOutstanding.toFixed(2)}. Enable Advance Payment to credit the excess to Smart Wallet.`
        ),
        {
          code: 'OVERPAYMENT_NOT_ALLOWED',
          details: {
            amountReceived: grossAmount.toFixed(2),
            discountAmount: discount.toFixed(2),
            outstandingPayment: previousOutstanding.toFixed(2),
            excess: totalCredit.minus(previousOutstanding).toFixed(2),
          },
        }
      );
    }

    // ── 5d. UPDATE customer balances (Decimal → string → Prisma Decimal) ──
    const updateData = {
      outstandingPayment: newOutstanding.toFixed(2),
      advanceBalance: newAdvance.toFixed(2),
    };

    // Clear debtStartDate when debt is fully paid off, OR advance dueStartDate on partial debt payment
    if (newOutstanding.eq(0) && previousOutstanding.gt(0)) {
      updateData.debtStartDate = null;
      updateData.dueStartDate = null;
      updateData.dueEndDate = null;
    } else if (newOutstanding.gt(0)) {
      const sysSettings = await tx.globalSettings.findFirst({ select: { calendarType: true } });
      const calType = sysSettings?.calendarType || 'BS';
      const activeFee = customer.increasedFee && new Decimal(customer.increasedFee).gt(0)
        ? new Decimal(customer.increasedFee)
        : new Decimal(customer.monthlyFee || 0);
      const curDueStart = customer.dueStartDate ? new Date(customer.dueStartDate) : null;
      const curDueEnd = customer.dueEndDate ? new Date(customer.dueEndDate) : null;

      if (curDueEnd && activeFee.gt(0)) {
        const remainingMonths = Math.max(1, Math.ceil(newOutstanding.dividedBy(activeFee).toNumber()));
        const calculatedDueStart = getMonthStartOffsetDate(curDueEnd, -(remainingMonths - 1), calType);
        if (calculatedDueStart) {
          const notEarlierThanStart = !curDueStart || calculatedDueStart >= curDueStart;
          const withinEnd = calculatedDueStart <= curDueEnd;
          if (notEarlierThanStart && withinEnd) {
            updateData.dueStartDate = calculatedDueStart;
          }
        }
      } else if (paymentForEndDate && !isNaN(new Date(paymentForEndDate).getTime())) {
        const nextDueStart = getNextMonthStartDate(paymentForEndDate, calType);
        if (nextDueStart) {
          const shouldAdvance = !curDueStart || nextDueStart > curDueStart;
          const withinEnd = !curDueEnd || nextDueStart <= curDueEnd;
          if (shouldAdvance && withinEnd) {
            updateData.dueStartDate = nextDueStart;
          }
        }
      }
    }

    // If this payment adds/keeps money in the Smart Wallet, update advance period dates safely
    if (newAdvance.gt(0)) {
      const sysSettingsForAdv = await tx.globalSettings.findFirst({ select: { calendarType: true } });
      const calTypeAdv = sysSettingsForAdv?.calendarType || 'BS';
      let effectiveAdvStart = (paymentForStartDate && !isNaN(new Date(paymentForStartDate).getTime()))
        ? new Date(paymentForStartDate)
        : null;
      if (previousOutstanding.gt(0) && customer.dueEndDate && addedToAdvanceAmount.gt(0)) {
        const afterDebtStart = getNextMonthStartDate(customer.dueEndDate, calTypeAdv);
        if (afterDebtStart && (!effectiveAdvStart || effectiveAdvStart <= new Date(customer.dueEndDate))) {
          effectiveAdvStart = afterDebtStart;
        }
      }
      if (effectiveAdvStart) {
        const curAdvStart = customer.advanceStartDate ? new Date(customer.advanceStartDate) : null;
        if (previousAdvance.lte(0) || !curAdvStart || effectiveAdvStart < curAdvStart) {
          updateData.advanceStartDate = effectiveAdvStart;
        }
      }
      if (paymentForEndDate && !isNaN(new Date(paymentForEndDate).getTime())) {
        const nextAdvEnd = new Date(paymentForEndDate);
        const curAdvEnd = customer.advanceEndDate ? new Date(customer.advanceEndDate) : null;
        if (previousAdvance.lte(0) || !curAdvEnd || nextAdvEnd > curAdvEnd) {
          updateData.advanceEndDate = nextAdvEnd;
        }
      }
    } else {
      // Advance balance is zero — clear stale dates from profile
      updateData.advanceStartDate = null;
      updateData.advanceEndDate = null;
    }

    await tx.customer.update({
      where: { customerId },
      data: updateData,
    });

    // ── 5e. CREATE single combined Income Ledger entry (Fee + optional Bonus) ──
    let income = null;
    if (grossAmount.gt(0)) {
      income = await tx.incomeLedger.create({
        data: {
          date: new Date(),
          amount: totalReceiptAmount.toFixed(2),  // Combined Gross (Fee + Bonus, VAT-inclusive)
          baseAmount: baseRevenue.toFixed(2),      // Combined Revenue excl. VAT
          vatAmount: vatAmount.toFixed(2),          // Combined 13% VAT component
          paymentMethod,
          source: 'FIELD_APP',
          idempotencyKey: idempotencyKey || null,
          referenceId: referenceId || null,
          customerId,
          collectedById: staffId,
          incomeCategoryId,
          note: discount.gt(0)
            ? `${note || 'Field Collection'} | Discount: रु ${discount.toFixed(2)}`
            : (note || null),
          paymentForStartDate: paymentForStartDate || null,
          paymentForEndDate: paymentForEndDate || null,
          clearedDebtAmount: clearedDebtAmount.toFixed(2),
          addedToAdvanceAmount: addedToAdvanceAmount.toFixed(2),
          bonusAmount: bonusAmount.toFixed(2),
          bonusRemark: bonusAmount.gt(0) ? (bonusRemark || 'Festival Bonus') : null,
        },
      });
    }

    // ── 5f. Record Festival Bonus metadata (and create bonus-only receipt if grossAmount == 0) ──
    let bonusIncome = null;
    if (bonusAmount.gt(0)) {
      if (!income) {
        // Bonus-only collection (no monthly fee paid)
        let bonusCategory = await tx.incomeCategory.findUnique({
          where: { name: 'Festival Bonus Fee' }
        });
        if (!bonusCategory) {
          bonusCategory = await tx.incomeCategory.create({
            data: {
              name: 'Festival Bonus Fee',
              description: 'Bonus fee collected from customer during festival season',
            }
          });
        }

        bonusIncome = await tx.incomeLedger.create({
          data: {
            date: new Date(),
            amount: totalReceiptAmount.toFixed(2),
            baseAmount: baseRevenue.toFixed(2),
            vatAmount: vatAmount.toFixed(2),
            paymentMethod,
            source: 'FIELD_APP',
            idempotencyKey: idempotencyKey || null,
            referenceId: referenceId || null,
            customerId,
            collectedById: staffId,
            incomeCategoryId: bonusCategory.id,
            note: bonusRemark || 'Festival Bonus',
            clearedDebtAmount: '0.00',
            addedToAdvanceAmount: '0.00',
            bonusAmount: bonusAmount.toFixed(2),
            bonusRemark: bonusRemark || 'Festival Bonus',
          }
        });
        income = bonusIncome;
      }

      // Record timestamp of Festival Bonus payment on the customer row
      await tx.$executeRaw`
        UPDATE "customers"
        SET "festivalBonusPaidAt" = NOW()
        WHERE "customerId" = ${customerId}
      `.catch(() => {});
    }

    return {
      income,
      bonusIncome,
      previousOutstanding,
      newOutstanding,
      previousAdvance,
      newAdvance,
      route,
    };
  }, { isolationLevel: 'Serializable' });

  // ──────────────────────────────────────────────────────────────────────
  // STEP 6: Return the complete financial breakdown
  // ──────────────────────────────────────────────────────────────────────

  return {
    isIdempotent: false,
    income: result.income,
    vatBreakdown: {
      gross: totalReceiptAmount.toFixed(2),
      base: baseRevenue.toFixed(2),
      vat: vatAmount.toFixed(2),
    },
    balanceSnapshot: {
      previousOutstanding: result.previousOutstanding.toFixed(2),
      newOutstanding: result.newOutstanding.toFixed(2),
      previousAdvance: result.previousAdvance.toFixed(2),
      newAdvance: result.newAdvance.toFixed(2),
      discountAmount: discount.toFixed(2),
    },
    route: result.route,
  };
}

// ============================================================================
// 2. PROCESS MANUAL INCOME ENTRY — Back-office data entry
// ============================================================================
/**
 * Records a manually entered income transaction (entered by admin/staff in
 * the back-office, not collected in the field).
 *
 * Uses the same VAT split and ACID guarantees as field payments, but:
 *   - Source is set to 'MANUAL_ENTRY' instead of 'FIELD_APP'
 *   - Date is specified by the operator (can be backdated)
 *   - No idempotency key (manual entries are reviewed by humans)
 *
 * @param {Object} params — Same shape as processFieldPayment, plus `date`
 * @returns {Promise<Object>} Same result shape as processFieldPayment
 */
async function processManualIncome({
  customerId,
  date,
  amountReceived,
  isAdvancePayment = false,
  staffId,
  paymentMethod = 'CASH',
  incomeCategoryId,
  referenceId = null,
  note = null,
}) {
  const grossAmount = new Decimal(amountReceived);

  // GUARD: Reject zero or negative amounts
  if (grossAmount.lte(0)) {
    throw Object.assign(
      new Error('Payment amount must be greater than zero.'),
      { code: 'INVALID_AMOUNT' }
    );
  }

  // ── VAT split ──
  const baseRevenue = grossAmount.dividedBy(VAT_RATE).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const vatAmount = grossAmount.minus(baseRevenue);

  // ── Validate category ──
  const category = await prisma.incomeCategory.findUnique({
    where: { id: incomeCategoryId },
    select: { id: true, isActive: true },
  });

  if (!category || !category.isActive) {
    throw Object.assign(
      new Error('Income category not found or inactive.'),
      { code: 'CATEGORY_NOT_FOUND' }
    );
  }

  // ── ACID transaction ──
  const result = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT "customerId", "outstandingPayment"::text, "advanceBalance"::text, "isActive"
      FROM "customers"
      WHERE "customerId" = ${customerId}
      FOR UPDATE
    `;
    const customer = lockedRows[0];

    if (!customer) {
      throw Object.assign(
        new Error(`Customer '${customerId}' not found.`),
        { code: 'CUSTOMER_NOT_FOUND' }
      );
    }

    if (!customer.isActive) {
      throw Object.assign(
        new Error(`Customer '${customerId}' account is deactivated.`),
        { code: 'CUSTOMER_INACTIVE' }
      );
    }

    const previousOutstanding = new Decimal(customer.outstandingPayment.toString());
    const previousAdvance = new Decimal(customer.advanceBalance.toString());

    let newOutstanding;
    let newAdvance;
    let route;
    let clearedDebtAmount = new Decimal(0);
    let addedToAdvanceAmount = new Decimal(0);

    if (grossAmount.lte(previousOutstanding)) {
      newOutstanding = previousOutstanding.minus(grossAmount);
      newAdvance = previousAdvance;
      clearedDebtAmount = grossAmount;
      addedToAdvanceAmount = new Decimal(0);
      route = 'NORMAL';
    } else if (isAdvancePayment) {
      const excess = grossAmount.minus(previousOutstanding);
      newOutstanding = new Decimal('0.00');
      newAdvance = previousAdvance.plus(excess);
      clearedDebtAmount = previousOutstanding;
      addedToAdvanceAmount = excess;
      route = 'ADVANCE';
    } else {
      throw Object.assign(
        new Error(
          `Payment of रु ${grossAmount.toFixed(2)} exceeds outstanding रु ${previousOutstanding.toFixed(2)}. ` +
          `Set isAdvancePayment=true to credit excess to Smart Wallet.`
        ),
        { code: 'OVERPAYMENT_NOT_ALLOWED' }
      );
    }

    const updateData = {
      outstandingPayment: newOutstanding.toFixed(2),
      advanceBalance: newAdvance.toFixed(2),
    };

    // Clear debt tracking dates when debt is fully paid off
    if (newOutstanding.eq(0) && previousOutstanding.gt(0)) {
      updateData.debtStartDate = null;
      updateData.dueStartDate = null;
      updateData.dueEndDate = null;
    }

    // Clear advance tracking dates if advance hits 0
    if (newAdvance.eq(0) && previousAdvance.gt(0)) {
      updateData.advanceStartDate = null;
      updateData.advanceEndDate = null;
    }

    await tx.customer.update({
      where: { customerId },
      data: updateData,
    });

    const income = await tx.incomeLedger.create({
      data: {
        date: new Date(date),
        amount: grossAmount.toFixed(2),
        baseAmount: baseRevenue.toFixed(2),
        vatAmount: vatAmount.toFixed(2),
        paymentMethod,
        source: 'MANUAL_ENTRY',
        referenceId: referenceId || null,
        customerId,
        collectedById: staffId,
        incomeCategoryId,
        note: note || null,
        clearedDebtAmount: clearedDebtAmount.toFixed(2),
        addedToAdvanceAmount: addedToAdvanceAmount.toFixed(2),
      },
    });

    return { income, previousOutstanding, newOutstanding, previousAdvance, newAdvance, route };
  }, { isolationLevel: 'Serializable' });

  return {
    isIdempotent: false,
    income: result.income,
    vatBreakdown: {
      gross: grossAmount.toFixed(2),
      base: baseRevenue.toFixed(2),
      vat: vatAmount.toFixed(2),
    },
    balanceSnapshot: {
      previousOutstanding: result.previousOutstanding.toFixed(2),
      newOutstanding: result.newOutstanding.toFixed(2),
      previousAdvance: result.previousAdvance.toFixed(2),
      newAdvance: result.newAdvance.toFixed(2),
    },
    route: result.route,
  };
}

// ============================================================================
// 3. GET CUSTOMER BALANCE — Read-only financial snapshot
// ============================================================================
/**
 * Returns the current financial state of a customer.
 * All values are returned as strings (Decimal-safe for frontend display).
 *
 * @param {string} customerId
 * @returns {Promise<Object>} Balance snapshot
 */
async function getCustomerBalance(customerId) {
  const customer = await prisma.customer.findUnique({
    where: { customerId },
    select: {
      customerId: true,
      name: true,
      outstandingPayment: true,
      advanceBalance: true,
      isActive: true,
    },
  });

  if (!customer) {
    throw Object.assign(
      new Error(`Customer '${customerId}' not found.`),
      { code: 'CUSTOMER_NOT_FOUND' }
    );
  }

  return {
    customerId: customer.customerId,
    name: customer.name,
    outstandingPayment: customer.outstandingPayment.toString(),
    advanceBalance: customer.advanceBalance.toString(),
    isActive: customer.isActive,
  };
}

// ============================================================================
// 4. PROCESS SALES RETURN (CANCEL INVOICE - IRD COMPLIANCE)
// ============================================================================
/**
 * Issues a Sales Return (Credit Note) for a previously issued invoice.
 * This effectively voids the original invoice without deleting it from DB,
 * maintaining IRD compliance.
 * It reverses the financial impact (restores debt / removes advance).
 */
async function processSalesReturn({
  originalIncomeId,
  reason,
  staffId
}) {
  return await prisma.$transaction(async (tx) => {
    // SET AUDIT LOG USER CONTEXT
    await tx.$executeRawUnsafe(`SET LOCAL app.current_user_id = '${String(staffId)}'`);

    // 1. Fetch original ledger record
    const originalLedger = await tx.incomeLedger.findUnique({
      where: { id: Number(originalIncomeId) },
      include: { customer: true, incomeCategory: true }
    });

    if (!originalLedger) {
      throw Object.assign(new Error('Original invoice not found.'), { code: 'INVOICE_NOT_FOUND' });
    }

    if (originalLedger.isSalesReturn) {
      throw Object.assign(new Error('Cannot return a return invoice.'), { code: 'INVALID_RETURN' });
    }

    if (originalLedger.isDeleted) {
      throw Object.assign(new Error('Invoice is already deleted.'), { code: 'INVALID_RETURN' });
    }

    // Check if already returned
    const existingReturn = await tx.incomeLedger.findFirst({
      where: { returnRefId: originalLedger.id, isSalesReturn: true }
    });

    if (existingReturn) {
      throw Object.assign(new Error('This invoice has already been returned.'), { code: 'ALREADY_RETURNED' });
    }

    const { customer } = originalLedger;

    // 2. Reverse customer balances
    // Find out how much was cleared vs added to advance in original transaction
    const clearedDebtAmount = new Decimal(originalLedger.clearedDebtAmount || 0);
    const addedToAdvanceAmount = new Decimal(originalLedger.addedToAdvanceAmount || 0);

    const currentOutstanding = new Decimal(customer.outstandingPayment);
    const currentAdvance = new Decimal(customer.advanceBalance);

    // If it was added to advance, remove it from advance. 
    // If current advance is not enough, the rest becomes debt.
    let newAdvance = currentAdvance.minus(addedToAdvanceAmount);
    let extraDebtFromAdvance = new Decimal(0);
    
    if (newAdvance.lt(0)) {
      extraDebtFromAdvance = newAdvance.abs();
      newAdvance = new Decimal(0);
    }

    // The new debt is the current debt + what was cleared previously + any shortfall from advance
    const newOutstanding = currentOutstanding.plus(clearedDebtAmount).plus(extraDebtFromAdvance);

    // Ensure due dates and advance dates are restored if they were cleared
    // For simplicity, we just set the dates to today if they are missing and there's a balance.
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const updateData = {
      outstandingPayment: newOutstanding.toFixed(2),
      advanceBalance: newAdvance.toFixed(2)
    };

    if (newOutstanding.gt(0) && currentOutstanding.eq(0)) {
      updateData.debtStartDate = today;
      updateData.dueStartDate = originalLedger.paymentForStartDate || today;
      updateData.dueEndDate = originalLedger.paymentForEndDate || today;
    } else if (
      newOutstanding.gt(0) &&
      originalLedger.paymentForStartDate &&
      (!customer.dueStartDate || new Date(originalLedger.paymentForStartDate) < new Date(customer.dueStartDate))
    ) {
      updateData.dueStartDate = originalLedger.paymentForStartDate;
    }
    
    if (newAdvance.eq(0) && currentAdvance.gt(0)) {
      updateData.advanceStartDate = null;
      updateData.advanceEndDate = null;
    }

    await tx.customer.update({
      where: { customerId: customer.customerId },
      data: updateData
    });

    // 3. Create negative ledger entry (Sales Return)
    const returnLedger = await tx.incomeLedger.create({
      data: {
        customerId: customer.customerId,
        // Reverse amounts
        amount: new Decimal(originalLedger.amount).negated().toFixed(2),
        baseAmount: new Decimal(originalLedger.baseAmount).negated().toFixed(2),
        vatAmount: new Decimal(originalLedger.vatAmount).negated().toFixed(2),
        vatRate: originalLedger.vatRate,
        paymentMethod: originalLedger.paymentMethod,
        source: originalLedger.source,
        date: new Date(),
        idempotencyKey: `RETURN_${originalLedger.id}_${Date.now()}`,
        collectedById: Number(staffId),
        incomeCategoryId: originalLedger.incomeCategoryId,
        note: `Sales Return for Receipt: REC-${originalLedger.id}`,
        clearedDebtAmount: clearedDebtAmount.negated().toFixed(2),
        addedToAdvanceAmount: addedToAdvanceAmount.negated().toFixed(2),
        bonusAmount: new Decimal(originalLedger.bonusAmount || 0).negated().toFixed(2),
        bonusRemark: originalLedger.bonusRemark || null,
        
        // IRD Fields
        isSalesReturn: true,
        returnRefId: originalLedger.id,
        returnReason: reason || 'Customer requested cancellation'
      }
    });

    // 4. If the returned invoice included a Festival Bonus Fee, recalculate customer's festivalBonusPaidAt
    if (originalLedger.incomeCategory?.name === 'Festival Bonus Fee' || Number(originalLedger.bonusAmount || 0) > 0) {
      const allBonusEntries = await tx.incomeLedger.findMany({
        where: {
          customerId: customer.customerId,
          isDeleted: false,
          OR: [
            { incomeCategory: { name: 'Festival Bonus Fee' } },
            { bonusAmount: { gt: 0 } },
          ],
        },
        orderBy: { date: 'desc' },
      });
      const returnedSet = new Set(
        allBonusEntries.filter(e => e.isSalesReturn && e.returnRefId).map(e => e.returnRefId)
      );
      const latestValidBonus = allBonusEntries.find(
        e => !e.isSalesReturn && !returnedSet.has(e.id) && (Number(e.amount) > 0 || Number(e.bonusAmount || 0) > 0)
      );
      const nextPaidAt = latestValidBonus ? latestValidBonus.date : null;
      await tx.$executeRaw`
        UPDATE "customers"
        SET "festivalBonusPaidAt" = ${nextPaidAt}
        WHERE "customerId" = ${customer.customerId}
      `.catch(() => {});
    }

    return {
      success: true,
      returnLedger,
      previousOutstanding: currentOutstanding.toFixed(2),
      newOutstanding: newOutstanding.toFixed(2),
      previousAdvance: currentAdvance.toFixed(2),
      newAdvance: newAdvance.toFixed(2)
    };
  }, { isolationLevel: 'Serializable' });
}

module.exports = {
  processFieldPayment,
  processManualIncome,
  getCustomerBalance,
  processSalesReturn,
};

