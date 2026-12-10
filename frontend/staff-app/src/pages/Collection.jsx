import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Loader2, Printer, Calendar, Receipt, Lock, Pencil } from 'lucide-react';
import Swal from 'sweetalert2';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import Invoice from '../components/Invoice';
import DatePicker from '../components/DatePicker';
import { toBS, toAD } from '@zener/nepali-datepicker-react';
import { useSettings } from '../context/SettingsContext';
import { unlockAudio, playPrintSuccessSound, playPrintErrorSound } from '../utils/sound';

function toNepalYMD(dateInput) {
  if (!dateInput) return '';
  const str = String(dateInput).trim();
  if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z)?$/.test(str)) {
    return str.slice(0, 10);
  }
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return str.slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(d);
}

function addMonthsYM(year, month0, offset) {
  const total = year * 12 + month0 + offset;
  return {
    year: Math.floor(total / 12),
    month: ((total % 12) + 12) % 12,
  };
}

function getYMDParts(adStr, isBS = true) {
  const ymd = toNepalYMD(adStr || new Date());
  if (!ymd) return null;
  if (isBS) {
    try {
      const bs = toBS(ymd);
      if (bs) return { year: bs.year, month: bs.month, day: bs.date };
    } catch (e) {}
  }
  const [y, m, d] = ymd.split('-').map(Number);
  return { year: y, month: m - 1, day: d };
}

function getMonthBoundsYMD(year, month0, isBS = true) {
  if (isBS) {
    try {
      const startBs = `${year}-${String(month0 + 1).padStart(2, '0')}-01`;
      const sAd = toAD(startBs);
      const next = addMonthsYM(year, month0, 1);
      const nextBs = `${next.year}-${String(next.month + 1).padStart(2, '0')}-01`;
      const nAd = toAD(nextBs);
      const endUtc = new Date(Date.UTC(nAd.year, nAd.month, nAd.date) - 86400000);
      return {
        startYMD: `${sAd.year}-${String(sAd.month + 1).padStart(2, '0')}-${String(sAd.date).padStart(2, '0')}`,
        endYMD: endUtc.toISOString().slice(0, 10),
      };
    } catch (e) {}
  }
  const sUtc = new Date(Date.UTC(year, month0, 1));
  const eUtc = new Date(Date.UTC(year, month0 + 1, 0));
  return {
    startYMD: sUtc.toISOString().slice(0, 10),
    endYMD: eUtc.toISOString().slice(0, 10),
  };
}

function normalizeDateInputStr(raw) {
  if (!raw) return '';
  const ne = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
  return String(raw)
    .trim()
    .split('')
    .map((ch) => {
      const idx = ne.indexOf(ch);
      if (idx !== -1) return String(idx);
      return ch === '/' ? '-' : ch;
    })
    .join('');
}

function formatAdToPeriodInput(adYmd, isBS = true) {
  if (!adYmd) return '';
  const ymd = toNepalYMD(adYmd);
  if (!isBS) return ymd;
  try {
    const bs = toBS(ymd);
    if (bs) {
      return `${bs.year}-${String(bs.month + 1).padStart(2, '0')}-${String(bs.date).padStart(2, '0')}`;
    }
  } catch (e) {}
  return ymd;
}

function validatePeriodDateInput(rawStr, isBS = true) {
  const normalized = normalizeDateInputStr(rawStr);
  if (!normalized) return { valid: true, adYmd: '' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    return { valid: false, error: 'Use YYYY-MM-DD format (e.g. 2083-08-01).' };
  }
  const [year, month, day] = normalized.split('-').map(Number);
  if (month < 1 || month > 12) {
    return { valid: false, error: 'Invalid month: must be between 01 and 12.' };
  }
  if (isBS) {
    if (year < 2000 || year > 2099) {
      return { valid: false, error: 'Invalid BS year: must be between 2000 and 2099.' };
    }
    try {
      const startBs = `${year}-${String(month).padStart(2, '0')}-01`;
      const sAd = toAD(startBs);
      const next = addMonthsYM(year, month - 1, 1);
      const nextBs = `${next.year}-${String(next.month + 1).padStart(2, '0')}-01`;
      const nAd = toAD(nextBs);
      const daysInMonth = Math.round(
        (Date.UTC(nAd.year, nAd.month, nAd.date) - Date.UTC(sAd.year, sAd.month, sAd.date)) / 86400000
      );
      if (!Number.isFinite(daysInMonth) || daysInMonth < 28 || daysInMonth > 32) {
        return { valid: false, error: 'Invalid BS date.' };
      }
      if (day < 1 || day > daysInMonth) {
        return {
          valid: false,
          error: `Invalid BS date: ${year}-${String(month).padStart(2, '0')} only has ${daysInMonth} days.`,
        };
      }
      const adObj = toAD(normalized);
      const adYmd = `${adObj.year}-${String(adObj.month + 1).padStart(2, '0')}-${String(adObj.date).padStart(2, '0')}`;
      const roundtrip = toBS(adYmd);
      if (
        !roundtrip ||
        roundtrip.year !== year ||
        roundtrip.month !== month - 1 ||
        roundtrip.date !== day
      ) {
        return { valid: false, error: 'Invalid BS calendar date.' };
      }
      return { valid: true, adYmd };
    } catch (e) {
      return { valid: false, error: 'Invalid BS calendar date.' };
    }
  }

  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    isNaN(d.getTime()) ||
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return { valid: false, error: 'Invalid AD calendar date.' };
  }
  return { valid: true, adYmd: normalized };
}

