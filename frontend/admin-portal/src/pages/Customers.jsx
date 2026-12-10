import React, { useState, useEffect, useCallback } from 'react';
import api from '../api/axios';
import { useSettings } from '../context/SettingsContext';
import {
  Users,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  X,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  Wallet,
  TrendingUp,
  Clock,
  User,
  Phone,
  MapPin,
  Hash,
  Lock,  KeyRound,
  CheckCircle2,
  Calendar,
  Download,
  FileText,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import DatePicker from '../components/DatePicker';
import { toBS, yearMonthDays } from '@zener/nepali-datepicker-react';
import invoiceHeaderImg from '../assets/company_logo.png';
import { generateInvoiceHTML, generateSalesReturnHTML } from '../lib/printTemplates';

function getBillingPeriodLabel(dateInput, isBS = true) {
  if (!dateInput) return '';
  try {
    const ymd = toNepalYMD(dateInput);
    if (!ymd) return '';
    if (isBS) {
      const bs = toBS(ymd);
      if (!bs || isNaN(bs.year) || isNaN(bs.month)) return '';
      const daysArr = yearMonthDays[bs.year - 2000];
      const days = Array.isArray(daysArr) && daysArr[bs.month] ? daysArr[bs.month] : 30;
      const mm = String(bs.month + 1).padStart(2, '0');
      const dd = String(days).padStart(2, '0');
      return `${bs.year}-${mm}-01 — ${bs.year}-${mm}-${dd} (BS)`;
    }
    const [yStr, mStr] = ymd.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    const days = new Date(y, m, 0).getDate();
    return `${yStr}-${mStr}-01 — ${yStr}-${mStr}-${String(days).padStart(2, '0')} (AD)`;
  } catch (e) {
    return '';
  }
}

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

function calculateStartingDebt(dueStartDate, dueEndDate, monthlyFee, increasedFee, isBS = true) {
  if (!dueStartDate || !dueEndDate) return null;
  const activeFee = Number(increasedFee) > 0 ? Number(increasedFee) : Number(monthlyFee);
  if (isNaN(activeFee) || activeFee <= 0) return null;

  try {
    const startYMD = toNepalYMD(dueStartDate);
    const endYMD = toNepalYMD(dueEndDate);
    if (!startYMD || !endYMD) return null;

    let monthsDiff = 0;
    if (isBS) {
      const startBS = toBS(startYMD);
      const endBS = toBS(endYMD);
      if (!startBS || !endBS || isNaN(startBS.year) || isNaN(endBS.year)) return null;
      monthsDiff = (endBS.year - startBS.year) * 12 + (endBS.month - startBS.month);
    } else {
      const startAD = new Date(startYMD);
      const endAD = new Date(endYMD);
      if (isNaN(startAD.getTime()) || isNaN(endAD.getTime())) return null;
      monthsDiff = (endAD.getFullYear() - startAD.getFullYear()) * 12 + (endAD.getMonth() - startAD.getMonth());
    }

    if (monthsDiff < 0) return null;
    const totalMonths = monthsDiff + 1;
    const totalAmount = (totalMonths * activeFee).toFixed(2);
    return {
      monthsDiff,
      totalMonths,
      activeFee: activeFee.toFixed(2),
      totalAmount,
    };
  } catch (e) {
    return null;
  }
}
// ============================================================================
// SUDO MODAL
// ============================================================================
function SudoModal({ isOpen, onClose, onConfirm, loading, error, title, message }) {
  const [sudoPassword, setSudoPassword] = useState('');
  useEffect(() => { if (isOpen) setSudoPassword(''); }, [isOpen]);
  const handleSubmit = (e) => { e.preventDefault(); if (sudoPassword) onConfirm(sudoPassword); };
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-slate-900 rounded-2xl p-6 w-full max-w-md border border-slate-700" onClick={e => e.stopPropagation()}>
        <h2 className="text-xl font-bold text-white mb-2">{title || 'Sudo Required'}</h2>
        <p className="text-slate-400 dark:text-slate-500 text-sm mb-4">{message}</p>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="text-red-400 text-sm bg-red-500/10 p-3 rounded-xl border border-red-500/30">{error}</div>}
          <input type="password" required autoFocus value={sudoPassword} onChange={e => setSudoPassword(e.target.value)} className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-amber-500 outline-none" placeholder="Enter Admin Password" />
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="flex-1 py-3 bg-slate-800 text-slate-400 dark:text-slate-500 rounded-xl font-bold">Cancel</button>
            <button type="submit" disabled={loading} className="flex-1 py-3 bg-amber-500 text-slate-900 dark:text-white rounded-xl font-bold disabled:opacity-50 flex justify-center items-center">
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Confirm'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// ADD CUSTOMER MODAL
// ============================================================================
function AddCustomerModal({ isOpen, onClose, onSuccess }) {
  const { settings } = useSettings();
  const isBS = settings?.calendarType !== 'AD';
  const [form, setForm] = useState({
    customerId: '',
    name: '',
    phone: '',
    assignedArea: '',
    password: '',
    monthlyFee: '500.00',
    increasedFee: '',
    festivalBonus: '',
    billingCycleDay: '',
    outstandingPayment: '0.00',
    advanceBalance: '0.00',
    dueStartDate: '',
    dueEndDate: '',
    advanceStartDate: '',
    advanceEndDate: '',
    vatNumber: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);

  const handleChange = (e) => {
    const fieldName = e.target.name;
    const value = e.target.value;
    setForm((prev) => {
      const next = { ...prev, [fieldName]: value };
      if (['dueStartDate', 'dueEndDate', 'monthlyFee', 'increasedFee'].includes(fieldName)) {
        const calc = calculateStartingDebt(next.dueStartDate, next.dueEndDate, next.monthlyFee, next.increasedFee, isBS);
        if (calc) {
          next.outstandingPayment = calc.totalAmount;
        }
      }
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      // Clean phone if empty
      const payload = { ...form };
      if (!payload.phone) delete payload.phone;
      if (!payload.vatNumber) delete payload.vatNumber;
      if (!payload.increasedFee) delete payload.increasedFee;
      payload.billingCycleDay = form.billingCycleDay !== '' ? parseInt(form.billingCycleDay, 10) : undefined;
      
      if (Number(payload.outstandingPayment) <= 0) {
        payload.dueStartDate = '';
        payload.dueEndDate = '';
      }
      if (Number(payload.advanceBalance) <= 0) {
        payload.advanceStartDate = '';
        payload.advanceEndDate = '';
      }

      const res = await api.post('/customers', payload);
      if (res.data.success) {
        onSuccess(res.data.data);
        setForm({ customerId: '', name: '', phone: '', assignedArea: '', password: '', monthlyFee: '500.00', increasedFee: '', festivalBonus: '', billingCycleDay: '', outstandingPayment: '0.00', advanceBalance: '0.00', dueStartDate: '', dueEndDate: '', advanceStartDate: '', advanceEndDate: '', vatNumber: '' });
        onClose();
      }
    } catch (err) {
      const serverErrors = err.response?.data?.errors;
      if (serverErrors) {
        setError(serverErrors.map((e) => e.message).join(', '));
      } else {
        setError(err.response?.data?.error || 'Failed to create customer.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const inputClass = 'w-full bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-lg py-2.5 pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-colors';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-y-auto max-h-[95vh]" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-700/50 bg-slate-50 dark:bg-slate-900/50">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Add New Customer</h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-200 transition-colors">
            <X className="w-5 h-5 text-slate-500 dark:text-slate-400" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 pb-64">
          {error && (
            <div className="bg-red-50 border-l-4 border-red-500 p-3 rounded-md flex items-start">
              <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 mr-2 flex-shrink-0" />
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Customer ID</label>
              <div className="relative">
                <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input name="customerId" value={form.customerId} onChange={handleChange} placeholder="GDW-0001" required className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input name="name" value={form.name} onChange={handleChange} placeholder="Ram Bahadur" required className={inputClass} />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Phone Number (Optional)</label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input type="tel" name="phone" value={form.phone} onChange={handleChange} placeholder="9841234567" className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Assigned Area</label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input name="assignedArea" value={form.assignedArea} onChange={handleChange} placeholder="Godawari Ward-7" required className={inputClass} />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">VAT Number (Optional)</label>
              <div className="relative">
                <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input name="vatNumber" value={form.vatNumber} onChange={handleChange} placeholder="VAT Number for Company" className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Monthly Fee (रु)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500 pointer-events-none leading-none">रु</span>
                <input name="monthlyFee" value={form.monthlyFee} onChange={handleChange} placeholder="500.00" className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Increased Fee (रु)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500 pointer-events-none leading-none">रु</span>
                <input name="increasedFee" value={form.increasedFee} onChange={handleChange} placeholder="Optional" className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Festival Bonus (Optional)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500 pointer-events-none leading-none">रु</span>
                <input name="festivalBonus" value={form.festivalBonus} onChange={handleChange} placeholder="Optional (e.g. 100.00)" className={inputClass} />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Billing Cycle Day (Optional)</label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input type="number" min="1" max="28" name="billingCycleDay" value={form.billingCycleDay} onChange={handleChange} placeholder="e.g. 1" className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input name="password" value={form.password} onChange={handleChange} placeholder="Minimum 5 characters" required className={inputClass} type={showPassword ? 'text' : 'password'} />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:text-slate-400 focus:outline-none"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Starting Debt (रु)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500 pointer-events-none leading-none">रु</span>
                <input type="number" step="0.01" name="outstandingPayment" value={form.outstandingPayment} onChange={handleChange} placeholder="0.00" className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Advance Payment (रु)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500 pointer-events-none leading-none">रु</span>
                <input type="number" step="0.01" name="advanceBalance" value={form.advanceBalance} onChange={handleChange} placeholder="0.00" className={inputClass} />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Debt From Date</label>
                <div className="relative border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/50 focus-within:ring-2 focus-within:ring-brand-500 focus-within:bg-white dark:bg-slate-800 transition-colors duration-200 flex">
                  <div className="flex items-center justify-center pl-3 pr-2 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors duration-200">
                    <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  </div>
                  <DatePicker name="dueStartDate" value={form.dueStartDate} onChange={handleChange} className="flex-1" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Debt To Date</label>
                <div className="relative border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/50 focus-within:ring-2 focus-within:ring-brand-500 focus-within:bg-white dark:bg-slate-800 transition-colors duration-200 flex">
                  <div className="flex items-center justify-center pl-3 pr-2 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors duration-200">
                    <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  </div>
                  <DatePicker name="dueEndDate" value={form.dueEndDate} onChange={handleChange} className="flex-1" />
                </div>
              </div>
            </div>
            {(() => {
              const debtCalc = calculateStartingDebt(form.dueStartDate, form.dueEndDate, form.monthlyFee, form.increasedFee, isBS);
              if (!debtCalc) return null;
              return (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  Auto-calculated Starting Debt: {debtCalc.totalMonths} month(s) × रु {debtCalc.activeFee} = रु {debtCalc.totalAmount}
                </p>
              );
            })()}
          </div>
          
          {Number(form.advanceBalance) > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Advance From Date</label>
                <div className="relative border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/50 focus-within:ring-2 focus-within:ring-brand-500 focus-within:bg-white dark:bg-slate-800 transition-colors duration-200  flex">
                  <div className="flex items-center justify-center pl-3 pr-2 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors duration-200">
                    <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  </div>
                  <DatePicker name="advanceStartDate" value={form.advanceStartDate} onChange={handleChange} className="flex-1" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Advance To Date</label>
                <div className="relative border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/50 focus-within:ring-2 focus-within:ring-brand-500 focus-within:bg-white dark:bg-slate-800 transition-colors duration-200  flex">
                  <div className="flex items-center justify-center pl-3 pr-2 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors duration-200">
                    <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  </div>
                  <DatePicker name="advanceEndDate" value={form.advanceEndDate} onChange={handleChange} className="flex-1" />
                </div>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 flex items-center justify-center py-3 px-4 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-medium text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? <><Loader2 className="animate-spin w-4 h-4 mr-2" /> Creating...</> : <><Plus className="w-4 h-4 mr-2" /> Create Customer</>}
          </button>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// EDIT CUSTOMER MODAL
// ============================================================================
function EditCustomerModal({ isOpen, onClose, customer, onSuccess }) {
  const { settings } = useSettings();
  const isBS = settings?.calendarType !== 'AD';
  const [form, setForm] = useState({
    newCustomerId: '',
    name: '',
    phone: '',
    assignedArea: '',
    monthlyFee: '',
    increasedFee: '',
    festivalBonus: '',
    outstandingPayment: '',
    dueStartDate: '',
    dueEndDate: '',
    advanceBalance: '',
    advanceStartDate: '',
    advanceEndDate: '',
    billingCycleDay: '',
    vatNumber: '',
    isActive: true,
    deactivationReason: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [sudoConfig, setSudoConfig] = useState({ isOpen: false, error: null });

  useEffect(() => {
    if (customer && isOpen) {
      setForm({
        newCustomerId: customer.customerId || '',
        name: customer.name || '',
        phone: customer.phone || '',
        assignedArea: customer.assignedArea || '',
        monthlyFee: customer.monthlyFee || '500.00',
        increasedFee: customer.increasedFee || '',
        festivalBonus: customer.festivalBonus && Number(customer.festivalBonus) > 0 ? customer.festivalBonus : '',
        outstandingPayment: customer.outstandingPayment || '0.00',
        advanceBalance: customer.advanceBalance || '0.00',
        dueStartDate: customer.dueStartDate ? customer.dueStartDate.split('T')[0] : '',
        dueEndDate: customer.dueEndDate ? customer.dueEndDate.split('T')[0] : '',
        advanceStartDate: customer.advanceStartDate ? customer.advanceStartDate.split('T')[0] : '',
        advanceEndDate: customer.advanceEndDate ? customer.advanceEndDate.split('T')[0] : '',
        billingCycleDay: customer.billingCycleDay || '',
        vatNumber: customer.vatNumber || '',
        isActive: customer.isActive ?? true,
        deactivationReason: customer.deactivationReason || '',
      });
      setError(null);
    }
  }, [customer, isOpen]);

  const handleChange = (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    const fieldName = e.target.name;
    setForm((prev) => {
      const next = { ...prev, [fieldName]: value };
      if (['dueStartDate', 'dueEndDate', 'monthlyFee', 'increasedFee'].includes(fieldName)) {
        const calc = calculateStartingDebt(next.dueStartDate, next.dueEndDate, next.monthlyFee, next.increasedFee, isBS);
        if (calc) {
          next.outstandingPayment = calc.totalAmount;
        }
      }
      return next;
    });
  };

  const handleInitialSubmit = (e) => {
    e.preventDefault();
    setSudoConfig({ isOpen: true, error: null });
  };

  const handleSudoConfirm = async (sudoPassword) => {
    setSudoConfig(prev => ({ ...prev, error: null }));
    setLoading(true);

    try {
      const payload = {
        ...form,
        monthlyFee: String(form.monthlyFee),
        ...(form.increasedFee ? { increasedFee: String(form.increasedFee) } : { increasedFee: null }),
        festivalBonus: form.festivalBonus ? String(form.festivalBonus) : '0.00',
        outstandingPayment: String(form.outstandingPayment),
        advanceBalance: String(form.advanceBalance),
        billingCycleDay: form.billingCycleDay !== '' ? parseInt(form.billingCycleDay, 10) : null,
        deactivationReason: form.isActive ? null : (form.deactivationReason?.trim() || null),
        sudoPassword
      };
      if (form.customerId && form.customerId !== customer.customerId) {
        payload.newCustomerId = form.customerId;
      }
      delete payload.customerId;
      
      if (!payload.phone) delete payload.phone;
      if (!payload.vatNumber) delete payload.vatNumber;
      if (Number(payload.outstandingPayment) <= 0) {
        payload.dueStartDate = '';
        payload.dueEndDate = '';
      }
      if (Number(payload.advanceBalance) <= 0) {
        payload.advanceStartDate = '';
        payload.advanceEndDate = '';
      }

      const res = await api.put(`/customers/${customer.customerId}`, payload);
      if (res.data.success) {
        onSuccess(res.data.data);
        setSudoConfig({ isOpen: false, error: null });
        onClose();
      }
    } catch (err) {
      const serverErrors = err.response?.data?.errors;
      if (serverErrors) {
        setError(serverErrors.map((e) => e.message).join(' | '));
        setSudoConfig({ isOpen: false, error: null });
      } else {
        setSudoConfig(prev => ({ ...prev, error: err.response?.data?.error || 'Failed to update customer.' }));
      }
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !customer) return null;

  const inputClass = 'w-full bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-lg py-2.5 pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-colors';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={sudoConfig.isOpen ? undefined : onClose}>
      <div className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-y-auto max-h-[95vh]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-700/50 bg-slate-50 dark:bg-slate-900/50">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Edit Customer: {customer.customerId}</h2>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-200 transition-colors">
            <X className="w-5 h-5 text-slate-500 dark:text-slate-400" />
          </button>
        </div>

        <form onSubmit={handleInitialSubmit} className="p-6 space-y-4 pb-64">
          {error && (
            <div className="bg-red-50 border-l-4 border-red-500 p-3 rounded-md flex items-start">
              <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 mr-2 flex-shrink-0" />
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Customer ID</label>
              <div className="relative">
                <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input name="newCustomerId" value={form.newCustomerId} onChange={handleChange} required className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input name="name" value={form.name} onChange={handleChange} required className={inputClass} />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Phone Number (Optional)</label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input type="tel" name="phone" value={form.phone} onChange={handleChange} className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Assigned Area</label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input name="assignedArea" value={form.assignedArea} onChange={handleChange} required className={inputClass} />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Monthly Fee (रु) [Original]</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500 pointer-events-none leading-none">रु</span>
                <input name="monthlyFee" value={form.monthlyFee} onChange={handleChange} required className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Increased Fee (रु)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500 pointer-events-none leading-none">रु</span>
                <input name="increasedFee" value={form.increasedFee} onChange={handleChange} placeholder="Optional" className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Festival Bonus (Optional)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500 pointer-events-none leading-none">रु</span>
                <input name="festivalBonus" value={form.festivalBonus} onChange={handleChange} placeholder="Optional (e.g. 100.00)" className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">VAT Number (Optional)</label>
              <div className="relative">
                <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input name="vatNumber" value={form.vatNumber} onChange={handleChange} placeholder="VAT Number for Company" className={inputClass} />
              </div>
            </div>


            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Starting Debt (रु)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500 pointer-events-none leading-none">रु</span>
                <input type="number" step="0.01" name="outstandingPayment" value={form.outstandingPayment} onChange={handleChange} required className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Advance Payment (रु)</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 dark:text-slate-500 pointer-events-none leading-none">रु</span>
                <input type="number" step="0.01" name="advanceBalance" value={form.advanceBalance} onChange={handleChange} placeholder="0.00" className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Billing Cycle Day (Optional)</label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                <input type="number" min="1" max="28" name="billingCycleDay" value={form.billingCycleDay} onChange={handleChange} placeholder="Global default" className={inputClass} />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Debt From Date</label>
                <div className="relative border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/50 focus-within:ring-2 focus-within:ring-brand-500 focus-within:bg-white dark:bg-slate-800 transition-colors duration-200 flex">
                  <div className="flex items-center justify-center pl-3 pr-2 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors duration-200">
                    <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  </div>
                  <DatePicker name="dueStartDate" value={form.dueStartDate} onChange={handleChange} className="flex-1" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Debt To Date</label>
                <div className="relative border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/50 focus-within:ring-2 focus-within:ring-brand-500 focus-within:bg-white dark:bg-slate-800 transition-colors duration-200 flex">
                  <div className="flex items-center justify-center pl-3 pr-2 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors duration-200">
                    <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  </div>
                  <DatePicker name="dueEndDate" value={form.dueEndDate} onChange={handleChange} className="flex-1" />
                </div>
              </div>
            </div>
            {(() => {
              const debtCalc = calculateStartingDebt(form.dueStartDate, form.dueEndDate, form.monthlyFee, form.increasedFee, isBS);
              if (!debtCalc) return null;
              return (
                <div className="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <span>Auto-calculated Starting Debt: {debtCalc.totalMonths} month(s) × रु {debtCalc.activeFee} = रु {debtCalc.totalAmount}</span>
                  {Number(form.outstandingPayment) !== Number(debtCalc.totalAmount) && (
                    <button
                      type="button"
                      onClick={() => setForm(prev => ({ ...prev, outstandingPayment: debtCalc.totalAmount }))}
                      className="underline hover:text-emerald-700 dark:hover:text-emerald-300 ml-2"
                    >
                      Apply रु {debtCalc.totalAmount}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>

          {Number(form.advanceBalance) > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Advance From Date</label>
                <div className="relative border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/50 focus-within:ring-2 focus-within:ring-brand-500 focus-within:bg-white dark:bg-slate-800 transition-colors duration-200  flex">
                  <div className="flex items-center justify-center pl-3 pr-2 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors duration-200">
                    <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  </div>
                  <DatePicker name="advanceStartDate" value={form.advanceStartDate} onChange={handleChange} className="flex-1" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Advance To Date</label>
                <div className="relative border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/50 focus-within:ring-2 focus-within:ring-brand-500 focus-within:bg-white dark:bg-slate-800 transition-colors duration-200  flex">
                  <div className="flex items-center justify-center pl-3 pr-2 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors duration-200">
                    <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  </div>
                  <DatePicker name="advanceEndDate" value={form.advanceEndDate} onChange={handleChange} className="flex-1" />
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 mt-4">
            <input type="checkbox" id="isActive" name="isActive" checked={form.isActive} onChange={handleChange} className="w-4 h-4 text-brand-600 border-gray-300 rounded focus:ring-brand-500" />
            <label htmlFor="isActive" className="text-sm font-medium text-slate-700 dark:text-slate-300">Account Active</label>
          </div>
          {!form.isActive && (
            <div className="mt-3 p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/60">
              <label htmlFor="deactivationReason" className="block text-xs font-semibold text-red-700 dark:text-red-300 mb-1">
                Reason for Leaving / Deactivation Note
              </label>
              <input
                type="text"
                id="deactivationReason"
                name="deactivationReason"
                value={form.deactivationReason}
                onChange={handleChange}
                maxLength={255}
                placeholder="e.g., Shifted to another area, requested service stop..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-red-200 dark:border-red-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-4 flex items-center justify-center py-3 px-4 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-medium text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? <><Loader2 className="animate-spin w-4 h-4 mr-2" /> Saving...</> : 'Save Changes'}
          </button>
        </form>
      </div>

      <SudoModal
        isOpen={sudoConfig.isOpen}
        onClose={() => setSudoConfig({ isOpen: false, error: null })}
        onConfirm={handleSudoConfirm}
        loading={loading}
        error={sudoConfig.error}
        title="Confirm Edit Action"
        message={`Enter master admin password to confirm updates to ${customer?.name}'s account.`}
      />
    </div>
  );
}

// ============================================================================
// CUSTOMER PROFILE SLIDE-OVER
// ============================================================================
function CustomerProfile({ customerId, onClose, onReturnTx }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { settings, formatDate } = useSettings();

  const handlePrintInvoice = async (tx) => {
    // Determine if it's a regular invoice or a return
    const isReturn = tx.isSalesReturn || tx.baseAmount < 0; // fallback logic
    const html = isReturn 
      ? generateSalesReturnHTML(tx, settings, formatDate) 
      : generateInvoiceHTML(tx, settings, formatDate);
      
    const printWindow = window.open('', '_blank');
    printWindow.document.write(html);
    printWindow.document.close();
    
    // Only increment print count AFTER user completes the print dialog
    if (!isReturn) {
      printWindow.onafterprint = async () => {
        try {
          await api.post(`/accounting/income/${tx.id}/print`);
        } catch (err) {
          console.error('Failed to update print count', err);
        }
      };
    }
  };

  const [dateFilter, setDateFilter] = useState('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  useEffect(() => {
    if (!customerId) return;
    setLoading(true);
    setError(null);

    api.get(`/customers/${customerId}`)
      .then((res) => {
        if (res.data.success) setProfile(res.data.data);
      })
      .catch((err) => {
        setError(err.response?.data?.error || 'Failed to load profile.');
      })
      .finally(() => setLoading(false));
  }, [customerId]);

  const filteredTransactions = React.useMemo(() => {
    if (!profile || !profile.transactions) return [];
    
    let filtered = [...profile.transactions];
    const now = new Date();
    
    if (dateFilter === 'all') return filtered;
    
    if (dateFilter === 'custom') {
      if (customStart) {
        const start = new Date(customStart);
        start.setHours(0, 0, 0, 0);
        filtered = filtered.filter(tx => new Date(tx.date) >= start);
      }
      if (customEnd) {
        const end = new Date(customEnd);
        end.setHours(23, 59, 59, 999);
        filtered = filtered.filter(tx => new Date(tx.date) <= end);
      }
      return filtered;
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const filterDate = new Date(startOfToday);

    if (dateFilter === 'today') {
      filtered = filtered.filter(tx => new Date(tx.date) >= filterDate);
    } else if (dateFilter === 'last7') {
      filterDate.setDate(filterDate.getDate() - 7);
      filtered = filtered.filter(tx => new Date(tx.date) >= filterDate);
    } else if (dateFilter === 'last14') {
      filterDate.setDate(filterDate.getDate() - 14);
      filtered = filtered.filter(tx => new Date(tx.date) >= filterDate);
    } else if (dateFilter === 'thisMonth') {
      filterDate.setDate(1);
      filtered = filtered.filter(tx => new Date(tx.date) >= filterDate);
    } else if (dateFilter === 'lastMonth') {
      filterDate.setMonth(filterDate.getMonth() - 1);
      filterDate.setDate(1);
      const endOfLastMonth = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 0, 23, 59, 59, 999);
      filtered = filtered.filter(tx => new Date(tx.date) >= filterDate && new Date(tx.date) <= endOfLastMonth);
    } else if (dateFilter === 'last3Months') {
      filterDate.setMonth(filterDate.getMonth() - 3);
      filterDate.setDate(1);
      filtered = filtered.filter(tx => new Date(tx.date) >= filterDate);
    }
    
    return filtered;
  }, [profile, dateFilter, customStart, customEnd]);

  // ── Export CSV Handler ──
  const handleExportCSV = () => {
    if (!filteredTransactions || filteredTransactions.length === 0) return;

    const headers = ['Transaction ID', 'Method', 'Source', 'Collected By', 'Date', 'VAT Amount (NPR)', 'Amount (NPR)', 'Cleared Debt (NPR)', 'Smart Wallet (NPR)', 'Note'];
    const rows = filteredTransactions.map(tx => [
      tx.id || 'N/A',
      tx.paymentMethod === 'DIGITAL_GATEWAY' ? 'Online (QR)' : tx.paymentMethod === 'CASH' ? 'Cash' : '',
      tx.source === 'FIELD_APP' ? 'Field' : 'Manual',
      tx.staffName || 'Admin',
      formatDate(tx.date),
      tx.vatAmount || '0.00',
      tx.amount,
      tx.clearedDebtAmount || '0.00',
      tx.addedToAdvanceAmount || '0.00',
      tx.note || ''
    ]);

    const csvContent = [
      `Customer Statement for ${profile.name} (${profile.customerId})`,
      `Outstanding Due,रु ${profile.outstandingPayment}`,
      `Smart Wallet Balance,रु ${profile.advanceBalance || 0}`,
      [], // Empty spacer row
      headers.join(','),
      ...rows.map(row => row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Statement_${profile.customerId}_${profile.name.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // ── View/Print Plain HTML Statement Document ──
  const handleViewStatement = () => {
    if (!profile) return;

    let totalPayments = 0;
    let totalVat = 0;
    let totalCharges = 0;

    const printWindow = window.open('', '_blank');
    const txRows = (filteredTransactions || []).map(tx => {
      if (tx.type === 'CHARGE') {
        totalCharges += Number(tx.amount) || 0;
        return `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 12px; font-size: 13px; color: #1e293b;">${formatDate(tx.date)}</td>
            <td style="padding: 12px; font-size: 13px; color: #475569; font-family: monospace;">#${tx.id || 'N/A'}</td>
            <td style="padding: 12px; font-size: 13px; color: #475569;">${tx.description || 'System Billing - Monthly Fee'}</td>
            <td style="padding: 12px; font-size: 13px; color: #64748b;">System</td>
            <td style="padding: 12px; font-size: 13px; font-weight: bold; text-align: right; color: #dc2626;">-रु ${Number(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          </tr>
        `;
      }
      totalPayments += Number(tx.amount) || 0;
      totalVat += Number(tx.vatAmount) || 0;
      return `
        <tr style="border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 12px; font-size: 13px; color: #1e293b;">${formatDate(tx.date)}</td>
          <td style="padding: 12px; font-size: 13px; color: #475569; font-family: monospace;">#${tx.id || 'N/A'}</td>
          <td style="padding: 12px; font-size: 13px; color: #475569;">${tx.paymentMethod === 'DIGITAL_GATEWAY' ? 'Online (QR) · ' : tx.paymentMethod === 'CASH' ? 'Cash · ' : ''}${tx.source === 'FIELD_APP' ? 'Field' : 'Manual'}</td>
          <td style="padding: 12px; font-size: 13px; color: #64748b;">${tx.collectedBy}</td>
          <td style="padding: 12px; text-align: right;">
            <div style="font-size: 11px; color: #64748b; margin-bottom: 2px;">Subtotal: रु ${(Number(tx.amount) - Number(tx.vatAmount)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
            <div style="font-size: 11px; color: #64748b; margin-bottom: 4px;">VAT (13%): रु ${Number(tx.vatAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
            <div style="font-size: 13px; font-weight: bold; color: #16a34a; border-top: 1px dashed #cbd5e1; padding-top: 4px; margin-bottom: 4px;">Total: +रु ${Number(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
            ${Number(tx.clearedDebtAmount) > 0 || Number(tx.addedToAdvanceAmount) > 0 ? `
              <div style="border-top: 1px solid #e2e8f0; padding-top: 4px;">
                ${Number(tx.clearedDebtAmount) > 0 ? `<div style="font-size: 10px; color: #64748b;">To Debt: रु ${Number(tx.clearedDebtAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>` : ''}
                ${Number(tx.addedToAdvanceAmount) > 0 ? `<div style="font-size: 10px; color: #3b82f6;">To Wallet: रु ${Number(tx.addedToAdvanceAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>` : ''}
              </div>
            ` : ''}
          </td>
        </tr>
      `;
    }).join('');

    printWindow.document.write(`
      <html>
        <head>
          <title>Statement_${profile.customerId}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 40px; color: #334155; }
            .header-image { width: 100%; max-height: 160px; object-fit: contain; margin-bottom: 20px; }
            .header { display: flex; justify-content: space-between; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 30px; }
            .meta-box { background: #f8fafc; padding: 16px; border-radius: 8px; margin-bottom: 30px; display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th { background: #f1f5f9; padding: 12px; text-align: left; font-size: 12px; text-transform: uppercase; color: #64748b; font-weight: bold; }
            .footer { margin-top: 50px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 20px; }
            @media print { .no-print { display: none; } body { padding: 0; } }
          </style>
        </head>
        <body>
          <div class="no-print" style="margin-bottom: 20px; display: flex; gap: 10px;">
            <button onclick="window.print()" style="background: #0284c7; color: white; border: none; padding: 10px 20px; font-weight: bold; border-radius: 6px; cursor: pointer;">Print / Download PDF</button>
            <button onclick="window.close()" style="background: #64748b; color: white; border: none; padding: 10px 20px; font-weight: bold; border-radius: 6px; cursor: pointer;">Close</button>
          </div>
          <img src="${invoiceHeaderImg}" alt="Header" class="header-image" />
          <div class="header">
            <div>
              <h1 style="margin: 0; font-size: 24px; color: #0f172a;">ACCOUNT STATEMENT</h1>
              <p style="margin: 4px 0 0 0; font-size: 14px; color: #64748b;">Generated on ${formatDate(new Date().toISOString())}</p>
            </div>
            <div style="text-align: right;">
              <h3 style="margin: 0; color: #1e293b;">${profile.name}</h3>
              <p style="margin: 4px 0 0 0; font-size: 13px; color: #64748b;">ID: ${profile.customerId} · ${profile.assignedArea}</p>
              ${profile.vatNumber ? `<p style="margin: 4px 0 0 0; font-size: 13px; color: #64748b; font-weight: bold;">VAT No: ${profile.vatNumber}</p>` : ''}
            </div>
          </div>
          <div class="meta-box">
            <div>
              <span style="font-size: 12px; color: #64748b; font-weight: bold;">Outstanding Balance</span>
              <h2 style="margin: 4px 0 0 0; color: #dc2626;">रु ${Number(profile.outstandingPayment).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</h2>
              ${Number(profile.outstandingPayment) > 0 && profile.dueStartDate && profile.dueEndDate ? `<p style="margin: 4px 0 0 0; font-size: 11px; color: #64748b;">${formatDate(profile.dueStartDate)} — ${formatDate(profile.dueEndDate)}</p>` : ''}
            </div>
            <div style="text-align: right;">
              <span style="font-size: 12px; color: #64748b; font-weight: bold;">Smart Wallet Balance</span>
              <h2 style="margin: 4px 0 0 0; color: #16a34a;">रु ${Number(profile.advanceBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</h2>
              ${Number(profile.advanceBalance) > 0 && profile.advanceStartDate && profile.advanceEndDate ? `<p style="margin: 4px 0 0 0; font-size: 11px; color: #64748b;">${formatDate(profile.advanceStartDate)} — ${formatDate(profile.advanceEndDate)}</p>` : ''}
            </div>
          </div>
          <h3>Transaction Records</h3>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Transaction ID</th>
                <th>Method & Source</th>
                <th>Collected By</th>
                <th style="text-align: right;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${txRows || '<tr><td colspan="5" style="padding: 20px; text-align: center; color: #94a3b8;">No transactions found.</td></tr>'}
            </tbody>
            ${filteredTransactions.length > 0 ? `
              <tfoot style="background: #f8fafc; border-top: 2px solid #e2e8f0;">
                <tr>
                  <td colspan="4" style="padding: 12px; text-align: right; font-weight: bold; color: #475569;">Total Billed (Charges):</td>
                  <td style="padding: 12px; text-align: right; font-weight: bold; color: #dc2626;">-रु ${totalCharges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                </tr>
                <tr>
                  <td colspan="4" style="padding: 12px; text-align: right; font-weight: bold; color: #475569;">Subtotal (from Payments):</td>
                  <td style="padding: 12px; text-align: right; font-weight: bold; color: #1e293b;">+रु ${(totalPayments - totalVat).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                </tr>
                <tr>
                  <td colspan="4" style="padding: 12px; text-align: right; font-weight: bold; color: #475569;">VAT (13%):</td>
                  <td style="padding: 12px; text-align: right; font-weight: bold; color: #1e293b;">+रु ${totalVat.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                </tr>
                <tr>
                  <td colspan="4" style="padding: 12px; text-align: right; font-weight: bold; color: #0f172a; font-size: 14px;">Total Amount Received:</td>
                  <td style="padding: 12px; text-align: right; font-weight: bold; color: #16a34a; font-size: 14px;">+रु ${totalPayments.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                </tr>
              </tfoot>
            ` : ''}
          </table>
          <div class="footer">
            <p>This is a system-generated financial summary report statement documentation sheet.</p>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  if (!customerId) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white dark:bg-slate-800 transition-colors duration-200 w-full max-w-xl h-full shadow-2xl overflow-y-auto animate-slide-in-right"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 bg-white dark:bg-slate-800 transition-colors duration-200 z-10 flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-700/50">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Customer Profile</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 dark:bg-slate-800/50 transition-colors">
            <X className="w-5 h-5 text-slate-500 dark:text-slate-400" />
          </button>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-brand-500" />
          </div>
        )}

        {error && (
          <div className="m-6 bg-red-50 border-l-4 border-red-500 p-4 rounded-md">
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}

        {profile && (
          <div className="p-6 space-y-6">
            {/* Identity Card */}
            <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-5 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-4 mb-4">
                <div className="w-12 h-12 rounded-full bg-brand-100 flex items-center justify-center text-brand-700 font-bold text-lg">
                  {profile.name?.charAt(0)}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-slate-900 dark:text-white text-lg">{profile.name}</h3>
                    {profile.isActive === false && (
                      <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300 border border-red-200 dark:border-red-800">
                        Inactive
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">{profile.customerId} · {profile.assignedArea}</p>
                </div>
              </div>
              {profile.isActive === false && profile.deactivationReason && (
                <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300">
                  <span className="font-bold">Reason for Leaving: </span>
                  <span>{profile.deactivationReason}</span>
                </div>
              )}
              <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-200 dark:border-slate-700 pt-5">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Phone</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{profile.phone || 'N/A'}</p>
                </div>
                {profile.vatNumber && (
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">VAT Number</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{profile.vatNumber}</p>
                </div>
                )}
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Monthly Fee (Original)</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">रु {Number(profile.monthlyFee || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                </div>
                {(() => {
                  const isBS = settings?.calendarType !== 'AD';
                  const isPaidThisYear = isBonusPaidInCurrentYear(profile.festivalBonusPaidAt, isBS);
                  const hasBonusRate = profile.festivalBonus && Number(profile.festivalBonus) > 0;
                  if (!hasBonusRate && !isPaidThisYear) return null;
                  const displayAmount = isPaidThisYear && Number(profile.festivalBonusPaidAmount) > 0
                    ? Number(profile.festivalBonusPaidAmount)
                    : Number(profile.festivalBonus || 0);
                  return (
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Festival Bonus</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                          रु {displayAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </p>
                        {isPaidThisYear ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                            <CheckCircle2 className="w-3 h-3" /> PAID
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                            UNPAID
                          </span>
                        )}
                      </div>
                      {isPaidThisYear && profile.festivalBonusPaidAt && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5 font-medium">
                          Paid on {formatDate(profile.festivalBonusPaidAt)}{profile.festivalBonusReceiptId ? ` (REC-${profile.festivalBonusReceiptId})` : ''}
                        </p>
                      )}
                    </div>
                  );
                })()}
                {profile.increasedFee && Number(profile.increasedFee) > 0 && (
                <div>
                  <p className="text-xs text-brand-600 dark:text-brand-400 uppercase tracking-wider mb-1">Active Fee (Increased)</p>
                  <p className="text-sm font-bold text-brand-700 dark:text-brand-300">रु {Number(profile.increasedFee).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                </div>
                )}
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Billing Cycle</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{profile.billingCycleDay ? `Day ${profile.billingCycleDay}` : 'Global Default'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Registered</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{formatDate(profile.createdAt)}</p>
                </div>
                {profile.lastBilledDate && (
                  <div className="col-span-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Last Billed On</p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{formatDate(profile.lastBilledDate)}</p>
                  </div>
                )}
              </div>

              {Number(profile.outstandingPayment) > 0 && (profile.debtStartDate || profile.dueStartDate || profile.dueEndDate) && (
                <div className="mt-4 bg-amber-50 rounded-lg p-4 border border-amber-200 flex flex-col gap-2">
                  <div className="flex items-center gap-2 mb-1">
                    <AlertCircle className="w-4 h-4 text-amber-600" />
                    <p className="text-sm font-bold text-amber-800">Debt Information</p>
                  </div>
                  {profile.debtStartDate && (
                     <p className="text-xs text-amber-700 font-medium"><span className="text-amber-900/60 mr-1">Started On:</span> {formatDate(profile.debtStartDate)}</p>
                  )}
                  {(profile.dueStartDate || profile.dueEndDate) && (
                     <p className="text-xs text-amber-700 font-medium"><span className="text-amber-900/60 mr-1">Historical Period:</span> {profile.dueStartDate ? formatDate(profile.dueStartDate) : 'N/A'} — {profile.dueEndDate ? formatDate(profile.dueEndDate) : 'N/A'}</p>
                  )}
                </div>
              )}
            </div>

            {/* Balance Cards */}
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Outstanding Due</p>
                <p className={`text-2xl font-bold ${Number(profile.outstandingPayment) > 0 ? 'text-red-600' : 'text-slate-400 dark:text-slate-500'}`}>
                  रु {Number(profile.outstandingPayment).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </p>
                {Number(profile.outstandingPayment) > 0 && (profile.dueStartDate || profile.dueEndDate) && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
                    ({profile.dueStartDate ? formatDate(profile.dueStartDate, { month: 'short', year: 'numeric' }) : 'N/A'} — {profile.dueEndDate ? formatDate(profile.dueEndDate, { month: 'short', year: 'numeric' }) : 'N/A'})
                  </p>
                )}
              </div>
              <div className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-xl p-4 border border-slate-200 dark:border-slate-700">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Smart Wallet</p>
                <p className={`text-2xl font-bold ${Number(profile.advanceBalance) > 0 ? 'text-green-600' : 'text-slate-400 dark:text-slate-500'}`}>
                  रु {Number(profile.advanceBalance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </p>
                {Number(profile.advanceBalance) > 0 && (profile.advanceStartDate || profile.advanceEndDate) && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
                    ({profile.advanceStartDate ? formatDate(profile.advanceStartDate) : 'N/A'} — {profile.advanceEndDate ? formatDate(profile.advanceEndDate) : 'N/A'})
                  </p>
                )}
              </div>
            </div>

            {/* Transaction History (The Ledger Container) */}
            <div className="space-y-4">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-700/50">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white uppercase tracking-wider flex items-center shrink-0">
                  <Clock className="w-4 h-4 mr-2 text-emerald-500" />
                  Transaction History ({filteredTransactions.length || 0})
                </h4>

                <div className="flex flex-wrap items-center gap-3 bg-slate-50 dark:bg-slate-900/50 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center bg-white dark:bg-slate-800 transition-colors duration-200 border border-slate-200 dark:border-slate-700 rounded-lg   shadow-sm hover:border-emerald-300 transition-colors">
                    <div className="pl-3 pr-2 text-slate-400 dark:text-slate-500">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <select
                      value={dateFilter}
                      onChange={(e) => setDateFilter(e.target.value)}
                      className="text-xs bg-transparent py-2 pr-3 font-semibold text-slate-700 dark:text-slate-300 outline-none cursor-pointer hover:text-emerald-600 transition-colors"
                    >
                      <option value="all" className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white">All Time</option>
                      <option value="today" className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white">Today</option>
                      <option value="last7" className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white">Last 7 Days</option>
                      <option value="last14" className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white">Last 14 Days</option>
                      <option value="thisMonth" className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white">This Month</option>
                      <option value="lastMonth" className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white">Last Month</option>
                      <option value="last3Months" className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white">Last 3 Months</option>
                      <option value="custom" className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white">Custom Range</option>
                    </select>
                  </div>

                  {dateFilter === 'custom' && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-white dark:bg-slate-800 transition-colors duration-200 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 shadow-sm hover:border-emerald-300 transition-colors">
                      <input 
                        type="date" 
                        value={customStart} 
                        onChange={(e) => setCustomStart(e.target.value)}
                        className="text-xs font-medium text-slate-600 dark:text-slate-400 bg-transparent outline-none p-1 cursor-pointer"
                      />
                      <ArrowRight className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                      <input 
                        type="date" 
                        value={customEnd} 
                        onChange={(e) => setCustomEnd(e.target.value)}
                        className="text-xs font-medium text-slate-600 dark:text-slate-400 bg-transparent outline-none p-1 cursor-pointer"
                      />
                    </div>
                  )}

                  {/* Statements Action Buttons Trigger Toolbar */}
                  {filteredTransactions.length > 0 && (
                    <div className="flex items-center gap-2 border-l border-slate-200 dark:border-slate-700 pl-3 ml-1">
                      <button
                        onClick={handleViewStatement}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-800 transition-colors duration-200 hover:bg-slate-100 dark:hover:bg-slate-700 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold transition-all shadow-sm border border-slate-200 dark:border-slate-700 active:scale-95"
                        title="Print PDF Statement"
                      >
                        <FileText className="w-4 h-4 text-sky-500" />
                        <span className="hidden sm:inline">Statement</span>
                      </button>
                      <button
                        onClick={handleExportCSV}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg text-xs font-bold transition-all shadow-sm active:scale-95"
                        title="Export CSV"
                      >
                        <Download className="w-4 h-4" />
                        <span className="hidden sm:inline">CSV</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {(!filteredTransactions || filteredTransactions.length === 0) ? (
                <div className="text-center py-8 text-slate-400 dark:text-slate-500 text-sm bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-dashed border-slate-300 dark:border-slate-600">
                  No transactions recorded for this period.
                </div>
              ) : (
                <ul className="space-y-2">
                  {filteredTransactions.map((tx) => {
                    if (tx.type === 'CHARGE') {
                      const periodLabel = getBillingPeriodLabel(tx.date, settings?.calendarType !== 'AD');
                      return (
                        <li key={`${tx.type}-${tx.id}`} className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-4 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:border-slate-600 transition-colors">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <div className="p-2 rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5">
                                <FileText className="w-4 h-4" />
                              </div>
                              <div>
                                <p className="text-sm font-medium text-slate-900 dark:text-white">
                                  System Billing
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                                  Billed On: {formatDate(tx.date)}
                                </p>
                                {periodLabel && (
                                  <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                                    Period: {periodLabel}
                                  </p>
                                )}
                                {tx.description && (
                                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed break-words">
                                    {tx.description}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-sm font-bold text-orange-600">
                                -रु {Number(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </p>
                            </div>
                          </div>
                        </li>
                      );
                    }

                    return (
                      <li key={`${tx.type}-${tx.id}`} className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-4 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:border-slate-600 transition-colors">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="p-2 rounded-full bg-green-100 text-green-600">
                              <TrendingUp className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-medium text-slate-900 dark:text-white">
                                  {tx.paymentMethod === 'DIGITAL_GATEWAY' ? 'Online (QR) · ' : tx.paymentMethod === 'CASH' ? 'Cash · ' : ''}{tx.source === 'FIELD_APP' ? 'Field' : 'Manual'}
                                </p>
                                {(tx.categoryName === 'Festival Bonus Fee' || Number(tx.bonusAmount || 0) > 0) && (
                                  <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                                    {Number(tx.bonusAmount || 0) > 0 && tx.categoryName !== 'Festival Bonus Fee'
                                      ? `INCL. BONUS: रु ${Number(tx.bonusAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                                      : 'FESTIVAL BONUS'}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center">
                                  <User className="w-3 h-3 mr-1" /> {tx.collectedBy}
                                </span>
                                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                                  {formatDate(tx.date)}
                                </p>
                              </div>
                              {(tx.paymentForStartDate || tx.paymentForEndDate) && (
                                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mt-1">
                                  Period: {tx.paymentForStartDate ? formatDate(tx.paymentForStartDate) : 'N/A'} — {tx.paymentForEndDate ? formatDate(tx.paymentForEndDate) : 'N/A'}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-bold text-green-600">
                              +रु {Number(tx.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </p>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                              VAT: रु {Number(tx.vatAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </p>
                            {(Number(tx.clearedDebtAmount) > 0 || Number(tx.addedToAdvanceAmount) > 0) && (
                              <div className="mt-1 pt-1 border-t border-slate-200 dark:border-slate-700/50 flex flex-col gap-0.5">
                                {Number(tx.clearedDebtAmount) > 0 && (
                                  <p className="text-[10px] text-slate-500 font-medium">To Debt: रु {Number(tx.clearedDebtAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                                )}
                                {Number(tx.addedToAdvanceAmount) > 0 && (
                                  <p className="text-[10px] text-blue-500 font-medium">To Wallet: रु {Number(tx.addedToAdvanceAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                                )}
                              </div>
                            )}

                            {/* Return Button */}
                            {!tx.isSalesReturn && !profile.incomeEntries?.some(t => t.returnRefId === tx.id) && Number(tx.amount) > 0 && (
                              <button 
                                onClick={() => onReturnTx(tx.id)}
                                className="mt-2 text-[10px] font-medium text-red-500 hover:text-red-700 transition-colors uppercase bg-red-50 hover:bg-red-100 px-2 py-1 rounded w-full text-center"
                              >
                                Void Invoice
                              </button>
                            )}
                            <button
                              onClick={() => handlePrintInvoice(tx)}
                              className="text-xs text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                            >
                              Print {tx.printCount > 0 && !tx.isSalesReturn ? `(${tx.printCount})` : ''}
                            </button>
                          </div>
                        </div>
                        {tx.note && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 italic border-t border-slate-200 dark:border-slate-700 pt-2">{tx.note}</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// MAIN CUSTOMERS PAGE
// ============================================================================
export default function Customers() {
  const [customers, setCustomers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, totalCount: 0, totalPages: 0 });
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('active'); // 'active' | 'inactive' | 'all'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Modal / Slide-over state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);

  // Sudo Password Reset State
  const [sudoConfig, setSudoConfig] = useState({ isOpen: false, customerId: null });
  const [sudoLoading, setSudoLoading] = useState(false);
  const [sudoError, setSudoError] = useState(null);
  const [successToast, setSuccessToast] = useState(null);

  // Sales Return State
  const [returnTx, setReturnTx] = useState({ isOpen: false, txId: null, reason: '' });
  const [returnLoading, setReturnLoading] = useState(false);

  const fetchCustomers = useCallback(async (page = 1, search = '', status = 'active') => {
    setLoading(true);
    setError(null);
    try {
      const params = { page, limit: pagination.limit, status };
      if (search) params.search = search;

      const res = await api.get('/customers', { params });
      if (res.data.success) {
        setCustomers(res.data.data);
        setPagination(res.data.pagination);
      }
    } catch (err) {
      setError('Failed to load customer roster.');
    } finally {
      setLoading(false);
    }
  }, [pagination.limit]);

  const handleSalesReturn = async () => {
    if (!returnTx.txId || !returnTx.reason.trim()) return;
    setReturnLoading(true);
    try {
      const res = await api.post(`/accounting/income/${returnTx.txId}/return`, {
        reason: returnTx.reason
      });
      if (res.data?.success) {
        setSuccessToast('Sales Return processed successfully. Original invoice reversed.');
        setReturnTx({ isOpen: false, txId: null, reason: '' });
        // Refresh data
        if (selectedCustomerId) {
          fetchCustomers(pagination.page, searchQuery, statusFilter);
          // Normally we'd also refresh the active customer profile here, but closing the modal and re-opening is fine
          // Or we can just let them know it succeeded.
        }
      }
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to process Sales Return.');
    } finally {
      setReturnLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers(1, searchQuery, statusFilter);
  }, [searchQuery, statusFilter, fetchCustomers]);

  const handlePageChange = (newPage) => {
    fetchCustomers(newPage, searchQuery, statusFilter);
  };

  const handleAddSuccess = (newCustomer) => {
    if (statusFilter === 'inactive') {
      setStatusFilter('active');
    } else {
      setCustomers((prev) => [newCustomer, ...prev]);
      setPagination((prev) => ({ ...prev, totalCount: prev.totalCount + 1 }));
    }
  };

  const handleEditSuccess = (updatedCustomer) => {
    fetchCustomers(pagination.page, searchQuery, statusFilter);
    setSuccessToast('Customer updated successfully');
  };

  // ── Reset Password Handler ──
  const handleResetPasswordConfirm = async (sudoPassword) => {
    try {
      setSudoError('');
      const res = await api.post(`/customers/${sudoConfig.customerId}/reset-password`, { sudoPassword });
      if (res.data.success) {
        setSuccessToast(`Temporary Password: ${res.data.data.newPassword}`);
        setSudoConfig({ isOpen: false, customerId: null });
      }
    } catch (err) {
      setSudoError(err.response?.data?.error || 'Password reset failed.');
    } finally {
      setSudoLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Customer Management</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">{pagination.totalCount.toLocaleString()} registered customers</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg font-medium text-sm transition-colors shadow-sm"
        >
          <Plus className="w-4 h-4 mr-2" />
          Add New Customer
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-800 transition-colors duration-200 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center gap-4">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            placeholder="Search by ID, Name or Phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-lg py-2.5 pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-colors"
          />
        </div>
        <div className="flex items-center justify-between lg:justify-end gap-3">
          <div className="inline-flex items-center bg-slate-100 dark:bg-slate-900/70 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
            {[
              { key: 'active', label: 'Active' },
              { key: 'inactive', label: 'Inactive' },
              { key: 'all', label: 'All' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  statusFilter === tab.key
                    ? tab.key === 'inactive'
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-800 text-brand-600 dark:text-brand-400 shadow-sm font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="text-xs text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
            Page {pagination.page} of {pagination.totalPages || 1}
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-md flex items-start">
          <AlertCircle className="w-5 h-5 text-red-500 mr-3 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {/* Data Table */}
      <div className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm  ">
        <div className="overflow-x-auto w-full">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700">
                <th className="px-6 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Customer ID</th>
                <th className="px-6 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Name</th>
                <th className="px-6 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Area</th>
                <th className="px-6 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Phone</th>
                <th className="px-6 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Outstanding Due</th>
                <th className="px-6 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-right">Smart Wallet</th>
                <th className="px-6 py-3.5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="text-center py-16">
                    <Loader2 className="w-6 h-6 animate-spin text-brand-500 mx-auto mb-2" />
                    <p className="text-slate-400 dark:text-slate-500 text-sm">Loading customers...</p>
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-16">
                    <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-slate-400 dark:text-slate-500 text-sm">No customers found.</p>
                  </td>
                </tr>
              ) : (
                customers.map((c) => {
                  const outstanding = Number(c.outstandingPayment);
                  const advance = Number(c.advanceBalance);
                  return (
                    <tr key={c.customerId} className={`hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors ${c.isActive === false ? 'bg-red-50/40 dark:bg-red-950/10' : 'dark:bg-slate-900/50'}`}>
                      <td className="px-6 py-4 font-mono text-xs text-slate-600 dark:text-slate-400">{c.customerId}</td>
                      <td className="px-6 py-4 font-medium text-slate-900 dark:text-white">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span>{c.name}</span>
                          {c.isActive === false && (
                            <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300 border border-red-200 dark:border-red-800">
                              Inactive
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-slate-600 dark:text-slate-400">{c.assignedArea}</td>
                      <td className="px-6 py-4 text-slate-600 dark:text-slate-400">{c.phone || <span className="text-slate-300 italic">—</span>}</td>
                      <td className={`px-6 py-4 text-right font-semibold ${outstanding > 0 ? 'text-red-600' : 'text-slate-400 dark:text-slate-500'}`}>
                        रु {outstanding.toLocaleString('en-IN', { minimumFractionDigits: 2 })}

                      </td>
                      <td className={`px-6 py-4 text-right font-semibold ${advance > 0 ? 'text-green-600' : 'text-slate-400 dark:text-slate-500'}`}>
                        रु {advance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => setSelectedCustomerId(c.customerId)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-600 bg-brand-50 dark:bg-brand-900/20 hover:bg-brand-100 rounded-lg border border-brand-200 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>
                          <button
                            onClick={() => { setEditingCustomer(c); setShowEditModal(true); }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-colors"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => setSudoConfig({ isOpen: true, customerId: c.customerId })}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 transition-colors"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Reset Password
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-700/50 bg-slate-50 dark:bg-slate-900/50">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Showing {((pagination.page - 1) * pagination.limit) + 1}–{Math.min(pagination.page * pagination.limit, pagination.totalCount)} of {pagination.totalCount}
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handlePageChange(pagination.page - 1)}
                disabled={pagination.page <= 1}
                className="p-2 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 dark:bg-slate-800/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-4 h-4 text-slate-600 dark:text-slate-400" />
              </button>
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300 px-2">{pagination.page}</span>
              <button
                onClick={() => handlePageChange(pagination.page + 1)}
                disabled={pagination.page >= pagination.totalPages}
                className="p-2 rounded-lg border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 dark:bg-slate-800/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight className="w-4 h-4 text-slate-600 dark:text-slate-400" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add Customer Modal */}
      <AddCustomerModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSuccess={handleAddSuccess}
      />

      {/* Edit Customer Modal */}
      <EditCustomerModal
        isOpen={showEditModal}
        onClose={() => { setShowEditModal(false); setEditingCustomer(null); }}
        customer={editingCustomer}
        onSuccess={handleEditSuccess}
      />

      {/* Customer Profile Slide-Over */}
      <CustomerProfile
        customerId={selectedCustomerId}
        onClose={() => setSelectedCustomerId(null)}
        onReturnTx={(txId) => setReturnTx({ isOpen: true, txId, reason: '' })}
      />

      {sudoConfig.isOpen && (
        <SudoModal 
          isOpen={sudoConfig.isOpen} 
          onClose={() => setSudoConfig({ isOpen: false, customerId: null })}
          onConfirm={handleResetPasswordConfirm} 
          loading={sudoLoading}
          error={sudoError}
          title="Reset Customer Password" 
          message="Enter master admin password to generate a temporary password for this customer." 
        />
      )}

      {successToast && (
        <div className="fixed bottom-4 right-4 bg-emerald-500 text-white px-6 py-4 rounded-xl shadow-2xl font-bold z-50 flex items-center gap-3">
          <CheckCircle2 className="w-6 h-6" />
          {successToast}
          <button onClick={() => setSuccessToast(null)} className="p-1 hover:bg-emerald-600 rounded-lg ml-2"><X className="w-5 h-5"/></button>
        </div>
      )}

      {returnTx.isOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="p-6 border-b border-slate-100 dark:border-slate-700">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center">
                <AlertCircle className="w-6 h-6 text-red-500 mr-2" />
                Void Invoice (Sales Return)
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                You are about to issue a Sales Return. This will reverse the transaction and restore the customer's previous balances. This action is immutable.
              </p>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Reason for Cancellation
                </label>
                <textarea
                  value={returnTx.reason}
                  onChange={(e) => setReturnTx(prev => ({ ...prev, reason: e.target.value }))}
                  className="w-full bg-slate-50 dark:bg-slate-900/50 border border-slate-300 dark:border-slate-600 rounded-lg p-3 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500"
                  rows="3"
                  placeholder="e.g. Duplicate entry, Incorrect amount..."
                />
              </div>
            </div>
            <div className="p-6 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-700 flex justify-end gap-3">
              <button
                onClick={() => setReturnTx({ isOpen: false, txId: null, reason: '' })}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white transition-colors"
                disabled={returnLoading}
              >
                Cancel
              </button>
              <button
                onClick={handleSalesReturn}
                disabled={!returnTx.reason.trim() || returnLoading}
                className="px-6 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold transition-colors shadow-sm disabled:opacity-50 flex items-center"
              >
                {returnLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Confirm Void
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}