"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { supabase, supabaseConfigMissing } from "@/lib/supabase";

const POLICY_TYPES = [
  "Privacy Policy",
  "Motorcycle Policy",
  "Tricycle Policy",
  "Truck Policy",
] as const;

type PolicyType = (typeof POLICY_TYPES)[number];

type StockRecord = {
  id: string;
  policy_type: PolicyType;
  quantity: number;
  recorded_at: string;
};

const SUPERADMIN_EMAIL = process.env.NEXT_PUBLIC_SUPERADMIN_EMAIL ?? "admin@lourdez.local";

function Icon({
  name,
  size = 18,
}: {
  name: "shield" | "search" | "plus" | "download" | "logout" | "close" | "trash" | "arrow";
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
    trash: <><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="m19 6-1 14H6L5 6" /><path d="M10 11v5M14 11v5" /></>,
    arrow: <><path d="M7 17 17 7" /><path d="M7 7h10v10" /></>,
  };
  return <svg {...common}>{paths[name]}</svg>;
}

function formatRecordedAt(value: string) {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function Home() {
  const [session, setSession] = useState(false);
  const [records, setRecords] = useState<StockRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [policyType, setPolicyType] = useState<PolicyType>(POLICY_TYPES[0]);
  const [quantity, setQuantity] = useState(1);
  const [saving, setSaving] = useState(false);

  const loadRecords = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError("");
    const { data, error: loadError } = await supabase
      .from("policy_stock_records")
      .select("id,policy_type,quantity,recorded_at")
      .order("recorded_at", { ascending: false });

    if (loadError) {
      setError(`Could not load stock records: ${loadError.message}`);
      setRecords([]);
    } else {
      setRecords((data ?? []) as StockRecord[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    const client = supabase;
    let active = true;
    client.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(`Could not check your session: ${sessionError.message}`);
      const isSuperadmin = data.session?.user.email?.toLowerCase() === SUPERADMIN_EMAIL.toLowerCase();
      setSession(isSuperadmin);
      if (data.session && !isSuperadmin) {
        setError("This workspace is restricted to the superadmin account.");
        void client.auth.signOut().then(({ error: signOutError }) => {
          if (signOutError) setError(`Could not sign out: ${signOutError.message}`);
        });
      }
      setLoading(false);
    });
    const { data: listener } = client.auth.onAuthStateChange((event, currentSession) => {
      const isSuperadmin = currentSession?.user.email?.toLowerCase() === SUPERADMIN_EMAIL.toLowerCase();
      setSession(isSuperadmin);
      if (!isSuperadmin) setRecords([]);
      if (currentSession && !isSuperadmin && event !== "INITIAL_SESSION") {
        setError("This workspace is restricted to the superadmin account.");
        queueMicrotask(() => {
          void client.auth.signOut().then(({ error: signOutError }) => {
            if (signOutError) setError(`Could not sign out: ${signOutError.message}`);
          });
        });
      }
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
    return records.filter((record) => record.policy_type.toLowerCase().includes(normalizedQuery));
  }, [records, query]);

  const inventory = useMemo(() => {
    const totals = new Map<PolicyType, number>(POLICY_TYPES.map((type) => [type, 0]));
    records.forEach((record) => {
      totals.set(record.policy_type, (totals.get(record.policy_type) ?? 0) + record.quantity);
    });
    return totals;
  }, [records]);

  const totalQuantity = useMemo(
    () => records.reduce((sum, record) => sum + record.quantity, 0),
    [records],
  );

  function openNewStock() {
    setPolicyType(POLICY_TYPES[0]);
    setQuantity(1);
    setError("");
    setModalOpen(true);
  }

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setError("");
    if (username.trim().toLowerCase() !== "admin") {
      setError("Use the superadmin account name to sign in.");
      return;
    }

    setAuthLoading(true);
    const { error: authError } = await supabase.auth.signInWithPassword({ email: SUPERADMIN_EMAIL, password });
    if (authError) {
      setError(`Could not sign in: ${authError.message}`);
    }
    setAuthLoading(false);
  }

  async function handleSignOut() {
    if (!supabase) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(`Could not sign out: ${signOutError.message}`);
  }

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setSaving(true);
    setError("");
    const { error: saveError } = await supabase
      .from("policy_stock_records")
      .insert({ policy_type: policyType, quantity: Number(quantity) });

    if (saveError) {
      setError(`Could not save stock record: ${saveError.message}`);
      setSaving(false);
      return;
    }
    setModalOpen(false);
    setSaving(false);
    setQuantity(1);
    await loadRecords();
  }

  async function deleteRecord(id: string) {
    if (!supabase || !window.confirm("Delete this stock record? This cannot be undone.")) return;
    setError("");
    const { error: deleteError } = await supabase.from("policy_stock_records").delete().eq("id", id);
    if (deleteError) {
      setError(`Could not delete stock record: ${deleteError.message}`);
      return;
    }
    await loadRecords();
  }

  function exportCsv() {
    const columns = ["Recorded at", "Policy", "Quantity"];
    const rows = filteredRecords.map((record) => [
      formatRecordedAt(record.recorded_at),
      record.policy_type,
      record.quantity,
    ]);
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const csv = [columns, ...rows].map((row) => row.map(escape).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    link.download = "policy-stock.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  if (supabaseConfigMissing) {
    return (
      <main className="setup-page">
        <div className="setup-card">
          <div className="brand-mark"><Icon name="shield" size={23} /></div>
          <p className="eyebrow">LOURDEZ · POLICY STOCK</p>
          <h1>Connect your workspace</h1>
          <p className="setup-copy">Add your Supabase project keys to manage your private policy stock.</p>
          <ol className="setup-steps">
            <li>Copy <code>.env.example</code> to <code>.env.local</code>.</li>
            <li>Add your Supabase project URL, anon key, and superadmin email.</li>
            <li>Run the SQL in <code>supabase/schema.sql</code> in the Supabase SQL Editor.</li>
            <li>Create the superadmin Auth user in Supabase with the same email.</li>
          </ol>
          <p className="setup-foot">Then restart the app. Your stock stays in your Supabase project.</p>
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
        <section className="auth-card">
          <div className="auth-form-wrap">
            <span className="auth-brand"><span className="brand-mark"><Icon name="shield" size={21} /></span><span>LOURDEZ</span></span>
            <p className="eyebrow">SUPERADMIN ACCESS</p>
            <h2>Sign in to your stock desk</h2>
            <p className="auth-subtitle">Sign in with your superadmin account to manage policy stock.</p>
            <form onSubmit={handleAuth} className="auth-form">
              <label>Account<input type="text" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="admin" required /></label>
              <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
              {error && <p className="form-message error-message" role="alert">{error}</p>}
              <button className="primary-button auth-submit" disabled={authLoading}>{authLoading ? "Please wait…" : "Sign in"}<Icon name="arrow" size={16} /></button>
            </form>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand-lockup" href="#"><span className="brand-mark"><Icon name="shield" size={22} /></span><span>LOURDEZ</span></a>
        <div className="workspace-label">WORKSPACE</div>
        <div className="nav-item active"><span className="nav-icon"><Icon name="shield" size={17} /></span> Policy stock <span className="nav-count">{records.length}</span></div>
        <div className="sidebar-bottom">
          <div className="sidebar-help"><span className="help-dot" /><div><strong>All caught up?</strong><span>Your stock records are saved securely.</span></div></div>
          <div className="account-row"><div className="avatar">A</div><div className="account-info"><strong>admin</strong><span>Superadmin</span></div><button className="icon-button logout-button" onClick={handleSignOut} aria-label="Sign out" title="Sign out"><Icon name="logout" size={17} /></button></div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>Policy stock</strong></div><div className="topbar-right"><span className="sync-status"><span /> Synced to Supabase</span><div className="top-avatar">A</div></div></header>
        <div className="page-content">
          <div className="page-heading">
            <div><p className="eyebrow">POLICY INVENTORY</p><h1>Policy stock</h1><p className="page-subtitle">Track quantities for your four policy types.</p></div>
            <button className="primary-button add-button" onClick={openNewStock}><Icon name="plus" size={17} /> Add stock</button>
          </div>

          {error && <div className="banner-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><Icon name="close" size={16} /></button></div>}

          <section className="summary-grid" aria-label="Policy stock quantities">
            {POLICY_TYPES.map((type, index) => (
              <article className="summary-card" key={type}>
                <div className="summary-top"><span className={`summary-icon ${["lavender", "mint", "peach", "mint"][index]}`}><Icon name="shield" size={18} /></span><span className="summary-label">{type.toUpperCase()}</span></div>
                <div className="summary-value">{inventory.get(type) ?? 0}</div>
                <div className="summary-foot">Total quantity in stock</div>
              </article>
            ))}
          </section>

          <section className="records-section">
            <div className="records-heading"><div><h2>Stock records</h2><p>{totalQuantity} total items across {records.length} stock records.</p></div><button className="secondary-button export-button" onClick={exportCsv} disabled={!filteredRecords.length}><Icon name="download" size={16} /> Export CSV</button></div>
            <div className="table-toolbar">
              <label className="search-field"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search policy types…" aria-label="Search policy types" /></label>
              <span className="result-count">{filteredRecords.length} {filteredRecords.length === 1 ? "record" : "records"}</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>RECORDED AT</th><th>POLICY</th><th>QUANTITY</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {loading ? <tr><td className="table-empty" colSpan={4}><span className="loader" /> Loading stock…</td></tr> :
                    filteredRecords.length ? filteredRecords.map((record) => (
                      <tr key={record.id}>
                        <td className="date-cell">{formatRecordedAt(record.recorded_at)}</td>
                        <td className="client-cell">{record.policy_type}</td>
                        <td className="number-cell">{record.quantity}</td>
                        <td><div className="row-actions"><button className="icon-button delete-action" onClick={() => void deleteRecord(record.id)} aria-label={`Delete ${record.policy_type} record`} title="Delete"><Icon name="trash" size={15} /></button></div></td>
                      </tr>
                    )) : <tr><td className="table-empty" colSpan={4}><div className="empty-state"><span className="empty-icon"><Icon name="shield" size={21} /></span><strong>{query ? "No matching records" : "Your stock desk is ready"}</strong><span>{query ? "Try another search." : "Add your first policy stock record to get started."}</span>{!query && <button className="text-button" onClick={openNewStock}><Icon name="plus" size={15} /> Add first stock record</button>}</div></td></tr>}
                </tbody>
              </table>
            </div>
            <div className="table-caption"><span><span className="secure-dot" /> Your policy stock is private to your account</span><span>Dates recorded automatically</span></div>
          </section>
          <footer className="page-footer">Made for a more organized workday <span>✦</span></footer>
        </div>
      </section>

      {modalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
        <section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-heading"><div><p className="eyebrow">ADD TO YOUR STOCK</p><h2 id="modal-title">New stock record</h2><p>Date and time are added automatically.</p></div><button className="icon-button modal-close" onClick={() => setModalOpen(false)} aria-label="Close"><Icon name="close" size={19} /></button></div>
          <form onSubmit={saveRecord}>
            <div className="form-grid">
              <label className="full-field">Policy type<select value={policyType} onChange={(event) => setPolicyType(event.target.value as PolicyType)}>{POLICY_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
              <label className="full-field">Quantity<input type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} required /></label>
            </div>
            <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : "Save record"}<Icon name="arrow" size={15} /></button></div>
          </form>
        </section>
      </div>}
    </main>
  );
}