function getAutoStartMonthYM(cust, isBS = true) {
  if (!cust) return getYMDParts(new Date(), isBS);
  const outstanding = Number(cust.outstandingPayment || 0);
  if (outstanding > 0) {
    if (cust.dueStartDate) {
      return getYMDParts(cust.dueStartDate, isBS);
    }
    const activeFee = Number(cust.increasedFee) > 0 ? Number(cust.increasedFee) : Number(cust.monthlyFee || 0);
    const debtMonths = activeFee > 0 ? Math.max(1, Math.ceil(outstanding / activeFee)) : 1;
    const anchorYM = cust.dueEndDate
      ? getYMDParts(cust.dueEndDate, isBS)
      : (cust.lastBilledDate ? getYMDParts(cust.lastBilledDate, isBS) : getYMDParts(new Date(), isBS));
    if (anchorYM) return addMonthsYM(anchorYM.year, anchorYM.month, -(debtMonths - 1));
  }
  if (Number(cust.advanceBalance || 0) > 0 && cust.advanceEndDate) {
    const advEndYM = getYMDParts(cust.advanceEndDate, isBS);
    if (advEndYM) return addMonthsYM(advEndYM.year, advEndYM.month, 1);
  }
  if (cust.lastBilledDate) {
    const billedYM = getYMDParts(cust.lastBilledDate, isBS);
    if (billedYM) return addMonthsYM(billedYM.year, billedYM.month, 1);
  }
  return getYMDParts(new Date(), isBS);
}

function getAutoPeriodRange(cust, monthsCount, isBS = true) {
  const startYM = getAutoStartMonthYM(cust, isBS);
  if (!startYM) return { startYMD: '', endYMD: '' };
  const startBounds = getMonthBoundsYMD(startYM.year, startYM.month, isBS);
  if (!monthsCount || monthsCount < 1) {
    return { startYMD: startBounds.startYMD, endYMD: '' };
  }
  const endYM = addMonthsYM(startYM.year, startYM.month, monthsCount - 1);
  const endBounds = getMonthBoundsYMD(endYM.year, endYM.month, isBS);
  return { startYMD: startBounds.startYMD, endYMD: endBounds.endYMD };
}

function isBonusPaidInCurrentYear(paidAt, isBS = true) {
  if (!paidAt) return false;
  try {
    const paidDate = new Date(paidAt);
    if (isNaN(paidDate.getTime())) return false;
    const now = new Date();
    if (isBS) {
      const paidAdStr = toNepalYMD(paidAt);
      const nowAdStr = toNepalYMD(now);
      const paidBS = toBS(paidAdStr);
      const nowBS = toBS(nowAdStr);
      return Boolean(paidBS && nowBS && paidBS.year === nowBS.year);
    }
    return paidDate.getFullYear() === now.getFullYear();
  } catch (e) {
    return false;
  }
}

