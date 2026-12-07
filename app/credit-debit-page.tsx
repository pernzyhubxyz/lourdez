"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type Customer = {
  id: string;
  name: string;
  contact_number: string | null;
};

type CreditDebitRecord = {
  id: string;
  customer_id: string | null;
  customer_name: string;
  gave_amount: number | null;
  received_amount: number | null;
  notes: string | null;
  transaction_at: string;
  due_date: string | null;
};

type Period = "all" | "daily" | "weekly" | "monthly" | "yearly";
type Modal = "customer" | "transaction" | "balances" | null;

type TransactionForm = {
  partyMode: "profile" | "manual";
  customerId: string;
  manualName: string;
  gaveAmount: string;
  receivedAmount: string;
  notes: string;
  transactionAt: string;
  dueDate: string;
};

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

function formatDueDate(value: string | null) {
  return value
    ? new Date(`${value}T00:00:00`).toLocaleDateString("en-PH", {
        month: "short",
        day: "2-digit",
        year: "numeric",
      })
    : "—";
}

function isInPeriod(record: CreditDebitRecord, period: Period, now: Date) {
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

function emptyTransactionForm(customers: Customer[]): TransactionForm {
  return {
    partyMode: customers.length ? "profile" : "manual",
    customerId: customers[0]?.id ?? "",
    manualName: "",
    gaveAmount: "",
    receivedAmount: "",
    notes: "",
    transactionAt: localDateTimeValue(),
    dueDate: "",
  };
}

export default function CreditDebitPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [records, setRecords] = useState<CreditDebitRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState<Period>("all");
  const [search, setSearch] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [profileCustomerId, setProfileCustomerId] = useState("");
  const [balanceCustomerId, setBalanceCustomerId] = useState<string | null>(null);
  const [expandedBalanceCustomerId, setExpandedBalanceCustomerId] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerContact, setCustomerContact] = useState("");
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [transactionForm, setTransactionForm] = useState<TransactionForm>(() => emptyTransactionForm([]));

  const loadData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const [customerResult, recordResult] = await Promise.all([
      supabase
        .from("credit_debit_customers")
        .select("id,name,contact_number")
        .order("name", { ascending: true }),
      supabase
        .from("credit_debit_transactions")
        .select("id,customer_id,customer_name,gave_amount,received_amount,notes,transaction_at,due_date")
        .order("transaction_at", { ascending: false }),
    ]);

    const errors: string[] = [];
    if (customerResult.error) {
      errors.push(`Could not load customer profiles: ${customerResult.error.message}`);
      setCustomers([]);
    } else {
      setCustomers((customerResult.data ?? []) as Customer[]);
    }
    if (recordResult.error) {
      errors.push(`Could not load credit-debit transactions: ${recordResult.error.message}`);
      setRecords([]);
    } else {
      setRecords((recordResult.data ?? []) as CreditDebitRecord[]);
    }
    setError(errors.join(" "));
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const now = new Date();
  const filteredRecords = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return records.filter((record) => {
      if (selectedCustomerId && record.customer_id !== selectedCustomerId) return false;
      if (!isInPeriod(record, period, now)) return false;
      return !normalizedSearch ||
        record.customer_name.toLowerCase().includes(normalizedSearch) ||
        (record.notes ?? "").toLowerCase().includes(normalizedSearch);
    });
  }, [records, period, search, selectedCustomerId, now]);

  const totals = useMemo(() => filteredRecords.reduce(
    (result, record) => {
      result.gave += Number(record.gave_amount ?? 0);
      result.received += Number(record.received_amount ?? 0);
      return result;
    },
    { gave: 0, received: 0 },
  ), [filteredRecords]);
  const allTransactionTotals = useMemo(() => records.reduce(
    (result, record) => {
      result.gave += Number(record.gave_amount ?? 0);
      result.received += Number(record.received_amount ?? 0);
      return result;
    },
    { gave: 0, received: 0 },
  ), [records]);
  const netBalance = totals.received - totals.gave;
  const customerById = useMemo(
    () => new Map(customers.map((customer) => [customer.id, customer])),
    [customers],
  );
  const customerTotals = useMemo(() => {
    const result = new Map<string, { gave: number; received: number }>();
    records.forEach((record) => {
      if (!record.customer_id) return;
      const current = result.get(record.customer_id) ?? { gave: 0, received: 0 };
      current.gave += Number(record.gave_amount ?? 0);
      current.received += Number(record.received_amount ?? 0);
      result.set(record.customer_id, current);
    });
    return result;
  }, [records]);
  const customerRecords = useMemo(() => {
    const result = new Map<string, CreditDebitRecord[]>();
    records.forEach((record) => {
      if (!record.customer_id) return;
      const customerRecords = result.get(record.customer_id) ?? [];
      customerRecords.push(record);
      result.set(record.customer_id, customerRecords);
    });
    return result;
  }, [records]);
  const selectedCustomer = selectedCustomerId ? customerById.get(selectedCustomerId) : undefined;
  const balanceCustomer = balanceCustomerId ? customerById.get(balanceCustomerId) : undefined;
  const selectedCustomerTotals = balanceCustomerId === null
    ? allTransactionTotals
    : customerTotals.get(balanceCustomerId) ?? { gave: 0, received: 0 };

  function openCustomerModal() {
    setCustomerName("");
    setCustomerContact("");
    setModal("customer");
  }

  function openCustomerBalances() {
    setBalanceCustomerId(null);
    setExpandedBalanceCustomerId(null);
    setModal("balances");
  }

  function openTransactionModal(record?: CreditDebitRecord) {
    if (record) {
      const hasCustomerProfile = Boolean(
        record.customer_id && customers.some((customer) => customer.id === record.customer_id),
      );
      setEditingRecordId(record.id);
      setTransactionForm({
        partyMode: hasCustomerProfile ? "profile" : "manual",
        customerId: hasCustomerProfile ? record.customer_id ?? "" : "",
        manualName: hasCustomerProfile ? "" : record.customer_name,
        gaveAmount: record.gave_amount === null ? "" : String(record.gave_amount),
        receivedAmount: record.received_amount === null ? "" : String(record.received_amount),
        notes: record.notes ?? "",
        transactionAt: localDateTimeValue(new Date(record.transaction_at)),
        dueDate: record.due_date ?? "",
      });
    } else {
      setEditingRecordId(null);
      setTransactionForm(emptyTransactionForm(customers));
    }
    setModal("transaction");
  }

  async function saveCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const name = customerName.trim();
    if (!name) {
      setError("Customer name is required.");
      return;
    }

    setSaving(true);
    setError("");
    const { data, error: saveError } = await supabase
      .from("credit_debit_customers")
      .insert({
        name,
        contact_number: customerContact.trim() || null,
      })
      .select("id,name,contact_number")
      .single();
    setSaving(false);
    if (saveError) {
      setError(`Could not save customer profile: ${saveError.message}`);
      return;
    }

    const customer = data as Customer;
    setCustomers((current) => [...current, customer].sort((a, b) => a.name.localeCompare(b.name)));
    setTransactionForm((current) => ({ ...current, partyMode: "profile", customerId: customer.id }));
    setModal(null);
  }

  async function saveTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const customer = transactionForm.partyMode === "profile"
      ? customers.find((item) => item.id === transactionForm.customerId)
      : undefined;
    const customerNameValue = customer?.name ?? transactionForm.manualName.trim();
    const gaveAmount = transactionForm.gaveAmount.trim() ? Number(transactionForm.gaveAmount) : null;
    const receivedAmount = transactionForm.receivedAmount.trim() ? Number(transactionForm.receivedAmount) : null;
    const transactionDate = new Date(transactionForm.transactionAt);
    if (!customerNameValue) {
      setError(transactionForm.partyMode === "profile" ? "Choose a customer profile or use manual entry." : "Enter a customer name.");
      return;
    }
    if (gaveAmount === null && receivedAmount === null) {
      setError("Enter an amount for You gave, You received, or both.");
      return;
    }
    if (
      (gaveAmount !== null && (!Number.isFinite(gaveAmount) || gaveAmount <= 0)) ||
      (receivedAmount !== null && (!Number.isFinite(receivedAmount) || receivedAmount <= 0))
    ) {
      setError("Each entered amount must be greater than zero.");
      return;
    }
    if (!transactionForm.transactionAt || Number.isNaN(transactionDate.getTime())) {
      setError("Enter a valid transaction date and time.");
      return;
    }

    setSaving(true);
    setError("");
    const payload = {
      customer_id: customer?.id ?? null,
      customer_name: customerNameValue,
      gave_amount: gaveAmount,
      received_amount: receivedAmount,
      notes: transactionForm.notes.trim() || null,
      transaction_at: transactionDate.toISOString(),
      due_date: transactionForm.dueDate || null,
    };
    const { error: saveError } = editingRecordId
      ? await supabase.from("credit_debit_transactions").update(payload).eq("id", editingRecordId)
      : await supabase.from("credit_debit_transactions").insert(payload);
    setSaving(false);
    if (saveError) {
      setError(`Could not save transaction: ${saveError.message}`);
      return;
    }

    setModal(null);
    setEditingRecordId(null);
    await loadData();
  }

  async function deleteTransaction(record: CreditDebitRecord) {
    if (!supabase || saving || !window.confirm("Delete this credit-debit transaction? This cannot be undone.")) return;
    setSaving(true);
    setError("");
    const { error: deleteError } = await supabase
      .from("credit_debit_transactions")
      .delete()
      .eq("id", record.id);
    setSaving(false);
    if (deleteError) {
      setError(`Could not delete transaction: ${deleteError.message}`);
      return;
    }
    setRecords((current) => current.filter((item) => item.id !== record.id));
  }

  return (
    <section className="credit-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">CUSTOMER LEDGER</p>
          <h1>Credit-debit</h1>
          <p className="page-subtitle">Keep customer profiles and track money given or received.</p>
        </div>
        <div className="credit-heading-actions">
          <button className="primary-button add-button" type="button" onClick={() => openTransactionModal()}>+ Add transaction</button>
        </div>
      </div>

      {error && <div className="banner-error" role="alert">{error}<button type="button" onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}

      <div className="credit-summary-grid" aria-label="Transaction totals">
        <article className="credit-summary-card">
          <span className="credit-gave">YOU GAVE</span>
          <strong className="credit-gave">{formatCurrency(totals.gave)}</strong>
          <small>{filteredRecords.filter((record) => record.gave_amount !== null).length} transactions</small>
        </article>
        <article className="credit-summary-card">
          <span className="credit-received">YOU RECEIVED</span>
          <strong className="credit-received">{formatCurrency(totals.received)}</strong>
          <small>{filteredRecords.filter((record) => record.received_amount !== null).length} transactions</small>
        </article>
        <article className="credit-summary-card">
          <span>NET BALANCE</span>
          <strong className={netBalance < 0 ? "credit-balance-negative" : netBalance > 0 ? "credit-balance-positive" : undefined}>
            {formatCurrency(netBalance)}
          </strong>
          <small>Received minus given</small>
        </article>
      </div>

      <section className="credit-panel" id="credit-transactions">
        <div className="credit-panel-heading">
          <div>
            <h2>Transactions</h2>
            <p>{selectedCustomer ? `Transactions and totals for ${selectedCustomer.name}.` : "Review and filter your credit-debit activity."}</p>
          </div>
          <div className="credit-transaction-heading-actions">
            {selectedCustomer && (
              <button type="button" className="credit-clear-customer" onClick={() => setSelectedCustomerId(null)}>
                Show all customers
              </button>
            )}
            <span className="credit-record-count">{filteredRecords.length} {filteredRecords.length === 1 ? "record" : "records"}</span>
          </div>
        </div>
        <div className="credit-toolbar">
          <div className="credit-period-filter" role="group" aria-label="Filter transactions by period">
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
          <input
            className="credit-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search customer or notes"
            aria-label="Search transactions"
          />
        </div>
        <div className="credit-table-wrap">
          <table className="credit-table">
            <thead>
              <tr><th>DATE &amp; TIME</th><th>CUSTOMER</th><th className="credit-gave">YOU GAVE</th><th className="credit-received">YOU RECEIVED</th><th>DUE DATE</th><th>NOTES</th><th><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td className="credit-table-empty" colSpan={7}><span className="loader" /> Loading transactions…</td></tr>
              ) : filteredRecords.length ? filteredRecords.map((record) => {
                const customer = record.customer_id ? customerById.get(record.customer_id) : undefined;
                return (
                  <tr key={record.id}>
                    <td>{formatTransactionDate(record.transaction_at)}</td>
                    <td>
                      <strong>{record.customer_name}</strong>
                      {customer?.contact_number && <small>{customer.contact_number}</small>}
                    </td>
                    <td className="credit-amount credit-gave">{record.gave_amount === null ? "—" : formatCurrency(Number(record.gave_amount))}</td>
                    <td className="credit-amount credit-received">{record.received_amount === null ? "—" : formatCurrency(Number(record.received_amount))}</td>
                    <td>{formatDueDate(record.due_date)}</td>
                    <td className="credit-notes" title={record.notes ?? undefined}>{record.notes || "—"}</td>
                    <td>
                      <div className="credit-row-actions">
                        <button type="button" onClick={() => openTransactionModal(record)}>Edit</button>
                        <button type="button" className="delete-action" onClick={() => void deleteTransaction(record)} disabled={saving}>Delete</button>
                      </div>
                    </td>
                  </tr>
                );
              }) : (
                <tr>
                  <td className="credit-table-empty" colSpan={7}>
                    {records.length
                      ? "No transactions match this period or search."
                      : "No transactions yet. Add a transaction to get started."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="credit-panel credit-customers-panel">
        <div className="credit-panel-heading">
          <div>
            <h2>Customer profiles</h2>
            <p>{customers.length} saved {customers.length === 1 ? "customer" : "customers"} · Contact number is optional.</p>
          </div>
          <div className="credit-heading-actions">
            <button className="secondary-button" type="button" onClick={openCustomerBalances}>Customer balances</button>
            <button className="secondary-button" type="button" onClick={openCustomerModal}>Add profile</button>
          </div>
        </div>
        {customers.length ? (
          <div className="credit-profile-picker">
            <label htmlFor="credit-profile-select">Choose a customer
              <select
                id="credit-profile-select"
                value={profileCustomerId}
                onChange={(event) => setProfileCustomerId(event.target.value)}
              >
                <option value="">Select a customer</option>
                <option value="all">All transactions</option>
                {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
              </select>
            </label>
            {profileCustomerId && (profileCustomerId === "all" || customerById.has(profileCustomerId)) && (
              <button
                className="primary-button"
                type="button"
                onClick={() => {
                  setSelectedCustomerId(profileCustomerId === "all" ? null : profileCustomerId);
                  document.getElementById("credit-transactions")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                {profileCustomerId === "all" ? "Show all transactions" : "Show transaction records"}
              </button>
            )}
          </div>
        ) : <p className="credit-no-customers">No profiles saved. You can still add a transaction using manual entry.</p>}
      </section>

      {modal && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModal(null); }}>
          <section className={`record-modal credit-modal ${modal === "balances" ? "credit-balances-modal" : ""}`} role="dialog" aria-modal="true" aria-labelledby="credit-modal-title">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">{modal === "customer" ? "CUSTOMER PROFILE" : modal === "balances" ? "CUSTOMER LEDGER" : "CREDIT-DEBIT LEDGER"}</p>
                <h2 id="credit-modal-title">{modal === "customer" ? "Add customer profile" : modal === "balances" ? "Customer balances" : editingRecordId ? "Edit transaction" : "Add transaction"}</h2>
                <p>{modal === "customer" ? "Save a name to select it in future transactions." : modal === "balances" ? "All-time totals for each customer." : "Choose a saved profile or enter a name manually."}</p>
              </div>
              <button className="icon-button modal-close" type="button" onClick={() => setModal(null)} aria-label="Close" disabled={saving}>×</button>
            </div>
            {modal === "customer" ? (
              <form onSubmit={saveCustomer}>
                <div className="credit-form-grid">
                  <label className="full-field">Name <span className="required-mark">Required</span>
                    <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} maxLength={120} required autoFocus />
                  </label>
                  <label className="full-field">Contact number <span className="optional-mark">Optional</span>
                    <input type="tel" value={customerContact} onChange={(event) => setCustomerContact(event.target.value)} maxLength={40} />
                  </label>
                </div>
                <div className="modal-actions">
                  <button type="button" className="secondary-button" onClick={() => setModal(null)} disabled={saving}>Cancel</button>
                  <button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : "Save profile"}</button>
                </div>
              </form>
            ) : modal === "transaction" ? (
              <form onSubmit={saveTransaction}>
                <div className="credit-form-grid">
                  <label className="full-field">Customer
                    <select
                      value={transactionForm.partyMode}
                      onChange={(event) => setTransactionForm((current) => ({
                        ...current,
                        partyMode: event.target.value as TransactionForm["partyMode"],
                      }))}
                    >
                      <option value="profile">Choose a saved profile</option>
                      <option value="manual">Enter manually</option>
                    </select>
                  </label>
                  {transactionForm.partyMode === "profile" ? (
                    <label className="full-field">Customer profile
                      <select
                        value={transactionForm.customerId}
                        onChange={(event) => setTransactionForm((current) => ({ ...current, customerId: event.target.value }))}
                        required
                      >
                        <option value="">Select a customer</option>
                        {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
                      </select>
                      {!customers.length && <span className="credit-field-hint">No profiles yet. Add one above, or switch to manual entry.</span>}
                    </label>
                  ) : (
                    <label className="full-field">Customer name
                      <input value={transactionForm.manualName} onChange={(event) => setTransactionForm((current) => ({ ...current, manualName: event.target.value }))} maxLength={120} required />
                    </label>
                  )}
                  <label>You gave (₱) <span className="optional-mark">Optional</span>
                    <input type="number" min="0.01" step="0.01" value={transactionForm.gaveAmount} onChange={(event) => setTransactionForm((current) => ({ ...current, gaveAmount: event.target.value }))} />
                  </label>
                  <label>You received (₱) <span className="optional-mark">Optional</span>
                    <input type="number" min="0.01" step="0.01" value={transactionForm.receivedAmount} onChange={(event) => setTransactionForm((current) => ({ ...current, receivedAmount: event.target.value }))} />
                  </label>
                  <p className="credit-field-hint full-field">Enter one amount or both to record an exchange in a single transaction.</p>
                  <label>Date and time
                    <input type="datetime-local" value={transactionForm.transactionAt} onChange={(event) => setTransactionForm((current) => ({ ...current, transactionAt: event.target.value }))} required />
                  </label>
                  <label>Due date <span className="optional-mark">Optional</span>
                    <input type="date" value={transactionForm.dueDate} onChange={(event) => setTransactionForm((current) => ({ ...current, dueDate: event.target.value }))} />
                  </label>
                  <label className="full-field">Notes <span className="optional-mark">Optional</span>
                    <textarea rows={3} value={transactionForm.notes} onChange={(event) => setTransactionForm((current) => ({ ...current, notes: event.target.value }))} maxLength={1000} placeholder="Write notes here…" />
                  </label>
                </div>
                <div className="modal-actions">
                  <button type="button" className="secondary-button" onClick={() => setModal(null)} disabled={saving}>Cancel</button>
                  <button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : editingRecordId ? "Save changes" : "Save transaction"}</button>
                </div>
              </form>
            ) : (
              <div>
                <button
                  type="button"
                  className="credit-balance-all"
                  aria-pressed={balanceCustomerId === null}
                  onClick={() => {
                    setBalanceCustomerId(null);
                    setExpandedBalanceCustomerId(null);
                  }}
                >
                  <span>All transactions</span>
                  <strong className={
                    allTransactionTotals.received - allTransactionTotals.gave < 0
                      ? "credit-balance-negative"
                      : allTransactionTotals.received - allTransactionTotals.gave > 0
                        ? "credit-balance-positive"
                        : undefined
                  }>
                    {loading ? "Loading…" : formatCurrency(allTransactionTotals.received - allTransactionTotals.gave)}
                  </strong>
                </button>
                {customers.length ? (
                  <div className="credit-balance-customer-list" aria-label="Customer balances">
                    {customers.map((customer) => {
                      const customerTotal = customerTotals.get(customer.id) ?? { gave: 0, received: 0 };
                      const balance = customerTotal.received - customerTotal.gave;
                      const balanceClass = balance < 0
                        ? "credit-balance-negative"
                        : balance > 0
                          ? "credit-balance-positive"
                          : "";
                      const transactions = customerRecords.get(customer.id) ?? [];
                      const expanded = expandedBalanceCustomerId === customer.id;
                      return (
                        <div className="credit-balance-customer-item" key={customer.id}>
                          <button
                            type="button"
                            aria-pressed={balanceCustomerId === customer.id}
                            aria-expanded={expanded}
                            onClick={() => {
                              setBalanceCustomerId(customer.id);
                              setExpandedBalanceCustomerId((current) => current === customer.id ? null : customer.id);
                            }}
                          >
                            <span>{customer.name}</span>
                            <strong className={balanceClass}>{loading ? "Loading…" : formatCurrency(balance)}</strong>
                          </button>
                          {expanded && (
                            <div className="credit-balance-transactions">
                              {loading ? (
                                <p className="credit-balance-loading">Loading transactions…</p>
                              ) : transactions.length ? (
                                <div className="credit-balance-transactions-wrap">
                                  <table className="credit-balance-transactions-table">
                                    <thead>
                                      <tr><th>DATE &amp; TIME</th><th>YOU GAVE</th><th>YOU RECEIVED</th><th>DUE DATE</th><th>NOTES</th></tr>
                                    </thead>
                                    <tbody>
                                      {transactions.map((record) => (
                                        <tr key={record.id}>
                                          <td>{formatTransactionDate(record.transaction_at)}</td>
                                          <td className="credit-gave">{record.gave_amount === null ? "—" : formatCurrency(Number(record.gave_amount))}</td>
                                          <td className="credit-received">{record.received_amount === null ? "—" : formatCurrency(Number(record.received_amount))}</td>
                                          <td>{formatDueDate(record.due_date)}</td>
                                          <td className="credit-balance-transaction-notes" title={record.notes ?? undefined}>{record.notes || "—"}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : <p className="credit-balance-loading">No transactions for this customer yet.</p>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : <p className="credit-no-customers">No customer profiles to show.</p>}
                <h3 className="credit-balance-detail-title">{balanceCustomer?.name ?? "All customers"}</h3>
                {loading ? (
                  <p className="credit-balance-loading">Loading transaction totals…</p>
                ) : (
                  <div className="credit-summary-grid credit-balance-summary-grid">
                    <article className="credit-summary-card">
                      <span className="credit-received">TOTAL RECEIVED</span>
                      <strong className="credit-received">{formatCurrency(selectedCustomerTotals.received)}</strong>
                    </article>
                    <article className="credit-summary-card">
                      <span className="credit-gave">TOTAL GIVEN</span>
                      <strong className="credit-gave">{formatCurrency(selectedCustomerTotals.gave)}</strong>
                    </article>
                    <article className="credit-summary-card">
                      <span>BALANCE</span>
                      <strong className={
                        selectedCustomerTotals.received - selectedCustomerTotals.gave < 0
                          ? "credit-balance-negative"
                          : selectedCustomerTotals.received - selectedCustomerTotals.gave > 0
                            ? "credit-balance-positive"
                            : undefined
                      }>
                        {formatCurrency(selectedCustomerTotals.received - selectedCustomerTotals.gave)}
                      </strong>
                    </article>
                  </div>
                )}
                <div className="modal-actions">
                  <button type="button" className="secondary-button" onClick={() => setModal(null)}>Close</button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
