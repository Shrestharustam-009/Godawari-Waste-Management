import React, { useState, useEffect, useCallback, useMemo } from 'react';
import api from '../../api/axios';
import { useSettings } from '../../context/SettingsContext';
import { Receipt, Loader2, Plus, Tag, Search, Download, Trash2, Filter, RotateCcw, Printer } from 'lucide-react';
import DatePicker from '../../components/DatePicker';
import { matchesBilingualQuery } from '../../lib/nepaliSearch';
import { generateOtherExpenseRegisterHTML } from '../../lib/printTemplates';

const formatCurrency = (val) => {
  return Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

function AddPanCategoryModal({ isOpen, onClose, onSuccess }) {
  const [form, setForm] = useState({ name: '', description: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.post('/accounting/categories', {
        name: form.name,
        description: form.description,
        type: 'OTHER_EXPENSE',
      });
      if (res.data?.success) {
        setForm({ name: '', description: '' });
        onSuccess();
        onClose();
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add PAN expense category');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;
  const inputClass =
    'w-full bg-white dark:bg-slate-800 transition-colors duration-200 border border-slate-300 dark:border-slate-600 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div
        className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-xl shadow-xl w-full max-w-lg flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 border-b border-slate-100 dark:border-slate-700/50">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center">
            <Tag className="w-5 h-5 mr-2 text-amber-600" /> Add PAN Expense Category
          </h2>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && <div className="text-red-600 text-sm bg-red-50 dark:bg-red-950/40 p-3 rounded-lg">{error}</div>}
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Category Name
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
              placeholder="e.g. Goods & Supplies, Hardware, Stationery"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Description (Optional)
            </label>
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={inputClass}
              rows={2}
            />
          </div>
          <div className="pt-4 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function LogPanBillModal({ isOpen, onClose, onSuccess, categories }) {
  const todayStr = () => new Date().toISOString().split('T')[0];

  const [form, setForm] = useState({
    purchasedFrom: '',
    panNumber: '',
    firmNumber: '',
    categoryId: '',
    transactionDate: todayStr(),
    amount: '',
    notes: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setForm((prev) => ({
        ...prev,
        categoryId: prev.categoryId || (categories?.otherExpense?.[0]?.id ? String(categories.otherExpense[0].id) : ''),
      }));
    }
  }, [isOpen, categories]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const payload = {
        purchasedFrom: form.purchasedFrom.trim(),
        panNumber: form.panNumber.trim(),
        firmNumber: form.firmNumber.trim(),
        otherExpenseCategoryId: Number(form.categoryId),
        date: new Date(form.transactionDate).toISOString(),
        amount: Number(form.amount),
        notes: form.notes.trim(),
      };

      const res = await api.post('/accounting/expenses/other', payload);
      if (res.data?.success) {
        setForm({
          purchasedFrom: '',
          panNumber: '',
          firmNumber: '',
          categoryId: categories?.otherExpense?.[0]?.id ? String(categories.otherExpense[0].id) : '',
          transactionDate: todayStr(),
          amount: '',
          notes: '',
        });
        onSuccess();
        onClose();
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to log PAN bill expense');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;
  const inputClass =
    'w-full bg-white dark:bg-slate-800 transition-colors duration-200 border border-slate-300 dark:border-slate-600 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div
        className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-xl shadow-xl w-full max-w-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 border-b border-amber-100 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/30 flex items-center justify-between">
          <h2 className="text-xl font-bold text-amber-900 dark:text-amber-200 flex items-center">
            <Receipt className="w-5 h-5 mr-2 text-amber-600 dark:text-amber-400" /> Log Other Expense (PAN Bill)
          </h2>
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200">
            0% VAT · PAN Bill
          </span>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 bg-slate-50 dark:bg-slate-900/50">
          {error && <div className="text-red-600 text-sm bg-red-50 dark:bg-red-950/40 p-3 rounded-lg">{error}</div>}

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Purchased From (Vendor / Seller) <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.purchasedFrom}
              onChange={(e) => setForm({ ...form, purchasedFrom: e.target.value })}
              className={inputClass}
              placeholder="From whom the goods is purchased (e.g. Shree Hardware Suppliers)"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                PAN Number
              </label>
              <input
                type="text"
                value={form.panNumber}
                onChange={(e) => setForm({ ...form, panNumber: e.target.value })}
                className={inputClass}
                placeholder="e.g. 606698005"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Firm / Bill Number
              </label>
              <input
                type="text"
                value={form.firmNumber}
                onChange={(e) => setForm({ ...form, firmNumber: e.target.value })}
                className={inputClass}
                placeholder="Firm No. / PAN Bill No."
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Category <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                className={inputClass}
              >
                <option value="">Select Category</option>
                {Array.isArray(categories?.otherExpense) &&
                  categories.otherExpense.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Date of Transaction <span className="text-rose-500">*</span>
              </label>
              <div className="h-[42px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 px-3 flex items-center focus-within:ring-2 focus-within:ring-brand-500">
                <DatePicker
                  required
                  name="transactionDate"
                  value={form.transactionDate}
                  onChange={(e) => setForm({ ...form, transactionDate: e.target.value })}
                  className="h-full w-full"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Amount (रु) <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className={inputClass}
              placeholder="0.00"
            />
            <p className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
              PAN Bill entry — exact amount is recorded directly without adding 13% VAT.
            </p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Notes / Goods Description (Optional)
            </label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputClass}
              rows={2}
              placeholder="Purchased items or remarks..."
            />
          </div>

          <div className="pt-4 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'Save PAN Bill'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function OtherExpenses() {
  const [dateRange, setDateRange] = useState({
    startDate: new Date(new Date().setDate(1)).toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0],
  });
  const [entries, setEntries] = useState([]);
  const [categories, setCategories] = useState({ otherExpense: [] });
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  const { settings, formatDate } = useSettings();

  const fetchEntries = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        startDate: new Date(dateRange.startDate).toISOString(),
        endDate: new Date(dateRange.endDate + 'T23:59:59.999Z').toISOString(),
      };
      const res = await api.get('/accounting/expenses/other', { params });
      if (res.data?.success) {
        setEntries(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to fetch PAN bill expenses:', err);
    } finally {
      setLoading(false);
    }
  }, [dateRange]);

  const fetchCategories = async () => {
    try {
      const res = await api.get('/accounting/categories');
      if (res.data?.success) {
        setCategories({ otherExpense: res.data.data.otherExpense || [] });
      }
    } catch (err) {
      console.error('Failed to fetch PAN categories:', err);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  useEffect(() => {
    fetchEntries();
  }, [fetchEntries]);

  const handleDelete = async () => {
    if (!deleteTarget?.id) return;
    setDeleteLoading(true);
    try {
      const res = await api.delete(`/accounting/expenses/other/${deleteTarget.id}`);
      if (res.data?.success) {
        setToastMessage({ type: 'success', text: 'PAN bill expense entry deleted successfully.' });
        setDeleteTarget(null);
        fetchEntries();
        setTimeout(() => setToastMessage(null), 4000);
      }
    } catch (err) {
      setToastMessage({ type: 'error', text: err.response?.data?.error || 'Failed to delete PAN bill entry.' });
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
    return entries.filter((tx) => {
      const matchCat =
        categoryFilter === 'ALL'
          ? true
          : String(tx.otherExpenseCategoryId) === String(categoryFilter) || tx.categoryName === categoryFilter;
      if (!matchCat) return false;
      const q = searchQuery.trim();
      if (!q) return true;
      return matchesBilingualQuery(
        [tx.purchasedFrom, tx.panNumber, tx.firmNumber, tx.categoryName, formatDate(tx.date), tx.note],
        q
      );
    });
  }, [entries, categoryFilter, searchQuery, formatDate]);

  const summaryTotals = useMemo(() => {
    return filteredEntries.reduce(
      (acc, tx) => {
        acc.totalAmount += Number(tx.amount || 0);
        acc.count += 1;
        return acc;
      },
      { totalAmount: 0, count: 0 }
    );
  }, [filteredEntries]);

  const exportCSV = () => {
    const headers = [
      'S.N.',
      'Date',
      'Purchased From',
      'PAN Number',
      'Firm / Bill No',
      'Category',
      'Amount (NPR)',
      'Notes',
    ];
    const rows = filteredEntries.map((tx, idx) => [
      idx + 1,
      formatDate(tx.date),
      `"${(tx.purchasedFrom || '-').replace(/"/g, '""')}"`,
      `"${(tx.panNumber || '-').replace(/"/g, '""')}"`,
      `"${(tx.firmNumber || '-').replace(/"/g, '""')}"`,
      `"${(tx.categoryName || '').replace(/"/g, '""')}"`,
      Number(tx.amount || 0).toFixed(2),
      `"${(tx.note || '').replace(/"/g, '""')}"`,
    ]);
    rows.push(['"Total"', '', '', '', '', '', summaryTotals.totalAmount.toFixed(2), '']);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Other_Expenses_PAN_Bills_${dateRange.startDate}_to_${dateRange.endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintRegister = () => {
    const html = generateOtherExpenseRegisterHTML({
      records: filteredEntries,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      settings,
      formatDate,
      totalAmount: summaryTotals.totalAmount,
    });

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      return;
    }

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
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Other Expenses (PAN Bills)
          </h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Dedicated ledger for non-VAT PAN bill purchases (13% VAT is not added).
          </p>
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
          <button
            onClick={() => setShowCategoryModal(true)}
            className="inline-flex items-center px-4 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/50 text-slate-700 dark:text-slate-300 rounded-lg font-semibold text-sm shadow-sm transition-colors duration-200"
          >
            <Plus className="w-4 h-4 mr-2" /> Add Category
          </button>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold text-sm shadow-sm transition-all"
          >
            <Plus className="w-4 h-4 mr-2" /> Log PAN Bill
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 transition-colors duration-200 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700">
        <div className="p-4 border-b border-slate-100 dark:border-slate-700/50 flex flex-col gap-4 bg-slate-50 dark:bg-slate-900/50">
          {/* Top Filter Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase mb-1">
                Search PAN Bills
              </label>
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Vendor, PAN, Firm/Bill No..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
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
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500 outline-none h-[38px]"
              >
                <option value="ALL">All Categories</option>
                {Array.isArray(categories?.otherExpense) &&
                  categories.otherExpense.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase mb-1">
                From Date
              </label>
              <div className="border border-slate-300 dark:border-slate-600 rounded-lg h-[38px] bg-white dark:bg-slate-900 flex items-center px-2.5 shadow-sm">
                <DatePicker
                  name="startDate"
                  value={dateRange.startDate}
                  onChange={(e) => setDateRange({ ...dateRange, startDate: e.target.value })}
                  className="h-full w-full text-sm outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase mb-1">
                To Date
              </label>
              <div className="border border-slate-300 dark:border-slate-600 rounded-lg h-[38px] bg-white dark:bg-slate-900 flex items-center px-2.5 shadow-sm">
                <DatePicker
                  name="endDate"
                  value={dateRange.endDate}
                  onChange={(e) => setDateRange({ ...dateRange, endDate: e.target.value })}
                  className="h-full w-full text-sm outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchEntries}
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
                PAN Bills Summary:
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                {summaryTotals.count} {summaryTotals.count === 1 ? 'Bill' : 'Bills'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300">
                No 13% VAT
              </span>
            </div>
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-1 rounded-lg text-xs">
              <span className="text-amber-800 dark:text-amber-300 font-semibold mr-1.5">Total PAN Spend:</span>
              <span className="font-extrabold text-amber-800 dark:text-amber-200 text-sm">
                रु {formatCurrency(summaryTotals.totalAmount)}
              </span>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center">
            <Loader2 className="w-8 h-8 animate-spin text-brand-500 mx-auto" />
          </div>
        ) : (
          <div className="overflow-x-auto w-full">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-900/50 text-xs uppercase text-slate-500 dark:text-slate-400 font-bold tracking-wider border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-5 py-4">Date</th>
                  <th className="px-5 py-4">Purchased From</th>
                  <th className="px-5 py-4">PAN Number</th>
                  <th className="px-5 py-4">Firm / Bill No</th>
                  <th className="px-5 py-4">Category</th>
                  <th className="px-5 py-4 text-right font-extrabold text-slate-900 dark:text-white">Amount</th>
                  <th className="px-5 py-4">Notes</th>
                  <th className="px-5 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {filteredEntries.length > 0 ? (
                  filteredEntries.map((tx) => (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors bg-white dark:bg-slate-800"
                    >
                      <td className="px-5 py-4 whitespace-nowrap text-slate-600 dark:text-slate-400 font-medium text-xs">
                        {formatDate(tx.date)}
                      </td>
                      <td className="px-5 py-4 font-semibold text-slate-900 dark:text-white">
                        {tx.purchasedFrom || '-'}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap font-mono text-xs text-slate-700 dark:text-slate-300">
                        {tx.panNumber || '-'}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap font-mono text-xs text-slate-700 dark:text-slate-300">
                        {tx.firmNumber || '-'}
                      </td>
                      <td className="px-5 py-4 text-slate-800 dark:text-slate-200 font-medium">
                        {tx.categoryName}
                      </td>
                      <td className="px-5 py-4 text-right font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        रु {formatCurrency(tx.amount)}
                      </td>
                      <td
                        className="px-5 py-4 text-slate-500 dark:text-slate-400 text-xs italic max-w-xs truncate"
                        title={tx.note}
                      >
                        {tx.note || '-'}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 hover:bg-rose-100 dark:bg-rose-900/20 dark:hover:bg-rose-900/40 rounded-md border border-rose-200 dark:border-rose-800 transition-colors"
                          title="Delete PAN Bill Entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={8}
                      className="text-center py-16 text-slate-400 dark:text-slate-500 font-medium bg-white dark:bg-slate-800"
                    >
                      No PAN bill expense entries found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Toast Alert */}
      {toastMessage && (
        <div
          className={`p-4 rounded-xl border text-sm font-semibold flex items-center justify-between shadow-lg ${
            toastMessage.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
          }`}
        >
          <span>{toastMessage.text}</span>
          <button onClick={() => setToastMessage(null)} className="text-xs uppercase underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => !deleteLoading && setDeleteTarget(null)}
        >
          <div
            className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-rose-600 mb-3">
              <div className="p-2.5 bg-rose-100 dark:bg-rose-900/30 rounded-xl">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Delete PAN Bill Entry?</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {deleteTarget.purchasedFrom} · रु {formatCurrency(deleteTarget.amount)} ({formatDate(deleteTarget.date)})
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-5">
              This will remove the PAN bill entry from the ledger and financial totals while recording the deletion in the audit log.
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
                onClick={handleDelete}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 inline-flex items-center"
              >
                {deleteLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <LogPanBillModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSuccess={fetchEntries}
        categories={categories}
      />
      <AddPanCategoryModal
        isOpen={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        onSuccess={fetchCategories}
      />
    </div>
  );
}
