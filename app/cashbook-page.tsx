"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type CashbookRecord = {
  id: string;
  direction: "cashin" | "cashout";
  amount: number;
  notes: string | null;
  transaction_at: string;
};

type Period = "all" | "daily" | "weekly" | "monthly" | "yearly";

const PERIODS: Period[] = ["all", "daily", "weekly", "monthly", "yearly"];

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function localDateTimeValue(date = new Date()) {
  return `${dateKey(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatTransactionDate(value: string) {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function isInPeriod(record: CashbookRecord, period: Period, now: Date) {
  if (period === "all") return true;
  const date = new Date(record.transaction_at);
  if (period === "daily") return dateKey(date) === dateKey(now);
  if (period === "monthly") {
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }
  if (period === "yearly") return date.getFullYear() === now.getFullYear();

  const firstDayOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const nextWeek = new Date(firstDayOfWeek);
  nextWeek.setDate(firstDayOfWeek.getDate() + 7);
  return date >= firstDayOfWeek && date < nextWeek;
}

export default function CashbookPage() {
  const [records, setRecords] = useState<CashbookRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState<Period>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [direction, setDirection] = useState<CashbookRecord["direction"]>("cashin");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [transactionAt, setTransactionAt] = useState(localDateTimeValue);

  const loadRecords = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from("cashbook_transactions")
      .select("id,direction,amount,notes,transaction_at")
      .order("transaction_at", { ascending: false });

    if (loadError) {
      setRecords([]);
      setError(`Could not load cashbook transactions: ${loadError.message}`);
    } else {
      setRecords((data ?? []) as CashbookRecord[]);
      setError("");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const now = new Date();
  const filteredRecords = useMemo(
    () => records.filter((record) => isInPeriod(record, period, now)),
    [records, period, now],
  );
  const totals = useMemo(() => filteredRecords.reduce(
    (result, record) => {
      result[record.direction] += Number(record.amount);
      return result;
    },
    { cashin: 0, cashout: 0 },
  ), [filteredRecords]);

  function openTransactionModal(record?: CashbookRecord) {
    setEditingRecordId(record?.id ?? null);
    setDirection(record?.direction ?? "cashin");
    setAmount(record ? String(record.amount) : "");
    setNotes(record?.notes ?? "");
    setTransactionAt(record ? localDateTimeValue(new Date(record.transaction_at)) : localDateTimeValue());
    setModalOpen(true);
  }

  async function saveTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const numericAmount = Number(amount);
    const transactionDate = new Date(transactionAt);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (!transactionAt || Number.isNaN(transactionDate.getTime())) {
      setError("Enter a valid transaction date and time.");
      return;
    }

    setSaving(true);
    setError("");
    const payload = {
      direction,
      amount: numericAmount,
      notes: notes.trim() || null,
      transaction_at: transactionDate.toISOString(),
    };
    const { error: saveError } = editingRecordId
      ? await supabase.from("cashbook_transactions").update(payload).eq("id", editingRecordId)
      : await supabase.from("cashbook_transactions").insert(payload);
    setSaving(false);
    if (saveError) {
      setError(`Could not save cashbook transaction: ${saveError.message}`);
      return;
    }

    setModalOpen(false);
    setEditingRecordId(null);
    await loadRecords();
  }

  async function deleteTransaction(record: CashbookRecord) {
    if (!supabase || saving || !window.confirm("Delete this cashbook transaction? This cannot be undone.")) return;
    setSaving(true);
    setError("");
    const { error: deleteError } = await supabase
      .from("cashbook_transactions")
      .delete()
      .eq("id", record.id);
    setSaving(false);
    if (deleteError) {
      setError(`Could not delete cashbook transaction: ${deleteError.message}`);
      return;
    }
    setRecords((current) => current.filter((item) => item.id !== record.id));
  }

  return (
    <section className="credit-page cashbook-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">CASH FLOW</p>
          <h1>Cashbook</h1>
          <p className="page-subtitle">Record and review money coming in and going out.</p>
        </div>
        <div className="credit-heading-actions">
          <button className="primary-button add-button" type="button" onClick={() => openTransactionModal()}>+ Add transaction</button>
        </div>
      </div>

      {error && <div className="banner-error" role="alert">{error}<button type="button" onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}

      <div className="credit-summary-grid" aria-label="Cashbook totals">
        <article className="credit-summary-card">
          <span>CASH IN</span>
          <strong>{formatCurrency(totals.cashin)}</strong>
          <small>{filteredRecords.filter((record) => record.direction === "cashin").length} transactions</small>
        </article>
        <article className="credit-summary-card">
          <span>CASH OUT</span>
          <strong>{formatCurrency(totals.cashout)}</strong>
          <small>{filteredRecords.filter((record) => record.direction === "cashout").length} transactions</small>
        </article>
        <article className="credit-summary-card">
          <span>NET CASH FLOW</span>
          <strong>{formatCurrency(totals.cashin - totals.cashout)}</strong>
          <small>Cash in minus cash out</small>
        </article>
      </div>

      <section className="credit-panel">
        <div className="credit-panel-heading">
          <div>
            <h2>Cashbook transactions</h2>
            <p>Transactions are shown with their notes and recorded date and time.</p>
          </div>
          <span className="credit-record-count">{filteredRecords.length} {filteredRecords.length === 1 ? "record" : "records"}</span>
        </div>
        <div className="credit-toolbar">
          <div className="credit-period-filter" role="group" aria-label="Filter cashbook by period">
            {PERIODS.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={period === item}
                onClick={() => setPeriod(item)}
              >
                {item.charAt(0).toUpperCase() + item.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div className="credit-table-wrap">
          <table className="credit-table cashbook-table">
            <thead>
              <tr><th>DATE</th><th>NOTES</th><th>CASH IN</th><th>CASH OUT</th><th><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td className="credit-table-empty" colSpan={5}><span className="loader" /> Loading cashbook…</td></tr>
              ) : filteredRecords.length ? filteredRecords.map((record) => (
                <tr key={record.id}>
                  <td>{formatTransactionDate(record.transaction_at)}</td>
                  <td className="credit-notes" title={record.notes ?? undefined}>{record.notes || "—"}</td>
                  <td className="credit-amount">{record.direction === "cashin" ? formatCurrency(Number(record.amount)) : "—"}</td>
                  <td className="credit-amount">{record.direction === "cashout" ? formatCurrency(Number(record.amount)) : "—"}</td>
                  <td>
                    <div className="credit-row-actions">
                      <button type="button" onClick={() => openTransactionModal(record)} disabled={saving}>Edit</button>
                      <button type="button" className="delete-action" onClick={() => void deleteTransaction(record)} disabled={saving}>Delete</button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td className="credit-table-empty" colSpan={5}>
                    {records.length
                      ? "No cashbook transactions for this period."
                      : "No cashbook transactions yet. Add a transaction to get started."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}>
          <section className="record-modal credit-modal" role="dialog" aria-modal="true" aria-labelledby="cashbook-modal-title">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">CASHBOOK ENTRY</p>
                <h2 id="cashbook-modal-title">{editingRecordId ? "Edit transaction" : "Add transaction"}</h2>
                <p>Choose cash in or cash out, enter the amount, and set its date and time.</p>
              </div>
              <button className="icon-button modal-close" type="button" onClick={() => setModalOpen(false)} aria-label="Close" disabled={saving}>×</button>
            </div>
            <form onSubmit={saveTransaction}>
              <div className="credit-form-grid">
                <label className="full-field">Transaction type
                  <select value={direction} onChange={(event) => setDirection(event.target.value as CashbookRecord["direction"])}>
                    <option value="cashin">Cash in</option>
                    <option value="cashout">Cash out</option>
                  </select>
                </label>
                <label className="full-field">Amount (₱)
                  <input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required />
                </label>
                <label className="full-field">Notes <span className="optional-mark">Optional</span>
                  <textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} placeholder="Write notes here…" />
                </label>
                <label className="full-field">Date and time
                  <input type="datetime-local" value={transactionAt} onChange={(event) => setTransactionAt(event.target.value)} required />
                </label>
              </div>
              <div className="modal-actions">
                <button type="button" className="secondary-button" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
                <button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : editingRecordId ? "Save changes" : "Save transaction"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
