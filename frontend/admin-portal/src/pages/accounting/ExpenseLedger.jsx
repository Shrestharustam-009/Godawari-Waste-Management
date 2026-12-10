import React, { useState, useEffect, useCallback, useMemo } from 'react';
import api from '../../api/axios';
import { useSettings } from '../../context/SettingsContext';
import { TrendingDown, Loader2, Plus, Tag, Search, Download, Trash2, Filter, RotateCcw, Printer } from 'lucide-react';
import DatePicker from '../../components/DatePicker';
import { matchesBilingualQuery } from '../../lib/nepaliSearch';
import { generateExpenseRegisterHTML } from '../../lib/printTemplates';

const formatCurrency = (val) => {
  return Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

function AddCategoryModal({ isOpen, onClose, onSuccess, type }) {
  const [form, setForm] = useState({ name: '', description: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const res = await api.post('/accounting/categories', {
        name: form.name,
        description: form.description,
        type,
      });
      if (res.data?.success) {
        setForm({ name: '', description: '' });
        onSuccess();
        onClose();
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add category');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;
  const inputClass = 'w-full bg-white dark:bg-slate-800 transition-colors duration-200 border border-slate-300 dark:border-slate-600 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-500';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-xl shadow-xl w-full max-w-lg flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="p-6 border-b border-slate-100 dark:border-slate-700/50">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center">
            <Tag className="w-5 h-5 mr-2 text-red-600" /> Add Main Category
          </h2>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && <div className="text-red-600 text-sm bg-red-50 p-3 rounded-lg">{error}</div>}
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Category Name</label>
            <input type="text" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inputClass} placeholder="e.g. Office Supplies" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Description (Optional)</label>
            <textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className={inputClass} rows={2}></textarea>
          </div>
          <div className="pt-4 flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 transition-colors duration-200 border hover:bg-slate-50 dark:hover:bg-slate-700/50 dark:bg-slate-900/50 rounded-xl">Cancel</button>
            <button type="submit" disabled={loading} className="px-5 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl disabled:opacity-50">
              {loading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function LogExpenseModal({ isOpen, onClose, onSuccess, categories }) {
  const [form, setForm] = useState({
    amount: '',
    categoryId: '',
    subCategory: '',
    companyName: '',
    billNo: '',
    companyVat: '',
    transactionDate: new Date().toISOString().split('T')[0],
    notes: '',
    includeVat: true,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const amtNum = Number(form.amount || 0);
  const previewBase = form.includeVat ? Math.round((amtNum / 1.13) * 100) / 100 : amtNum;
  const previewVat = form.includeVat ? Math.round((amtNum - previewBase) * 100) / 100 : 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const payload = {
        amount: Number(form.amount),
        categoryId: Number(form.categoryId),
        subCategory: form.subCategory,
        companyName: form.companyName,
        billNo: form.billNo,
        companyVat: form.companyVat,
        date: new Date(form.transactionDate).toISOString(),
        notes: form.notes,
        includeVat: form.includeVat,
      };

      const res = await api.post('/accounting/expense', payload);
      if (res.data?.success) {
        setForm({ amount: '', categoryId: '', subCategory: '', companyName: '', billNo: '', companyVat: '', transactionDate: new Date().toISOString().split('T')[0], notes: '', includeVat: true });
        onSuccess();
        onClose();
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to log expense');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;
  const inputClass = 'w-full bg-white dark:bg-slate-800 transition-colors duration-200 border border-slate-300 dark:border-slate-600 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-500';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-xl shadow-xl w-full max-w-2xl flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="p-6 border-b border-red-100 bg-red-50">
          <h2 className="text-xl font-bold text-red-900 flex items-center"><TrendingDown className="w-5 h-5 mr-2 text-red-600" /> Log Operational Expense</h2>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4 bg-slate-50 dark:bg-slate-900/50">
          {error && <div className="text-red-600 text-sm bg-red-50 p-3 rounded-lg">{error}</div>}
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Total Amount (रु)</label>
            <input type="number" step="0.01" required value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} className={inputClass} />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.includeVat}
                  onChange={(e) => setForm({ ...form, includeVat: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-red-600 focus:ring-red-500"
                />
                Includes 13% VAT
              </label>
              {amtNum > 0 && (
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Base: <span className="text-slate-900 dark:text-white">रु {formatCurrency(previewBase)}</span> · VAT (13%): <span className="text-emerald-600">रु {formatCurrency(previewVat)}</span>
                </span>
              )}
            </div>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Main Category</label>
            <select required value={form.categoryId} onChange={e => setForm({ ...form, categoryId: e.target.value })} className={inputClass}>
              <option value="">Select Category</option>
              {Array.isArray(categories?.expense) && categories.expense.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Sub-Category (Optional)</label>
            <input type="text" value={form.subCategory} onChange={e => setForm({ ...form, subCategory: e.target.value })} className={inputClass} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Company Name</label>
              <input type="text" value={form.companyName} onChange={e => setForm({ ...form, companyName: e.target.value })} className={inputClass} placeholder="Vendor / Company" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Bill No</label>
              <input type="text" value={form.billNo} onChange={e => setForm({ ...form, billNo: e.target.value })} className={inputClass} placeholder="e.g. INV-102" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Company VAT / PAN</label>
              <input type="text" value={form.companyVat} onChange={e => setForm({ ...form, companyVat: e.target.value })} className={inputClass} placeholder="e.g. 606698005" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Transaction Date</label>
            <div className="h-[42px] border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900/50 focus-within:ring-2 focus-within:ring-brand-500 focus-within:bg-white dark:bg-slate-800 transition-colors duration-200">
              <DatePicker required name="transactionDate" value={form.transactionDate} onChange={e => setForm({ ...form, transactionDate: e.target.value })} className="h-full" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Notes</label>
            <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className={inputClass} rows={2}></textarea>
          </div>
          <div className="pt-4 flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 transition-colors duration-200 border hover:bg-slate-100 dark:hover:bg-slate-700 dark:bg-slate-800/50 rounded-xl">Cancel</button>
            <button type="submit" disabled={loading} className="px-5 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl disabled:opacity-50">
              {loading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ExpenseLedger() {
  const [dateRange, setDateRange] = useState({
    startDate: new Date(new Date().setDate(1)).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0],
  });
  const [entries, setEntries] = useState([]);
  const [categories, setCategories] = useState({ expense: [] });
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Delete Confirmation State
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  const { settings, formatDate } = useSettings();

  const fetchStatements = useCallback(async () => {
    setLoading(true);
    try {
      const payload = {
        startDate: new Date(dateRange.startDate).toISOString(),
        endDate: new Date(dateRange.endDate + 'T23:59:59.999Z').toISOString(),
      };
      const res = await api.get('/accounting/statements', { params: payload });
      if (res.data?.success) {
        setEntries(res.data.data.expenseEntries || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [dateRange]);

  const fetchCategories = async () => {
    try {
      const res = await api.get('/accounting/categories');
      if (res.data?.success) {
        setCategories({ expense: res.data.data.expense || [] });
      }
    } catch (err) {}
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  useEffect(() => {
    fetchStatements();
  }, [fetchStatements]);

  const handleDeleteExpense = async () => {
    if (!deleteTarget?.id) return;
    setDeleteLoading(true);
    try {
      const res = await api.delete(`/accounting/expense/${deleteTarget.id}`);
      if (res.data?.success) {
        setToastMessage({ type: 'success', text: 'Expense entry deleted successfully.' });
        setDeleteTarget(null);
        fetchStatements();
        setTimeout(() => setToastMessage(null), 4000);
      }
    } catch (err) {
      setToastMessage({ type: 'error', text: err.response?.data?.error || 'Failed to delete expense.' });
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleResetFilter = () => {
    setSearchQuery('');
    setCategoryFilter('ALL');
    setDateRange({
      startDate: new Date(new Date().setDate(1)).toISOString().split('T')[0],
      endDate: new Date().toISOString().split('T')[0],
    });
  };

  const filteredEntries = useMemo(() => {
    return entries.filter(tx => {
      if (tx.vehicleId) return false;
      const matchCat = categoryFilter === 'ALL' ? true : String(tx.expenseCategoryId) === String(categoryFilter) || tx.categoryName === categoryFilter;
      if (!matchCat) return false;
      const q = searchQuery.trim();
      if (!q) return true;
      return matchesBilingualQuery(
        [tx.categoryName, tx.subCategory, tx.companyName, tx.billNo, tx.companyVat, formatDate(tx.date), tx.note],
        q
      );
    });
  }, [entries, categoryFilter, searchQuery, formatDate]);

  const summaryTotals = useMemo(() => {
    return filteredEntries.reduce(
      (acc, tx) => {
        const gross = Number(tx.amount || 0);
        const base = tx.baseAmount !== undefined ? Number(tx.baseAmount) : Math.round((gross / 1.13) * 100) / 100;
        const vat = tx.inputVat !== undefined ? Number(tx.inputVat) : Math.round((gross - base) * 100) / 100;
        acc.totalAmount += gross;
        acc.totalBase += base;
        acc.totalVat += vat;
        acc.count += 1;
        return acc;
      },
      { totalAmount: 0, totalBase: 0, totalVat: 0, count: 0 }
    );
  }, [filteredEntries]);

  const exportCSV = () => {
    const headers = ['S.N.', 'Date', 'Bill No', 'Company Name', 'Company VAT', 'Main Category', 'Sub-Category', 'Base Amount (NPR)', 'VAT 13% (NPR)', 'Total Amount (NPR)', 'Notes'];
    const rows = filteredEntries.map((tx, idx) => {
      const gross = Number(tx.amount || 0);
      const base = tx.baseAmount !== undefined ? Number(tx.baseAmount) : Math.round((gross / 1.13) * 100) / 100;
      const vat = tx.inputVat !== undefined ? Number(tx.inputVat) : Math.round((gross - base) * 100) / 100;
      return [
        idx + 1,
        formatDate(tx.date),
        `"${(tx.billNo || '-').replace(/"/g, '""')}"`,
        `"${(tx.companyName || '-').replace(/"/g, '""')}"`,
        `"${(tx.companyVat || '-').replace(/"/g, '""')}"`,
        `"${(tx.categoryName || '').replace(/"/g, '""')}"`,
        `"${(tx.subCategory || '-').replace(/"/g, '""')}"`,
        base.toFixed(2),
        vat.toFixed(2),
        gross.toFixed(2),
        `"${(tx.note || '').replace(/"/g, '""')}"`,
      ];
    });
    rows.push([
      '"Total"',
      '',
      '',
      '',
      '',
      '',
      '',
      summaryTotals.totalBase.toFixed(2),
      summaryTotals.totalVat.toFixed(2),
      summaryTotals.totalAmount.toFixed(2),
      '',
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Expense_Ledger_${dateRange.startDate}_to_${dateRange.endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintRegister = () => {
    const html = generateExpenseRegisterHTML({
      records: filteredEntries,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      settings,
      formatDate,
      totalAmount: summaryTotals.totalAmount,
      totalBase: summaryTotals.totalBase,
      totalVat: summaryTotals.totalVat,
    });

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      return;
    }

    // Fallback to hidden iframe if browser popup blocker blocks window.open
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 2000);
      }, 250);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Standard Expense Ledger</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">Strict logging of operational expenses (excluding Fleet and Salary).</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handlePrintRegister}
            disabled={loading || filteredEntries.length === 0}
            className="inline-flex items-center px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-semibold text-sm shadow-sm disabled:opacity-50 transition-all"
          >
            <Printer className="w-4 h-4 mr-1.5" /> Print
          </button>
          <button
            type="button"
            onClick={exportCSV}
            disabled={loading || filteredEntries.length === 0}
            className="inline-flex items-center px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-semibold text-sm shadow-sm disabled:opacity-50 transition-all"
          >
            <Download className="w-4 h-4 mr-1.5" /> Export CSV
          </button>
          <button onClick={() => setShowCategoryModal(true)} className="inline-flex items-center px-4 py-2 bg-white dark:bg-slate-800 transition-colors duration-200 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/50 text-slate-700 dark:text-slate-300 rounded-lg font-semibold text-sm shadow-sm">
            <Plus className="w-4 h-4 mr-2" /> Add Category
          </button>
          <button onClick={() => setShowModal(true)} className="inline-flex items-center px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold text-sm shadow-sm transition-all">
            <Plus className="w-4 h-4 mr-2" /> Log Expense
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700">
        <div className="p-4 border-b border-slate-100 dark:border-slate-700/50 flex flex-col gap-4 bg-slate-50 dark:bg-slate-900/50">
          {/* Top Filter Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase mb-1">
                Search Expense
              </label>
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search category, note..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500 outline-none h-[38px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase mb-1">
                Category
              </label>
              <select
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500 outline-none h-[38px]"
              >
                <option value="ALL">All Categories</option>
                {Array.isArray(categories?.expense) && categories.expense.map(c => (
                  <option key={c.id} value={String(c.id)}>{c.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase mb-1">
                From Date
              </label>
              <div className="border border-slate-300 dark:border-slate-600 rounded-lg h-[38px] bg-white dark:bg-slate-900 flex items-center px-2.5 shadow-sm">
                <DatePicker name="startDate" value={dateRange.startDate} onChange={e => setDateRange({ ...dateRange, startDate: e.target.value })} className="h-full w-full text-sm outline-none" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase mb-1">
                To Date
              </label>
              <div className="border border-slate-300 dark:border-slate-600 rounded-lg h-[38px] bg-white dark:bg-slate-900 flex items-center px-2.5 shadow-sm">
                <DatePicker name="endDate" value={dateRange.endDate} onChange={e => setDateRange({ ...dateRange, endDate: e.target.value })} className="h-full w-full text-sm outline-none" />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchStatements}
                className="flex-1 flex items-center justify-center px-3 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg text-sm font-semibold hover:bg-slate-800 dark:hover:bg-slate-200 transition shadow-sm h-[38px]"
              >
                <Filter className="w-3.5 h-3.5 mr-1" /> Filter
              </button>
              <button
                type="button"
                onClick={handleResetFilter}
                className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-300 dark:border-slate-600 rounded-lg h-[38px] flex items-center justify-center bg-white dark:bg-slate-800"
                title="Reset Filters"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Period Spend Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-700/60">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Period Spend Summary:
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                {summaryTotals.count} {summaryTotals.count === 1 ? 'Entry' : 'Entries'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 mr-1.5">Base:</span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">रु {formatCurrency(summaryTotals.totalBase)}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 mr-1.5">VAT (13%):</span>
                <span className="font-semibold text-emerald-600">रु {formatCurrency(summaryTotals.totalVat)}</span>
              </div>
              <div className="bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 px-3 py-1 rounded-lg">
                <span className="text-rose-700 dark:text-rose-300 font-semibold mr-1.5">Total Spent:</span>
                <span className="font-extrabold text-rose-700 dark:text-rose-300 text-sm">रु {formatCurrency(summaryTotals.totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center"><Loader2 className="w-8 h-8 animate-spin text-brand-500 mx-auto" /></div>
        ) : (
          <div className="overflow-x-auto w-full">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/50 text-xs uppercase text-slate-500 dark:text-slate-400 font-bold tracking-wider border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-5 py-4">Date</th>
                  <th className="px-5 py-4">Bill No</th>
                  <th className="px-5 py-4">Company / VAT</th>
                  <th className="px-5 py-4">Category</th>
                  <th className="px-5 py-4 text-right">Base Amount</th>
                  <th className="px-5 py-4 text-right text-emerald-600">VAT (13%)</th>
                  <th className="px-5 py-4 text-right font-extrabold text-slate-900 dark:text-white">Total Amount</th>
                  <th className="px-5 py-4">Notes</th>
                  <th className="px-5 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {filteredEntries.length > 0 ? (
                  filteredEntries.map(tx => {
                    const gross = Number(tx.amount || 0);
                    const base = tx.baseAmount !== undefined ? Number(tx.baseAmount) : Math.round((gross / 1.13) * 100) / 100;
                    const vat = tx.inputVat !== undefined ? Number(tx.inputVat) : Math.round((gross - base) * 100) / 100;
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors bg-white dark:bg-slate-800">
                        <td className="px-5 py-4 whitespace-nowrap text-slate-600 dark:text-slate-400 font-medium text-xs">{formatDate(tx.date)}</td>
                        <td className="px-5 py-4 whitespace-nowrap font-mono text-xs text-slate-700 dark:text-slate-300">
                          {tx.billNo || '-'}
                        </td>
                        <td className="px-5 py-4">
                          <div className="text-slate-900 dark:text-white font-medium text-xs">{tx.companyName || '-'}</div>
                          {tx.companyVat && (
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">VAT: {tx.companyVat}</div>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <div className="text-slate-900 dark:text-white font-medium">{tx.categoryName}</div>
                          {tx.subCategory && tx.subCategory !== '-' && (
                            <div className="text-xs text-slate-500 dark:text-slate-400">{tx.subCategory}</div>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right font-medium text-slate-600 dark:text-slate-400 text-xs">रु {formatCurrency(base)}</td>
                        <td className="px-5 py-4 text-right font-medium text-emerald-600 text-xs">
                          {vat > 0 ? `रु ${formatCurrency(vat)}` : '-'}
                        </td>
                        <td className="px-5 py-4 text-right font-bold text-slate-900 dark:text-white">रु {formatCurrency(gross)}</td>
                        <td className="px-5 py-4 text-slate-500 dark:text-slate-400 text-xs italic max-w-xs truncate" title={tx.note}>{tx.note}</td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(tx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 hover:bg-rose-100 dark:bg-rose-900/20 dark:hover:bg-rose-900/40 rounded-md border border-rose-200 dark:border-rose-800 transition-colors"
                            title="Delete Expense Entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr><td colSpan={9} className="text-center py-16 text-slate-400 dark:text-slate-500 font-medium bg-white dark:bg-slate-800 transition-colors duration-200">No standard expense entries found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Toast Alert */}
      {toastMessage && (
        <div className={`p-4 rounded-xl border text-sm font-semibold flex items-center justify-between shadow-lg ${toastMessage.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800' : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'}`}>
          <span>{toastMessage.text}</span>
          <button onClick={() => setToastMessage(null)} className="text-xs uppercase underline ml-4">Dismiss</button>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => !deleteLoading && setDeleteTarget(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-700" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 text-rose-600 mb-3">
              <div className="p-2.5 bg-rose-100 dark:bg-rose-900/30 rounded-xl">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Delete Expense Entry?</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {deleteTarget.categoryName} · रु {formatCurrency(deleteTarget.amount)} ({formatDate(deleteTarget.date)})
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-5">
              This will remove the expense entry from the ledger and financial totals while recording the deletion in the audit log.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={deleteLoading}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 rounded-xl text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteLoading}
                onClick={handleDeleteExpense}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 inline-flex items-center"
              >
                {deleteLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <LogExpenseModal isOpen={showModal} onClose={() => setShowModal(false)} onSuccess={fetchStatements} categories={categories} />
      <AddCategoryModal isOpen={showCategoryModal} onClose={() => setShowCategoryModal(false)} onSuccess={fetchCategories} type="EXPENSE" />
    </div>
  );
}