export default function Collection() {
  const { customerId } = useParams();
  const navigate = useNavigate();
  
  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState('');
  const [selectedMonths, setSelectedMonths] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [discountAmount, setDiscountAmount] = useState('');
  const [isAdvance, setIsAdvance] = useState(false);
  const [paymentForStartDate, setPaymentForStartDate] = useState('');
  const [paymentForEndDate, setPaymentForEndDate] = useState('');
  const [periodManuallyEdited, setPeriodManuallyEdited] = useState(false);
  const [manualStartInput, setManualStartInput] = useState('');
  const [manualEndInput, setManualEndInput] = useState('');
  const [startDateError, setStartDateError] = useState('');
  const [endDateError, setEndDateError] = useState('');
  const [dateRangeError, setDateRangeError] = useState('');
  const { user } = useAuth();
  const { settings, formatDate } = useSettings();
  
  const [bonusFee, setBonusFee] = useState('');
  const [bonusRemark, setBonusRemark] = useState('');
  
  const [showConfirm, setShowConfirm] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [categoryId, setCategoryId] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [receiptData, setReceiptData] = useState(null);
  const [isPOSPrint, setIsPOSPrint] = useState(false);
  const [completedPrintCount, setCompletedPrintCount] = useState(0);
  const [activePrintCount, setActivePrintCount] = useState(0);
  const [isPrinting, setIsPrinting] = useState(false);
  const isPrintingRef = useRef(false);

  useEffect(() => {
    const fetchCustomerAndCategory = async () => {
      try {
        const custRes = await api.get(`/customers/${customerId}`);
        if (custRes.data?.success) {
          setCustomer(custRes.data.data);
        }

        const catRes = await api.get('/accounting/categories');
        if (catRes.data?.success) {
          const incCats = catRes.data.data.income || [];
          const targetCat = incCats.find(c => c.name === 'Monthly Collection Fee');
          if (targetCat) setCategoryId(targetCat.id);
        }
      } catch (err) {
        setError('Failed to load data.');
      } finally {
        setLoading(false);
      }
    };
    fetchCustomerAndCategory();
  }, [customerId]);

  useEffect(() => {
    if (!customer || periodManuallyEdited) return;
    const isBS = settings?.calendarType !== 'AD';
    const activeFee = Number(customer.increasedFee) > 0 ? Number(customer.increasedFee) : Number(customer.monthlyFee || 0);
    let monthsCount = 0;
    if (!isAdvance && selectedMonths) {
      monthsCount = parseInt(selectedMonths, 10) || 0;
    } else if (isAdvance && activeFee > 0 && Number(amount || 0) > 0) {
      monthsCount = Math.max(1, Math.floor(Number(amount || 0) / activeFee));
    }
    const { startYMD, endYMD } = getAutoPeriodRange(customer, monthsCount, isBS);
    setPaymentForStartDate(startYMD);
    if (monthsCount >= 1) {
      setPaymentForEndDate(endYMD);
    }
  }, [customer, settings?.calendarType]);

  const formatCurrency = (val) => {
    return Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const netFeeAmount = isAdvance
    ? Math.max(0, Number(amount || 0) - Number(discountAmount || 0))
    : Number(amount || 0);

  const handleReviewClick = () => {
    const rawAmt = Number(amount || 0);
    const amt = netFeeAmount;
    const disc = Number(discountAmount || 0);
    const bns = Number(bonusFee || 0);
    if (rawAmt < 0 || disc < 0 || bns < 0) return;
    if (isAdvance && disc > rawAmt) {
      setError(`Discount (रु ${formatCurrency(disc)}) cannot exceed entered amount (रु ${formatCurrency(rawAmt)}).`);
      return;
    }
    if (amt === 0 && bns === 0) {
      setError('Please enter an amount to collect or festival bonus fee.');
      return;
    }

    const totalDebt = Number(customer.outstandingPayment || 0);
    if (!isAdvance && disc > totalDebt) {
      setError(`Discount (रु ${formatCurrency(disc)}) cannot exceed total debt (रु ${formatCurrency(totalDebt)}).`);
      return;
    }

    if (!isAdvance && (amt + disc) > totalDebt) {
      setError("Payment + Discount exceeds total debt. Enable 'Advance Payment' to allow overpayments.");
      return;
    }

    if (periodManuallyEdited) {
      const isBS = settings?.calendarType !== 'AD';
      const startCheck = validatePeriodDateInput(manualStartInput, isBS);
      const endCheck = validatePeriodDateInput(manualEndInput, isBS);
      if (!startCheck.valid) {
        setStartDateError(startCheck.error);
        setError(`From Date error: ${startCheck.error}`);
        return;
      }
      if (!endCheck.valid) {
        setEndDateError(endCheck.error);
        setError(`To Date error: ${endCheck.error}`);
        return;
      }
      if (endCheck.adYmd && !startCheck.adYmd) {
        const msg = 'Please enter From Date before To Date.';
        setStartDateError(msg);
        setError(msg);
        return;
      }
      if (startCheck.adYmd && endCheck.adYmd && endCheck.adYmd < startCheck.adYmd) {
        const msg = 'To Date cannot be earlier than From Date.';
        setDateRangeError(msg);
        setError(msg);
        return;
      }
    }
    
    setError(null);
    setShowConfirm(true);
  };

  const handleProcessPayment = async () => {
    if (!categoryId) {
      setError("System Error: Missing collection category ID.");
      setShowConfirm(false);
      return;
    }

    setProcessing(true);
    setError(null);

    const payload = {
      customerId: customerId,
      amount: netFeeAmount.toFixed(2),
      isAdvancePayment: isAdvance,
      paymentMethod,
      incomeCategoryId: categoryId,
      note: "Field Collection",
      discountAmount: Number(discountAmount || 0) > 0 ? Number(discountAmount).toFixed(2) : undefined,
      paymentForStartDate: paymentForStartDate || undefined,
      paymentForEndDate: paymentForEndDate || undefined,
      bonusFee: bonusFee || undefined,
      bonusRemark: bonusFee ? (bonusRemark || "Festival Bonus") : undefined,
      idempotencyKey: `${Date.now()}-${Math.floor(Math.random() * 1000)}`
    };

    try {
      const res = await api.post('/payments/collect', payload);
      if (res.data?.success) {
        setReceiptData(res.data.data);
        setCompletedPrintCount(0);
        setActivePrintCount(0);
        setSuccess(true);
        setShowConfirm(false);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to process payment');
      setShowConfirm(false);
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return <div className="flex h-screen items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-emerald-600" /></div>;
  }

  if (!customer) {
    return <div className="p-6 text-center text-red-500">Customer not found.</div>;
  }

  const handlePrintReceipt = async (isPOS = false) => {
    if (isPrintingRef.current) return;
    isPrintingRef.current = true;
    setIsPrinting(true);
    unlockAudio();

    let printTrackFailed = false;
    if (receiptData?.incomeId) {
      try {
        const res = await api.post(`/accounting/income/${receiptData.incomeId}/print`);
        if (res.data?.success && typeof res.data.printCount === 'number') {
          const serverCount = Number(res.data.printCount);
          const displayPrintCount = Math.max(0, serverCount - 1);
          setActivePrintCount(displayPrintCount);
          setCompletedPrintCount(serverCount);
        } else {
          const fallbackCopyCount = Math.max(1, completedPrintCount || 1);
          setActivePrintCount(fallbackCopyCount);
          setCompletedPrintCount((prev) => Math.max(prev, fallbackCopyCount));
        }
      } catch (err) {
        console.error('Failed to track print count:', err);
        printTrackFailed = true;
        const fallbackCopyCount = Math.max(1, completedPrintCount || 1);
        setActivePrintCount(fallbackCopyCount);
        setCompletedPrintCount((prev) => Math.max(prev, fallbackCopyCount));
      }
    } else {
      const fallbackCopyCount = completedPrintCount === 0 ? 0 : completedPrintCount;
      setActivePrintCount(fallbackCopyCount);
      setCompletedPrintCount((prev) => prev + 1);
    }

    setIsPOSPrint(isPOS);

    let released = false;
    let safetyTimer = null;

    const releaseLock = () => {
      if (released) return;
      released = true;
      window.removeEventListener('afterprint', onAfterPrint);
      if (safetyTimer) clearTimeout(safetyTimer);
      setTimeout(() => {
        isPrintingRef.current = false;
        setIsPrinting(false);
      }, 1500);
    };

    const onAfterPrint = () => {
      releaseLock();
    };

    window.addEventListener('afterprint', onAfterPrint);

    setTimeout(() => {
      try {
        if (printTrackFailed) {
          playPrintErrorSound();
        } else {
          playPrintSuccessSound();
        }
        window.print();
      } catch (printErr) {
        console.error('Print trigger failed:', printErr);
        playPrintErrorSound();
      } finally {
        safetyTimer = setTimeout(releaseLock, 2500);
      }
    }, 200);
  };

  if (success) {
    return (
      <div className="flex flex-col h-screen bg-slate-50 items-center justify-center p-6 text-center">
        <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mb-6">
          <CheckCircle2 className="w-10 h-10 text-emerald-600" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900 mb-2">Payment Successful!</h2>
        <p className="text-slate-500 mb-8">Collected रु {formatCurrency(netFeeAmount + Number(bonusFee || 0))} from {customer.name}</p>
        
        <div className="w-full flex gap-3 mb-3">
          <button 
            onClick={() => handlePrintReceipt(true)}
            disabled={isPrinting}
            className="flex-1 flex items-center justify-center gap-2 bg-slate-800 text-white font-bold py-4 rounded-xl shadow-md active:bg-slate-900 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isPrinting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" /> Printing...
              </>
            ) : completedPrintCount === 0 ? (
              <>
                <Receipt className="w-5 h-5" /> Print Original (POS)
              </>
            ) : (
              <>
                <Receipt className="w-5 h-5" /> Reprint Copy #{completedPrintCount} (POS)
              </>
            )}
          </button>
          <button 
            onClick={() => handlePrintReceipt(false)}
            disabled={isPrinting}
            className="flex-1 flex items-center justify-center gap-2 bg-slate-800 text-white font-bold py-4 rounded-xl shadow-md active:bg-slate-900 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isPrinting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" /> Printing...
              </>
            ) : completedPrintCount === 0 ? (
              <>
                <Printer className="w-5 h-5" /> Print Original (A4)
              </>
            ) : (
              <>
                <Printer className="w-5 h-5" /> Reprint Copy #{completedPrintCount} (A4)
              </>
            )}
          </button>
        </div>

        <button 
          onClick={() => navigate('/')}
          className="w-full bg-emerald-600 text-white font-bold py-4 rounded-xl shadow-md active:bg-emerald-700 transition-colors"
        >
          Back to Search
        </button>
        <Invoice 
          customer={customer}
          staffName={user?.name || user?.username}
          amount={receiptData?.vatBreakdown?.gross ?? (netFeeAmount + Number(bonusFee || 0))}
          date={new Date().toISOString()}
          receiptNo={receiptData?.incomeId ? `REC-${receiptData.incomeId}` : `REC-${Date.now()}`}
          paymentForStartDate={paymentForStartDate}
          paymentForEndDate={paymentForEndDate}
          baseAmount={receiptData?.vatBreakdown?.base}
          vatAmount={receiptData?.vatBreakdown?.vat}
          bonusFee={bonusFee}
          amountIncludesBonus={true}
          paymentMethod={paymentMethod}
          discountAmount={discountAmount}
          isPOS={isPOSPrint}
          balanceSnapshot={receiptData?.balanceSnapshot}
          printCount={activePrintCount}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-slate-50 pb-24">
      {/* Header */}
      <div className="bg-white p-4 shadow-sm sticky top-0 flex items-center z-10">
        <button onClick={() => navigate(-1)} className="p-2 -ml-2 mr-2 text-slate-500 active:bg-slate-100 rounded-full">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h1 className="text-lg font-bold text-slate-900">Collect Payment</h1>
      </div>

      <div className="p-4 space-y-4">
        {/* Profile Card */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
          <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
            <h2 className="text-xl font-bold text-slate-900">{customer.name}</h2>
            {customer.isActive === false && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700 border border-red-200">
                Inactive / Left
              </span>
            )}
          </div>
          <div className="flex items-center flex-wrap gap-2 mb-4">
            <p className="text-slate-500 text-sm">{customer.customerId} • {customer.assignedArea}</p>
            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
              Billing Day: Day {customer.billingCycleDay || settings?.billingCycleDay || 1}
            </span>
          </div>
          {customer.isActive === false && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
              <p className="font-bold">Account Deactivated — Collection Disabled</p>
              {customer.deactivationReason && (
                <p className="mt-1"><span className="font-semibold">Reason for Leaving:</span> {customer.deactivationReason}</p>
              )}
            </div>
          )}
          
          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-100">
            <div className="bg-red-50 p-3 rounded-xl border border-red-100 col-span-2 sm:col-span-1">
              <p className="text-xs font-semibold text-red-600 mb-1">Total Debt</p>
              <p className="text-lg font-black text-red-700">रु {formatCurrency(customer.outstandingPayment)}</p>
              {Number(customer.outstandingPayment) > 0 && (customer.dueStartDate || customer.dueEndDate) && (
                <div className="text-[10px] text-red-500 font-medium mt-0.5 leading-tight whitespace-nowrap">
                  {customer.dueStartDate ? formatDate(customer.dueStartDate) : 'N/A'} - {customer.dueEndDate ? formatDate(customer.dueEndDate) : 'N/A'}
                </div>
              )}
            </div>
            <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-100 col-span-2 sm:col-span-1">
              <p className="text-xs font-semibold text-emerald-600 mb-1">Smart Wallet</p>
              <p className="text-lg font-black text-emerald-700">रु {formatCurrency(customer.advanceBalance || 0)}</p>
              {Number(customer.advanceBalance) > 0 && (customer.advanceStartDate || customer.advanceEndDate) && (
                <div className="text-[10px] text-emerald-600 font-medium mt-0.5 leading-tight whitespace-nowrap">
                  {customer.advanceStartDate ? formatDate(customer.advanceStartDate) : 'N/A'} - {customer.advanceEndDate ? formatDate(customer.advanceEndDate) : 'N/A'}
                </div>
              )}
            </div>
            <div className="bg-blue-50 p-3 rounded-xl border border-blue-100 col-span-2">
              <p className="text-xs font-semibold text-blue-600 mb-1">
                {Number(customer.increasedFee) > 0 ? 'Active Monthly Fee (Increased)' : 'Monthly Fee'}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xl font-black text-blue-700">रु {formatCurrency(Number(customer.increasedFee) > 0 ? customer.increasedFee : customer.monthlyFee)}</p>
                {Number(customer.increasedFee) > 0 && (
                  <div className="px-2.5 py-1.5 bg-blue-100/50 border border-blue-200 rounded-lg text-right flex-shrink-0">
                    <p className="text-[10px] font-bold text-blue-800 uppercase tracking-wide mb-0.5">Starting Monthly Fee (Original)</p>
                    <p className="text-sm font-black text-slate-500 line-through decoration-slate-400">रु {formatCurrency(customer.monthlyFee)}</p>
                  </div>
                )}
              </div>
            </div>
            {(() => {
              const isPaidThisYear = isBonusPaidInCurrentYear(customer.festivalBonusPaidAt, settings?.calendarType !== 'AD');
              const hasBonusRate = customer.festivalBonus && Number(customer.festivalBonus) > 0;
              if (!hasBonusRate && !isPaidThisYear) return null;
              const displayBonus = isPaidThisYear && Number(customer.festivalBonusPaidAmount) > 0
                ? customer.festivalBonusPaidAmount
                : customer.festivalBonus;
              return (
                <div className={`p-3 rounded-xl border col-span-2 flex items-center justify-between gap-2 ${isPaidThisYear ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
                  <div>
                    <p className={`text-xs font-semibold mb-0.5 ${isPaidThisYear ? 'text-emerald-700' : 'text-amber-700'}`}>Festival Bonus</p>
                    <p className={`text-lg font-black ${isPaidThisYear ? 'text-emerald-800' : 'text-amber-800'}`}>रु {formatCurrency(displayBonus)}</p>
                  </div>
                  <div className="text-right">
                    {isPaidThisYear ? (
                      <>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-600 text-white">
                          <CheckCircle2 className="w-3.5 h-3.5" /> PAID
                        </span>
                        {customer.festivalBonusPaidAt && (
                          <p className="text-[10px] text-emerald-700 font-medium mt-1">
                            {formatDate(customer.festivalBonusPaidAt)}
                          </p>
                        )}
                      </>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-amber-200 text-amber-900">
                        UNPAID
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {error && <div className="p-4 bg-red-50 text-red-600 text-sm font-medium rounded-xl border border-red-100">{error}</div>}

        {/* Payment Input */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 mt-4">
          <div className="flex justify-between items-center mb-3">
            <label className="text-sm font-bold text-slate-700">Amount to Collect (रु)</label>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Advance Payment</span>
              <button 
                onClick={() => {
                  const nextAdvance = !isAdvance;
                  setIsAdvance(nextAdvance);
                  setSelectedMonths('');
                  setAmount('');
                  setPeriodManuallyEdited(false);
                  setStartDateError('');
                  setEndDateError('');
                  setDateRangeError('');
                  const isBS = settings?.calendarType !== 'AD';
                  const { startYMD } = getAutoPeriodRange(customer, 0, isBS);
                  setPaymentForStartDate(startYMD);
                  setPaymentForEndDate('');
                }}
                className={`w-10 h-6 rounded-full transition-colors relative ${isAdvance ? 'bg-emerald-500' : 'bg-slate-300'}`}
              >
                <div className={`w-4 h-4 bg-white rounded-full absolute top-1 transition-transform ${isAdvance ? 'translate-x-5' : 'translate-x-1'}`} />
              </button>
            </div>
          </div>
          {!isAdvance && (() => {
            const activeFee = Number(customer.increasedFee) > 0 ? Number(customer.increasedFee) : Number(customer.monthlyFee || 0);
            if (activeFee <= 0) return null;
            return (
              <div className="mb-3">
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Quick Select Months (1–12 × रु {formatCurrency(activeFee)})
                </label>
                <select
                  value={selectedMonths}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedMonths(val);
                    const isBS = settings?.calendarType !== 'AD';
                    if (!val) {
                      setAmount('');
                      if (!periodManuallyEdited) {
                        const { startYMD } = getAutoPeriodRange(customer, 0, isBS);
                        setPaymentForStartDate(startYMD);
                        setPaymentForEndDate('');
                      }
                      return;
                    }
                    const m = parseInt(val, 10);
                    if (!isNaN(m) && m >= 1 && m <= 12) {
                      const net = Math.max(0, m * activeFee - Number(discountAmount || 0));
                      setAmount(net.toFixed(2));
                      if (!periodManuallyEdited) {
                        const { startYMD, endYMD } = getAutoPeriodRange(customer, m, isBS);
                        setPaymentForStartDate(startYMD);
                        setPaymentForEndDate(endYMD);
                      }
                    }
                  }}
                  className="w-full px-3.5 py-2.5 text-sm font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all"
                >
                  <option value="">Select Months (1 to 12)...</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      {m} {m === 1 ? 'Month' : 'Months'} — रु {formatCurrency(m * activeFee)}
                    </option>
                  ))}
                </select>
              </div>
            );
          })()}
          {(() => {
            const activeFee = Number(customer.increasedFee) > 0 ? Number(customer.increasedFee) : Number(customer.monthlyFee || 0);
            const isReadOnlyAmount = !isAdvance && activeFee > 0;
            return (
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                  <span className="text-xl font-bold text-slate-400 leading-none">रु</span>
                </div>
                <input 
                  type="number" 
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amount}
                  readOnly={isReadOnlyAmount}
                  onChange={(e) => {
                    if (isReadOnlyAmount) return;
                    const val = e.target.value;
                    setAmount(val);
                    setSelectedMonths('');
                    if (!periodManuallyEdited && activeFee > 0) {
                      const isBS = settings?.calendarType !== 'AD';
                      const num = Number(val || 0);
                      if (num > 0) {
                        const monthsCovered = Math.max(1, Math.floor(num / activeFee));
                        const { startYMD, endYMD } = getAutoPeriodRange(customer, monthsCovered, isBS);
                        setPaymentForStartDate(startYMD);
                        setPaymentForEndDate(endYMD);
                      } else {
                        const { startYMD } = getAutoPeriodRange(customer, 0, isBS);
                        setPaymentForStartDate(startYMD);
                        setPaymentForEndDate('');
                      }
                    }
                  }}
                  className={`w-full pl-12 pr-4 py-4 text-2xl font-bold border border-slate-300 rounded-xl transition-all ${
                    isReadOnlyAmount
                      ? 'text-slate-700 bg-slate-100 cursor-not-allowed focus:outline-none'
                      : 'text-slate-900 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white'
                  }`}
                />
              </div>
            );
          })()}

          {/* Payment Method Selector */}
          <div className="mt-4 pt-4 border-t border-slate-100">
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Payment Method
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPaymentMethod('CASH')}
                className={`py-2.5 px-3 rounded-xl text-sm font-bold border transition-all ${
                  paymentMethod === 'CASH'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Cash
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('DIGITAL_GATEWAY')}
                className={`py-2.5 px-3 rounded-xl text-sm font-bold border transition-all ${
                  paymentMethod === 'DIGITAL_GATEWAY'
                    ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                Online (QR)
              </button>
            </div>
          </div>

          {/* Discount Field (Optional) */}
          <div className="mt-4 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Discount (Optional)
              </label>
              {Number(discountAmount || 0) > 0 && (
                <span className="text-xs font-bold text-emerald-700">
                  {isAdvance
                    ? `Net Payable: रु ${formatCurrency(netFeeAmount)} (Credit: रु ${formatCurrency(Number(amount || 0))})`
                    : `Total Debt Cleared: रु ${formatCurrency(Math.min(Number(customer.outstandingPayment || 0), Number(amount || 0) + Number(discountAmount || 0)))}`}
                </span>
              )}
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                <span className="text-base font-bold text-slate-400 leading-none">रु</span>
              </div>
              <input
                type="number"
                inputMode="decimal"
                placeholder="0.00"
                value={discountAmount}
                onChange={(e) => {
                  const val = e.target.value;
                  setDiscountAmount(val);
                  if (!isAdvance && selectedMonths) {
                    const activeFee = Number(customer.increasedFee) > 0 ? Number(customer.increasedFee) : Number(customer.monthlyFee || 0);
                    const m = parseInt(selectedMonths, 10);
                    if (!isNaN(m) && m >= 1 && m <= 12) {
                      setAmount(Math.max(0, m * activeFee - Number(val || 0)).toFixed(2));
                    }
                  }
                }}
                className="w-full pl-10 pr-4 py-2.5 text-base font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all"
              />
            </div>
          </div>
        </div>

        {/* Period Covered (Auto-Locked by default when activeFee > 0, with optional Edit Dates override) */}
        {(() => {
          const isBS = settings?.calendarType !== 'AD';
          const activeFee = Number(customer.increasedFee) > 0 ? Number(customer.increasedFee) : Number(customer.monthlyFee || 0);
          const isLockedPeriod = activeFee > 0;
          const isFieldLocked = isLockedPeriod && !periodManuallyEdited;

          const handleUnlockDates = () => {
            setManualStartInput(formatAdToPeriodInput(paymentForStartDate, isBS));
            setManualEndInput(formatAdToPeriodInput(paymentForEndDate, isBS));
            setStartDateError('');
            setEndDateError('');
            setDateRangeError('');
            setPeriodManuallyEdited(true);
          };

          const handleLockDates = () => {
            setPeriodManuallyEdited(false);
            setStartDateError('');
            setEndDateError('');
            setDateRangeError('');
            setError(null);
            let monthsCount = 0;
            if (!isAdvance && selectedMonths) {
              monthsCount = parseInt(selectedMonths, 10) || 0;
            } else if (isAdvance && activeFee > 0 && Number(amount || 0) > 0) {
              monthsCount = Math.max(1, Math.floor(Number(amount || 0) / activeFee));
            }
            const { startYMD, endYMD } = getAutoPeriodRange(customer, monthsCount, isBS);
            setPaymentForStartDate(startYMD);
            setPaymentForEndDate(monthsCount >= 1 ? endYMD : '');
          };

          const handleManualDateChange = (field, rawVal) => {
            const nextStartRaw = field === 'start' ? rawVal : manualStartInput;
            const nextEndRaw = field === 'end' ? rawVal : manualEndInput;
            if (field === 'start') setManualStartInput(rawVal);
            else setManualEndInput(rawVal);

            const startCheck = validatePeriodDateInput(nextStartRaw, isBS);
            const endCheck = validatePeriodDateInput(nextEndRaw, isBS);

            setStartDateError(startCheck.valid ? '' : startCheck.error);
            setEndDateError(endCheck.valid ? '' : endCheck.error);

            if (startCheck.valid) setPaymentForStartDate(startCheck.adYmd);
            if (endCheck.valid) setPaymentForEndDate(endCheck.adYmd);

            if (startCheck.valid && endCheck.valid && startCheck.adYmd && endCheck.adYmd && endCheck.adYmd < startCheck.adYmd) {
              setDateRangeError('To Date cannot be earlier than From Date.');
            } else {
              setDateRangeError('');
            }
          };

          return (
            <div className="bg-white p-5 rounded-2xl shadow-sm border border-slate-200 mt-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <label className="block text-sm font-bold text-slate-700">
                  Period Covered{' '}
                  {isFieldLocked ? (
                    <span className="text-xs font-semibold text-emerald-600">(Auto-Locked)</span>
                  ) : isLockedPeriod ? (
                    <span className="text-xs font-semibold text-amber-600">(Manual Override)</span>
                  ) : (
                    '(Optional)'
                  )}
                </label>
                {isLockedPeriod && (
                  isFieldLocked ? (
                    <button
                      type="button"
                      onClick={handleUnlockDates}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg border border-slate-200 transition"
                    >
                      <Pencil className="w-3 h-3" /> Edit Dates
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleLockDates}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-200 transition"
                    >
                      <Lock className="w-3 h-3" /> Auto-Lock
                    </button>
                  )
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    From Date{' '}
                    {isFieldLocked
                      ? ''
                      : isLockedPeriod
                        ? <span className="text-[10px] text-amber-600 font-normal">({isBS ? 'BS: YYYY-MM-DD' : 'AD: YYYY-MM-DD'})</span>
                        : <span className="text-[10px] text-emerald-600 font-normal">(Click a day)</span>}
                  </label>
                  {isFieldLocked ? (
                    <div className="flex items-center border border-slate-300 rounded-xl bg-slate-100 text-slate-700 cursor-not-allowed">
                      <div className="flex items-center justify-center pl-3 pr-2 py-3 border-r border-slate-200 bg-slate-100 rounded-l-xl">
                        <Calendar className="w-4 h-4 text-slate-400" />
                      </div>
                      <span className="px-3 py-3 text-sm font-semibold">
                        {paymentForStartDate ? formatDate(paymentForStartDate) : 'Auto'}
                      </span>
                    </div>
                  ) : isLockedPeriod ? (
                    <div>
                      <div className={`flex items-center border rounded-xl bg-slate-50 focus-within:ring-2 focus-within:bg-white ${startDateError ? 'border-red-400 focus-within:ring-red-500' : 'border-slate-300 focus-within:ring-emerald-500'}`}>
                        <div className="flex items-center justify-center pl-3 pr-2 py-3 border-r border-slate-200 bg-white rounded-l-xl">
                          <Calendar className="w-4 h-4 text-slate-400" />
                        </div>
                        <input
                          type={isBS ? 'text' : 'date'}
                          placeholder={isBS ? '2083-08-01' : 'YYYY-MM-DD'}
                          value={manualStartInput}
                          onChange={(e) => handleManualDateChange('start', e.target.value)}
                          className="w-full px-3 py-2.5 text-sm font-semibold text-slate-900 bg-transparent rounded-r-xl focus:outline-none"
                        />
                      </div>
                      {startDateError && <p className="mt-1 text-xs font-medium text-red-600">{startDateError}</p>}
                    </div>
                  ) : (
                    <div className="relative border border-slate-300 rounded-xl bg-slate-50 focus-within:ring-2 focus-within:ring-emerald-500 focus-within:bg-white flex z-20">
                      <div className="flex items-center justify-center pl-3 pr-2 border-r border-slate-200 bg-white pointer-events-none rounded-l-xl">
                        <Calendar className="w-4 h-4 text-slate-400" />
                      </div>
                      <DatePicker 
                        name="paymentForStartDate"
                        value={paymentForStartDate} 
                        onChange={(e) => setPaymentForStartDate(e.target.value)} 
                        className="flex-1 py-3 text-sm bg-transparent rounded-r-xl"
                      />
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    To Date{' '}
                    {isFieldLocked
                      ? ''
                      : isLockedPeriod
                        ? <span className="text-[10px] text-amber-600 font-normal">({isBS ? 'BS: YYYY-MM-DD' : 'AD: YYYY-MM-DD'})</span>
                        : <span className="text-[10px] text-emerald-600 font-normal">(Click a day)</span>}
                  </label>
                  {isFieldLocked ? (
                    <div className="flex items-center border border-slate-300 rounded-xl bg-slate-100 text-slate-700 cursor-not-allowed">
                      <div className="flex items-center justify-center pl-3 pr-2 py-3 border-r border-slate-200 bg-slate-100 rounded-l-xl">
                        <Calendar className="w-4 h-4 text-slate-400" />
                      </div>
                      <span className="px-3 py-3 text-sm font-semibold">
                        {paymentForEndDate ? formatDate(paymentForEndDate) : 'Select months / amount'}
                      </span>
                    </div>
                  ) : isLockedPeriod ? (
                    <div>
                      <div className={`flex items-center border rounded-xl bg-slate-50 focus-within:ring-2 focus-within:bg-white ${endDateError || dateRangeError ? 'border-red-400 focus-within:ring-red-500' : 'border-slate-300 focus-within:ring-emerald-500'}`}>
                        <div className="flex items-center justify-center pl-3 pr-2 py-3 border-r border-slate-200 bg-white rounded-l-xl">
                          <Calendar className="w-4 h-4 text-slate-400" />
                        </div>
                        <input
                          type={isBS ? 'text' : 'date'}
                          placeholder={isBS ? '2083-08-30' : 'YYYY-MM-DD'}
                          value={manualEndInput}
                          onChange={(e) => handleManualDateChange('end', e.target.value)}
                          className="w-full px-3 py-2.5 text-sm font-semibold text-slate-900 bg-transparent rounded-r-xl focus:outline-none"
                        />
                      </div>
                      {endDateError && <p className="mt-1 text-xs font-medium text-red-600">{endDateError}</p>}
                    </div>
                  ) : (
                    <div className="relative border border-slate-300 rounded-xl bg-slate-50 focus-within:ring-2 focus-within:ring-emerald-500 focus-within:bg-white flex z-10">
                      <div className="flex items-center justify-center pl-3 pr-2 border-r border-slate-200 bg-white pointer-events-none rounded-l-xl">
                        <Calendar className="w-4 h-4 text-slate-400" />
                      </div>
                      <DatePicker 
                        name="paymentForEndDate"
                        value={paymentForEndDate} 
                        onChange={(e) => setPaymentForEndDate(e.target.value)} 
                        className="flex-1 py-3 text-sm bg-transparent rounded-r-xl"
                      />
                    </div>
                  )}
                </div>
              </div>
              {dateRangeError && (
                <p className="mt-2 text-xs font-semibold text-red-600">{dateRangeError}</p>
              )}
              {isLockedPeriod && periodManuallyEdited && !dateRangeError && (
                <p className="mt-2 text-[11px] text-amber-700">
                  Manual date override active. Invalid dates or To Date earlier than From Date are blocked.
                </p>
              )}
            </div>
          );
        })()}

        {settings?.isBonusFeeEnabled && (() => {
          const isPaidThisYear = isBonusPaidInCurrentYear(customer?.festivalBonusPaidAt, settings?.calendarType !== 'AD');
          return (
          <div className={`bg-white p-5 rounded-2xl shadow-sm border border-slate-200 mt-4 border-l-4 ${isPaidThisYear ? 'border-l-emerald-500' : 'border-l-amber-500'}`}>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-bold text-slate-700">Festival Bonus Fee (Optional)</label>
              {isPaidThisYear ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Paid This Year
                </span>
              ) : (
                customer?.festivalBonus && Number(customer.festivalBonus) > 0 && (
                  <button
                    type="button"
                    onClick={() => setBonusFee(customer.festivalBonus)}
                    className="text-xs font-semibold text-amber-700 bg-amber-100 hover:bg-amber-200 px-2 py-0.5 rounded transition"
                  >
                    Set रु {customer.festivalBonus}
                  </button>
                )
              )}
            </div>
            {isPaidThisYear ? (
              <p className="text-xs text-emerald-600 font-medium mb-3">
                Festival bonus (रु {formatCurrency(customer.festivalBonusPaidAmount || customer.festivalBonus)}) was already collected on {formatDate(customer.festivalBonusPaidAt)}.
              </p>
            ) : (
              <p className="text-xs text-slate-500 mb-3">Record any extra festival tips or bonuses collected.</p>
            )}
            <div className="space-y-4">
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <span className="text-base font-bold text-slate-400 leading-none">रु</span>
                </div>
                <input 
                  type="number" 
                  inputMode="decimal"
                  placeholder={customer?.festivalBonus && Number(customer.festivalBonus) > 0 ? `Default: रु ${customer.festivalBonus}` : "0.00"}
                  value={bonusFee}
                  onChange={(e) => setBonusFee(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 text-lg font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition-all"
                />
              </div>
              <div>
                <input 
                  type="text" 
                  placeholder="Bonus Remark (optional)"
                  value={bonusRemark}
                  onChange={(e) => setBonusRemark(e.target.value)}
                  className="w-full px-4 py-3 text-sm text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition-all"
                />
              </div>
            </div>
          </div>
          );
        })()}

        <button 
          onClick={handleReviewClick}
          disabled={customer.isActive === false || ((Number(amount || 0) <= 0) && (Number(bonusFee || 0) <= 0)) || processing}
          className="w-full mt-6 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold py-4 rounded-xl shadow-md shadow-emerald-600/20 transition-all disabled:opacity-50"
        >
          {processing ? <Loader2 className="w-6 h-6 animate-spin mx-auto" /> : 'Review Payment'}
        </button>
      </div>

      {/* Confirm Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm transition-all">
          <div className="bg-white rounded-t-3xl p-6 pb-safe animate-in slide-in-from-bottom duration-300">
            <h3 className="text-xl font-bold text-slate-900 mb-2">Confirm Collection</h3>
            <p className="text-slate-500 mb-6">Confirm Payment: Are you sure Rs. {netFeeAmount.toFixed(2)} {Number(bonusFee || 0) > 0 ? `(+ Rs. ${bonusFee} Bonus)` : ''} is the correct amount?</p>
            
            {(() => {
              const feePaid = netFeeAmount;
              const disc = Number(discountAmount || 0);
              const grossBill = feePaid + disc;
              const bonus = Number(bonusFee || 0);
              const totalCash = feePaid + bonus;
              const currentDebt = Number(customer.outstandingPayment || 0);
              const debtCleared = Math.min(currentDebt, grossBill);
              const addedToAdvance = isAdvance ? Math.max(0, grossBill - currentDebt) : 0;

              return (
                <div className="bg-slate-50 rounded-xl p-4 mb-6 border border-slate-200 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-medium">Customer</span>
                    <span className="text-slate-900 font-bold">{customer.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-medium">Method</span>
                    <span className="text-slate-900 font-bold">
                      {paymentMethod === 'DIGITAL_GATEWAY' ? 'Online (QR)' : 'Cash'}
                    </span>
                  </div>
                  {grossBill > 0 && (
                    <>
                      <div className="flex justify-between pt-2 border-t border-slate-200/70">
                        <span className="text-slate-600 font-medium">
                          {isAdvance ? 'Advance / Bill Amount' : 'Bill Amount'}
                        </span>
                        <span className="text-slate-900 font-bold">रु {formatCurrency(grossBill)}</span>
                      </div>
                      {disc > 0 && (
                        <>
                          <div className="flex justify-between text-rose-600">
                            <span className="font-medium">Discount</span>
                            <span className="font-bold">- रु {formatCurrency(disc)}</span>
                          </div>
                          <div className="flex justify-between text-slate-800 pt-1 border-t border-slate-200/70">
                            <span className="font-semibold">Net Fee Payable</span>
                            <span className="font-bold">रु {formatCurrency(feePaid)}</span>
                          </div>
                        </>
                      )}
                    </>
                  )}
                  {bonus > 0 && (
                    <div className="flex justify-between text-amber-600">
                      <span className="font-medium">Bonus Fee</span>
                      <span className="font-bold">+ रु {formatCurrency(bonus)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 mt-2 border-t border-slate-200">
                    <span className="text-slate-800 font-bold">Total Cash/QR to Collect</span>
                    <span className="text-emerald-600 font-black text-lg">रु {formatCurrency(totalCash)}</span>
                  </div>
                  {grossBill > 0 && (debtCleared > 0 || addedToAdvance > 0) && (
                    <div className="pt-2.5 mt-2 border-t border-dashed border-slate-300 space-y-1.5 text-xs">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Account Settlement (रु {formatCurrency(grossBill)})
                      </div>
                      {debtCleared > 0 && (
                        <div className="flex justify-between text-slate-600">
                          <span className="font-medium">Debt Cleared</span>
                          <span className="font-bold">रु {formatCurrency(debtCleared)}</span>
                        </div>
                      )}
                      {addedToAdvance > 0 && (
                        <div className="flex justify-between text-blue-700">
                          <span className="font-medium">Added to Smart Wallet</span>
                          <span className="font-bold">रु {formatCurrency(addedToAdvance)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex gap-3">
              <button 
                onClick={() => setShowConfirm(false)}
                className="flex-1 py-4 text-slate-700 font-bold bg-white border border-slate-300 rounded-xl active:bg-slate-50"
              >
                No, Go Back
              </button>
              <button 
                onClick={handleProcessPayment}
                className="flex-1 py-4 text-white font-bold bg-emerald-600 rounded-xl active:bg-emerald-700 shadow-md shadow-emerald-600/20"
              >
                Yes, Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
