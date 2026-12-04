"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { supabase, supabaseConfigMissing } from "@/lib/supabase";

type InsuranceRecord = {
  id: string;
  date: string;
  client_name: string;
  product: string;
  quantity: number;
  unit_price: number;
  srp_cost_amount: number;
  total_amount: number;
  remarks: "Paid" | "Unpaid";
};

type RecordForm = Omit<InsuranceRecord, "id" | "total_amount">;

const emptyForm = (): RecordForm => ({
  date: localDateString(),
  client_name: "",
  product: "",
  quantity: 1,
  unit_price: 0,
  srp_cost_amount: 0,
  remarks: "Unpaid",
});

function localDateString() {
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function Icon({
  name,
  size = 18,
}: {
  name: "shield" | "search" | "plus" | "download" | "logout" | "close" | "edit" | "trash" | "arrow";
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  const paths = {
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
    download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" /></>,
    logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></>,
    close: <><path d="m18 6-12 12" /><path d="m6 6 12 12" /></>,
    edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></>,
    trash: <><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="m19 6-1 14H6L5 6" /><path d="M10 11v5M14 11v5" /></>,
    arrow: <><path d="M7 17 17 7" /><path d="M7 7h10v10" /></>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

export default function Home() {
  const [session, setSession] = useState<{ email?: string } | null>(null);
  const [records, setRecords] = useState<InsuranceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All statuses" | "Paid" | "Unpaid">("All statuses");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RecordForm>(emptyForm);
  const [saving, setSaving] = useState(false);

  const loadRecords = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError("");
    const { data, error: loadError } = await supabase
      .from("insurance_records")
      .select("id,date,client_name,product,quantity,unit_price,srp_cost_amount,total_amount,remarks")
      .order("date", { ascending: false });

    if (loadError) {
      setError(`Could not load records: ${loadError.message}`);
      setRecords([]);
    } else {
      setRecords((data ?? []) as InsuranceRecord[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(`Could not check your session: ${sessionError.message}`);
      setSession(data.session ? { email: data.session.user.email } : null);
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      setSession(currentSession ? { email: currentSession.user.email } : null);
      if (!currentSession) setRecords([]);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (session) void loadRecords();
  }, [session, loadRecords]);

  const filteredRecords = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return records.filter((record) => {
      const matchesQuery =
        !normalizedQuery ||
        record.client_name.toLowerCase().includes(normalizedQuery) ||
        record.product.toLowerCase().includes(normalizedQuery);
      const matchesStatus = statusFilter === "All statuses" || record.remarks === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [records, query, statusFilter]);

  const totals = useMemo(
    () => ({
      total: records.reduce((sum, record) => sum + Number(record.total_amount), 0),
      unpaid: records
        .filter((record) => record.remarks === "Unpaid")
        .reduce((sum, record) => sum + Number(record.total_amount), 0),
    }),
    [records],
  );

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setAuthLoading(true);
    setError("");
    setNotice("");
    const result =
      authMode === "signin"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    if (result.error) {
      setError(result.error.message);
    } else if (authMode === "signup" && !result.data.session) {
      setNotice("Account created. Check your email to confirm it, then sign in.");
    } else {
      setNotice("");
    }
    setAuthLoading(false);
  }

  async function handleSignOut() {
    if (!supabase) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(`Could not sign out: ${signOutError.message}`);
  }

  function openNewRecord() {
    setEditingId(null);
    setForm(emptyForm());
    setError("");
    setModalOpen(true);
  }

  function openEditRecord(record: InsuranceRecord) {
    setEditingId(record.id);
    setForm({
      date: record.date,
      client_name: record.client_name,
      product: record.product,
      quantity: record.quantity,
      unit_price: Number(record.unit_price),
      srp_cost_amount: Number(record.srp_cost_amount),
      remarks: record.remarks,
    });
    setError("");
    setModalOpen(true);
  }

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setSaving(true);
    setError("");
    const payload = {
      ...form,
      quantity: Number(form.quantity),
      unit_price: Number(form.unit_price),
      srp_cost_amount: Number(form.srp_cost_amount),
      total_amount: Number(form.quantity) * Number(form.unit_price),
    };
    const result = editingId
      ? await supabase.from("insurance_records").update(payload).eq("id", editingId)
      : await supabase.from("insurance_records").insert(payload);

    if (result.error) {
      setError(`Could not save record: ${result.error.message}`);
      setSaving(false);
      return;
    }
    setModalOpen(false);
    setSaving(false);
    await loadRecords();
  }

  async function deleteRecord(id: string) {
    if (!supabase || !window.confirm("Delete this record? This cannot be undone.")) return;
    setError("");
    const { error: deleteError } = await supabase.from("insurance_records").delete().eq("id", id);
    if (deleteError) {
      setError(`Could not delete record: ${deleteError.message}`);
      return;
    }
    await loadRecords();
  }

  function exportCsv() {
    const columns = ["Date", "Client Name", "Product", "Quantity", "Unit Price", "SRP / Cost Amount", "Total Amount", "Remarks"];
    const rows = filteredRecords.map((record) => [
      record.date,
      record.client_name,
      record.product,
      record.quantity,
      record.unit_price,
      record.srp_cost_amount,
      record.total_amount,
      record.remarks,
    ]);
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const csv = [columns, ...rows].map((row) => row.map(escape).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    link.download = `insurance-records-${localDateString()}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  if (supabaseConfigMissing) {
    return (
      <main className="setup-page">
        <div className="setup-card">
          <div className="brand-mark"><Icon name="shield" size={23} /></div>
          <p className="eyebrow">LOURDEZ · INSURANCE DESK</p>
          <h1>Connect your workspace</h1>
          <p className="setup-copy">Add your Supabase project keys to get your private insurance inventory online.</p>
          <ol className="setup-steps">
            <li>Copy <code>.env.example</code> to <code>.env.local</code>.</li>
            <li>Paste the project URL and anon key from Supabase → Project Settings → API.</li>
            <li>Run the SQL in <code>supabase/schema.sql</code> in the Supabase SQL Editor.</li>
          </ol>
          <p className="setup-foot">Then restart the app. Your data stays in your Supabase project.</p>
        </div>
      </main>
    );
  }

  if (loading && !session) {
    return <main className="loading-screen"><span className="loader" />Loading your workspace…</main>;
  }

  if (!session) {
    return (
      <main className="auth-page">
        <div className="auth-aside">
          <div className="brand-lockup"><span className="brand-mark"><Icon name="shield" size={22} /></span><span>LOURDEZ</span></div>
          <div className="auth-message">
            <p className="eyebrow">YOUR BUSINESS, IN GOOD HANDS</p>
            <h1>Insurance records,<br /><em>without the paperwork.</em></h1>
            <p>A calm, clear place to keep track of every client, policy, and payment.</p>
          </div>
          <div className="aside-note"><span className="secure-dot" />Private to your account · Secured by Supabase</div>
        </div>
        <section className="auth-panel">
          <div className="auth-form-wrap">
            <span className="mobile-brand"><span className="brand-mark"><Icon name="shield" size={21} /></span> LOURDEZ</span>
            <p className="eyebrow">{authMode === "signin" ? "WELCOME BACK" : "GET STARTED"}</p>
            <h2>{authMode === "signin" ? "Sign in to your desk" : "Create your account"}</h2>
            <p className="auth-subtitle">{authMode === "signin" ? "Pick up right where you left off." : "Your private insurance inventory starts here."}</p>
            <form onSubmit={handleAuth} className="auth-form">
              <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" required /></label>
              <label>Password<input type="password" autoComplete={authMode === "signin" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" minLength={6} required /></label>
              {error && <p className="form-message error-message">{error}</p>}
              {notice && <p className="form-message success-message">{notice}</p>}
              <button className="primary-button auth-submit" disabled={authLoading}>{authLoading ? "Please wait…" : authMode === "signin" ? "Sign in" : "Create account"}<Icon name="arrow" size={16} /></button>
            </form>
            <p className="switch-auth">{authMode === "signin" ? "New to Lourdez?" : "Already have an account?"}{" "}
              <button onClick={() => { setAuthMode(authMode === "signin" ? "signup" : "signin"); setError(""); setNotice(""); }}>
                {authMode === "signin" ? "Create an account" : "Sign in"}
              </button>
            </p>
          </div>
          <p className="auth-footer">A simpler way to stay on top of business.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand-lockup" href="#"><span className="brand-mark"><Icon name="shield" size={22} /></span><span>LOURDEZ</span></a>
        <div className="workspace-label">WORKSPACE</div>
        <button className="nav-item active"><span className="nav-icon"><Icon name="shield" size={17} /></span> Insurance records <span className="nav-count">{records.length}</span></button>
        <div className="sidebar-bottom">
          <div className="sidebar-help"><span className="help-dot" /><div><strong>All caught up?</strong><span>Your records are saved securely.</span></div></div>
          <div className="account-row"><div className="avatar">{session.email?.slice(0, 1).toUpperCase() ?? "U"}</div><div className="account-info"><strong>{session.email}</strong><span>Insurance desk</span></div><button className="icon-button logout-button" onClick={handleSignOut} aria-label="Sign out" title="Sign out"><Icon name="logout" size={17} /></button></div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>Insurance records</strong></div><div className="topbar-right"><span className="sync-status"><span /> Synced to Supabase</span><div className="top-avatar">{session.email?.slice(0, 1).toUpperCase() ?? "U"}</div></div></header>
        <div className="page-content">
          <div className="page-heading">
            <div><p className="eyebrow">YOUR BUSINESS AT A GLANCE</p><h1>Insurance records</h1><p className="page-subtitle">A little more clarity for every client and every policy.</p></div>
            <button className="primary-button add-button" onClick={openNewRecord}><Icon name="plus" size={17} /> Add record</button>
          </div>

          {error && <div className="banner-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><Icon name="close" size={16} /></button></div>}

          <section className="summary-grid" aria-label="Inventory summary">
            <article className="summary-card"><div className="summary-top"><span className="summary-icon lavender"><Icon name="shield" size={18} /></span><span className="summary-label">TOTAL RECORDS</span><span className="summary-indicator">All time</span></div><div className="summary-value">{records.length}</div><div className="summary-foot">Clients and policies in your desk</div></article>
            <article className="summary-card"><div className="summary-top"><span className="summary-icon mint"><Icon name="arrow" size={17} /></span><span className="summary-label">TOTAL PREMIUMS</span><span className="summary-indicator">All records</span></div><div className="summary-value">{formatCurrency(totals.total)}</div><div className="summary-foot">Total amount across all records</div></article>
            <article className="summary-card"><div className="summary-top"><span className="summary-icon peach"><span className="small-ring" /></span><span className="summary-label">PAYMENTS TO FOLLOW UP</span><span className="summary-indicator attention">{records.filter((record) => record.remarks === "Unpaid").length} unpaid</span></div><div className="summary-value">{formatCurrency(totals.unpaid)}</div><div className="summary-foot">Outstanding total amount</div></article>
          </section>

          <section className="records-section">
            <div className="records-heading"><div><h2>All records</h2><p>Your client and policy activity, in one place.</p></div><button className="secondary-button export-button" onClick={exportCsv} disabled={!filteredRecords.length}><Icon name="download" size={16} /> Export CSV</button></div>
            <div className="table-toolbar">
              <label className="search-field"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search clients or products…" aria-label="Search clients or products" /></label>
              <select className="status-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} aria-label="Filter by payment status"><option>All statuses</option><option>Paid</option><option>Unpaid</option></select>
              <span className="result-count">{filteredRecords.length} {filteredRecords.length === 1 ? "record" : "records"}</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>DATE</th><th>CLIENT NAME</th><th>PRODUCT</th><th>QTY</th><th>UNIT PRICE</th><th>SRP / COST</th><th>TOTAL AMOUNT</th><th>STATUS</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {loading ? <tr><td className="table-empty" colSpan={9}><span className="loader" /> Loading records…</td></tr> :
                    filteredRecords.length ? filteredRecords.map((record) => (
                      <tr key={record.id}>
                        <td className="date-cell">{new Date(`${record.date}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "2-digit", year: "numeric" })}</td>
                        <td className="client-cell">{record.client_name}</td><td>{record.product}</td><td className="number-cell">{record.quantity}</td>
                        <td>{formatCurrency(Number(record.unit_price))}</td><td>{formatCurrency(Number(record.srp_cost_amount))}</td><td className="total-cell">{formatCurrency(Number(record.total_amount))}</td>
                        <td><span className={`status-pill ${record.remarks.toLowerCase()}`}><span />{record.remarks}</span></td>
                        <td><div className="row-actions"><button className="icon-button" onClick={() => openEditRecord(record)} aria-label={`Edit ${record.client_name}`} title="Edit"><Icon name="edit" size={15} /></button><button className="icon-button delete-action" onClick={() => void deleteRecord(record.id)} aria-label={`Delete ${record.client_name}`} title="Delete"><Icon name="trash" size={15} /></button></div></td>
                      </tr>
                    )) : <tr><td className="table-empty" colSpan={9}><div className="empty-state"><span className="empty-icon"><Icon name="shield" size={21} /></span><strong>{query || statusFilter !== "All statuses" ? "No matching records" : "Your desk is ready"}</strong><span>{query || statusFilter !== "All statuses" ? "Try another search or filter." : "Add your first client or policy to get started."}</span>{!query && statusFilter === "All statuses" && <button className="text-button" onClick={openNewRecord}><Icon name="plus" size={15} /> Add your first record</button>}</div></td></tr>}
                </tbody>
              </table>
            </div>
            <div className="table-caption"><span><span className="secure-dot" /> Your client data is private to your account</span><span>Amounts shown in PHP</span></div>
          </section>
          <footer className="page-footer">Made for a more organized workday <span>✦</span></footer>
        </div>
      </section>

      {modalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
        <section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-heading"><div><p className="eyebrow">{editingId ? "UPDATE YOUR RECORD" : "ADD TO YOUR DESK"}</p><h2 id="modal-title">{editingId ? "Edit record" : "New insurance record"}</h2><p>Keep the details handy. You can update them anytime.</p></div><button className="icon-button modal-close" onClick={() => setModalOpen(false)} aria-label="Close"><Icon name="close" size={19} /></button></div>
          <form onSubmit={saveRecord}>
            <div className="form-grid">
              <label>Date<input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} required /></label>
              <label>Client name<input value={form.client_name} onChange={(event) => setForm({ ...form, client_name: event.target.value })} placeholder="e.g. Alex Santos" maxLength={120} required /></label>
              <label className="full-field">Product / policy<input value={form.product} onChange={(event) => setForm({ ...form, product: event.target.value })} placeholder="e.g. Comprehensive car insurance" maxLength={160} required /></label>
              <label>Quantity<input type="number" min="1" step="1" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: Number(event.target.value) })} required /></label>
              <label>Unit price (₱)<input type="number" min="0" step="0.01" value={form.unit_price} onChange={(event) => setForm({ ...form, unit_price: Number(event.target.value) })} required /></label>
              <label>SRP / cost amount (₱)<input type="number" min="0" step="0.01" value={form.srp_cost_amount} onChange={(event) => setForm({ ...form, srp_cost_amount: Number(event.target.value) })} required /></label>
              <label>Payment status<select value={form.remarks} onChange={(event) => setForm({ ...form, remarks: event.target.value as RecordForm["remarks"] })}><option>Unpaid</option><option>Paid</option></select></label>
            </div>
            <div className="calculated-total"><span>Total amount <small>Quantity × unit price</small></span><strong>{formatCurrency(Number(form.quantity) * Number(form.unit_price))}</strong></div>
            <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : editingId ? "Save changes" : "Save record"}<Icon name="arrow" size={15} /></button></div>
          </form>
        </section>
      </div>}
    </main>
  );
}
