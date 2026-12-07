"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { setAuthPersistence, supabase, supabaseConfigMissing } from "@/lib/supabase";
import CreditDebitPage from "./credit-debit-page";
import CashbookPage from "./cashbook-page";

const POLICY_TYPES = [
  "Privacy Policy",
  "Motorcycle Policy",
  "Tricycle Policy",
  "Truck Policy",
] as const;

type PolicyType = (typeof POLICY_TYPES)[number];
type PaymentStatus = "Paid" | "Unpaid";
type View = "stock" | "outgoing" | "profit" | "credit-debit" | "cashbook";
type ProfitPeriod = "weekly" | "monthly" | "quarterly" | "yearly";

type StockRecord = {
  id: string;
  policy_type: PolicyType;
  quantity: number;
  unit_price: number;
  recorded_at: string;
};

type OutgoingRecord = {
  id: string;
  stock_record_id: string | null;
  date: string;
  client_name: string;
  product: PolicyType;
  quantity: number;
  unit_price: number;
  srp_cost_amount: number;
  total_amount: number;
  remarks: PaymentStatus;
};

type OutgoingForm = Omit<OutgoingRecord, "id" | "date" | "total_amount" | "stock_record_id"> & {
  stock_record_id: string;
};
type StockForm = {
  policy_type: PolicyType;
  quantity: number;
  unit_price: number | "";
};

const SUPERADMIN_EMAIL = process.env.NEXT_PUBLIC_SUPERADMIN_EMAIL ?? "admin@lourdez.local";

function emptyOutgoingForm(): OutgoingForm {
  return {
    client_name: "",
    stock_record_id: "",
    product: POLICY_TYPES[0],
    quantity: 1,
    unit_price: 0,
    srp_cost_amount: 0,
    remarks: "Unpaid",
  };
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

function formatRecordedAt(value: string) {
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-PH", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

export default function Home() {
  const [session, setSession] = useState(false);
  const [stockRecords, setStockRecords] = useState<StockRecord[]>([]);
  const [outgoingRecords, setOutgoingRecords] = useState<OutgoingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("stock");
  const [showDailyChart, setShowDailyChart] = useState(true);
  const [showPolicyChart, setShowPolicyChart] = useState(true);
  const [showProfitChart, setShowProfitChart] = useState(false);
  const [showProfitTimeChart, setShowProfitTimeChart] = useState(false);
  const [profitPeriod, setProfitPeriod] = useState<ProfitPeriod>("monthly");
  const [profitMonth, setProfitMonth] = useState("all");
  const [darkMode, setDarkMode] = useState(false);
  const [themeLoaded, setThemeLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All statuses" | PaymentStatus>("All statuses");
  const [modalOpen, setModalOpen] = useState(false);
  const [stockForm, setStockForm] = useState<StockForm>({
    policy_type: POLICY_TYPES[0],
    quantity: 1,
    unit_price: "",
  });
  const [outgoingForm, setOutgoingForm] = useState<OutgoingForm>(emptyOutgoingForm);
  const [editingOutgoingId, setEditingOutgoingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDarkMode(window.localStorage.getItem("lourdez-dark-mode") === "true");
    setThemeLoaded(true);
  }, []);

  useEffect(() => {
    if (themeLoaded) {
      window.localStorage.setItem("lourdez-dark-mode", String(darkMode));
    }
  }, [darkMode, themeLoaded]);

  const loadRecords = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const [stockResult, outgoingResult] = await Promise.all([
      supabase
        .from("policy_stock_records")
        .select("id,policy_type,quantity,unit_price,recorded_at")
        .order("recorded_at", { ascending: false }),
      supabase
        .from("policy_outgoing_records")
        .select("id,stock_record_id,date,client_name,product,quantity,unit_price,srp_cost_amount,total_amount,remarks")
        .order("date", { ascending: false }),
    ]);

    const errors = [];
    if (stockResult.error) {
      errors.push(`Could not load stock records: ${stockResult.error.message}`);
      setStockRecords([]);
    } else {
      setStockRecords((stockResult.data ?? []) as StockRecord[]);
    }
    if (outgoingResult.error) {
      errors.push(`Could not load outgoing records: ${outgoingResult.error.message}`);
      setOutgoingRecords([]);
    } else {
      setOutgoingRecords((outgoingResult.data ?? []) as OutgoingRecord[]);
    }
    setError(errors.join(" "));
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
      if (!isSuperadmin) {
        setStockRecords([]);
        setOutgoingRecords([]);
      }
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

  const inventory = useMemo(() => {
    const totals = new Map<PolicyType, number>(POLICY_TYPES.map((type) => [type, 0]));
    stockRecords.forEach((record) => {
      totals.set(record.policy_type, (totals.get(record.policy_type) ?? 0) + record.quantity);
    });
    outgoingRecords.forEach((record) => {
      totals.set(record.product, (totals.get(record.product) ?? 0) - record.quantity);
    });
    return totals;
  }, [stockRecords, outgoingRecords]);

  const totalQuantity = useMemo(
    () => Array.from(inventory.values()).reduce((sum, quantity) => sum + quantity, 0),
    [inventory],
  );

  const filteredStockRecords = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return stockRecords.filter((record) => record.policy_type.toLowerCase().includes(normalizedQuery));
  }, [stockRecords, query]);

  const filteredOutgoingRecords = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return outgoingRecords.filter((record) => {
      const matchesQuery =
        !normalizedQuery ||
        record.client_name.toLowerCase().includes(normalizedQuery) ||
        record.product.toLowerCase().includes(normalizedQuery) ||
        record.remarks.toLowerCase().includes(normalizedQuery);
      const matchesStatus = statusFilter === "All statuses" || record.remarks === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [outgoingRecords, query, statusFilter]);

  const dailySales = useMemo(() => {
    const quantitiesByDate = new Map<string, number>();
    outgoingRecords.forEach((record) => {
      quantitiesByDate.set(record.date, (quantitiesByDate.get(record.date) ?? 0) + record.quantity);
    });

    return Array.from({ length: 14 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (13 - index));
      const key = dateKey(date);
      return {
        key,
        label: String(date.getDate()),
        quantity: quantitiesByDate.get(key) ?? 0,
      };
    });
  }, [outgoingRecords]);

  const soldByPolicy = useMemo(() => {
    const totals = new Map<PolicyType, number>(POLICY_TYPES.map((type) => [type, 0]));
    outgoingRecords.forEach((record) => {
      totals.set(record.product, (totals.get(record.product) ?? 0) + record.quantity);
    });
    return totals;
  }, [outgoingRecords]);

  const totalSold = useMemo(
    () => outgoingRecords.reduce((sum, record) => sum + record.quantity, 0),
    [outgoingRecords],
  );
  const profitRecords = useMemo(
    () =>
      outgoingRecords.map((record) => {
        const primaryBill = record.quantity * Number(record.unit_price);
        const totalCost = record.quantity * Number(record.srp_cost_amount);
        return {
          ...record,
          primaryBill,
          totalCost,
          profit: totalCost - primaryBill,
        };
      }),
    [outgoingRecords],
  );
  const availableProfitMonths = useMemo(
    () => Array.from(new Set(outgoingRecords.map((record) => record.date.slice(0, 7)))).sort().reverse(),
    [outgoingRecords],
  );
  const filteredProfitRecords = useMemo(
    () =>
      profitMonth === "all"
        ? profitRecords
        : profitRecords.filter((record) => record.date.startsWith(`${profitMonth}-`)),
    [profitRecords, profitMonth],
  );
  const profitTotals = useMemo(
    () =>
      filteredProfitRecords.reduce(
        (totals, record) => ({
          primaryBill: totals.primaryBill + record.primaryBill,
          totalCost: totals.totalCost + record.totalCost,
          profit: totals.profit + record.profit,
        }),
        { primaryBill: 0, totalCost: 0, profit: 0 },
      ),
    [filteredProfitRecords],
  );
  const profitByPolicy = useMemo(() => {
    const totals = new Map(
      POLICY_TYPES.map((policy) => [policy, { primaryBill: 0, totalCost: 0, profit: 0 }]),
    );
    filteredProfitRecords.forEach((record) => {
      const totalsForPolicy = totals.get(record.product);
      if (!totalsForPolicy) return;
      totalsForPolicy.primaryBill += record.primaryBill;
      totalsForPolicy.totalCost += record.totalCost;
      totalsForPolicy.profit += record.profit;
    });
    return totals;
  }, [filteredProfitRecords]);
  const profitByPeriod = useMemo(() => {
    const totals = new Map<string, number>();
    filteredProfitRecords.forEach((record) => {
      const date = new Date(`${record.date}T00:00:00`);
      const year = date.getFullYear();
      const month = date.getMonth();
      let key: string;
      if (profitPeriod === "weekly") {
        date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
        key = dateKey(date);
      } else if (profitPeriod === "monthly") {
        key = `${year}-${String(month + 1).padStart(2, "0")}`;
      } else if (profitPeriod === "quarterly") {
        key = `${year}-Q${Math.floor(month / 3) + 1}`;
      } else {
        key = String(year);
      }
      totals.set(key, (totals.get(key) ?? 0) + record.profit);
    });

    return Array.from(totals, ([key, profit]) => {
      let label = key;
      if (profitPeriod === "weekly") {
        label = `Week of ${formatDate(key)}`;
      } else if (profitPeriod === "monthly") {
        label = new Date(`${key}-01T00:00:00`).toLocaleDateString("en-PH", {
          month: "long",
          year: "numeric",
        });
      } else if (profitPeriod === "quarterly") {
        label = `Quarter ${key.slice(-1)}, ${key.slice(0, 4)}`;
      }
      return { key, label, profit };
    }).sort((first, second) => first.key.localeCompare(second.key));
  }, [filteredProfitRecords, profitPeriod]);
  const maxProfitChartValue = Math.max(
    1,
    ...Array.from(profitByPolicy.values()).flatMap(({ primaryBill, totalCost, profit }) => [
      Math.abs(primaryBill),
      Math.abs(totalCost),
      Math.abs(profit),
    ]),
  );
  const maxPeriodProfit = Math.max(1, ...profitByPeriod.map((period) => Math.abs(period.profit)));
  const maxDailySales = Math.max(1, ...dailySales.map((day) => day.quantity));
  const maxPolicySales = Math.max(1, ...Array.from(soldByPolicy.values()));

  function availableQuantity(policy: PolicyType, excludingOutgoingId?: string) {
    const incoming = stockRecords
      .filter((record) => record.policy_type === policy)
      .reduce((sum, record) => sum + record.quantity, 0);
    const outgoing = outgoingRecords
      .filter((record) => record.product === policy && record.id !== excludingOutgoingId)
      .reduce((sum, record) => sum + record.quantity, 0);
    return incoming - outgoing;
  }

  function availableQuantityForStock(stockRecordId: string, excludingOutgoingId?: string) {
    const stockRecord = stockRecords.find((record) => record.id === stockRecordId);
    if (!stockRecord) return 0;

    const linkedOutgoingQuantity = (id: string) =>
      outgoingRecords
        .filter((record) => record.stock_record_id === id && record.id !== excludingOutgoingId)
        .reduce((sum, record) => sum + record.quantity, 0);
    const remainingBeforeStock = stockRecords
      .filter((record) =>
        record.policy_type === stockRecord.policy_type &&
        (record.recorded_at < stockRecord.recorded_at ||
          (record.recorded_at === stockRecord.recorded_at && record.id < stockRecord.id)),
      )
      .reduce(
        (sum, record) => sum + Math.max(0, record.quantity - linkedOutgoingQuantity(record.id)),
        0,
      );
    const unassignedOutgoingQuantity = outgoingRecords
      .filter((record) =>
        record.product === stockRecord.policy_type &&
        record.stock_record_id === null &&
        record.id !== excludingOutgoingId,
      )
      .reduce((sum, record) => sum + record.quantity, 0);
    const remainingForStock = Math.max(0, stockRecord.quantity - linkedOutgoingQuantity(stockRecordId));
    const unassignedForStock = Math.max(0, unassignedOutgoingQuantity - remainingBeforeStock);

    return Math.max(0, remainingForStock - unassignedForStock);
  }

  function openNewStock() {
    setStockForm({ policy_type: POLICY_TYPES[0], quantity: 1, unit_price: "" });
    setError("");
    setModalOpen(true);
  }

  function openNewOutgoing() {
    setEditingOutgoingId(null);
    const stockRecord = stockRecords.find((record) => availableQuantityForStock(record.id) > 0);
    setOutgoingForm({
      ...emptyOutgoingForm(),
      stock_record_id: stockRecord?.id ?? "",
      product: stockRecord?.policy_type ?? POLICY_TYPES[0],
      unit_price: Number(stockRecord?.unit_price ?? 0),
    });
    setError("");
    setModalOpen(true);
  }

  function openEditOutgoing(record: OutgoingRecord) {
    setEditingOutgoingId(record.id);
    setOutgoingForm({
      client_name: record.client_name,
      stock_record_id: record.stock_record_id ?? "",
      product: record.product,
      quantity: record.quantity,
      unit_price: Number(record.unit_price),
      srp_cost_amount: Number(record.srp_cost_amount),
      remarks: record.remarks,
    });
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
    setAuthPersistence(rememberMe);
    const { error: authError } = await supabase.auth.signInWithPassword({ email: SUPERADMIN_EMAIL, password });
    if (authError) setError(`Could not sign in: ${authError.message}`);
    setAuthLoading(false);
  }

  async function handleSignOut() {
    if (!supabase) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(`Could not sign out: ${signOutError.message}`);
  }

  async function saveStockRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const quantity = Number(stockForm.quantity);
    const unitPrice = Number(stockForm.unit_price);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setError("Enter a quantity greater than zero.");
      return;
    }
    if (stockForm.unit_price === "" || !Number.isFinite(unitPrice) || unitPrice < 0) {
      setError("Enter a valid unit price.");
      return;
    }
    setSaving(true);
    setError("");
    const { error: saveError } = await supabase
      .from("policy_stock_records")
      .insert({ policy_type: stockForm.policy_type, quantity, unit_price: unitPrice });

    if (saveError) {
      setError(`Could not save stock record: ${saveError.message}`);
      setSaving(false);
      return;
    }
    setModalOpen(false);
    setSaving(false);
    await loadRecords();
  }

  async function saveOutgoingRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const quantity = Number(outgoingForm.quantity);
    const stockRecord = stockRecords.find((record) => record.id === outgoingForm.stock_record_id);
    if (!stockRecord) {
      setError("Select the stock batch to reduce.");
      return;
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setError("Enter a quantity greater than zero.");
      return;
    }
    const available = availableQuantityForStock(stockRecord.id, editingOutgoingId ?? undefined);
    if (quantity > available) {
      setError(`Only ${available} ${stockRecord.policy_type.toLowerCase()} items remain in this stock batch.`);
      return;
    }
    if (!outgoingForm.client_name.trim()) {
      setError("Enter a client name.");
      return;
    }

    setSaving(true);
    setError("");
    const payload = {
      client_name: outgoingForm.client_name.trim(),
      stock_record_id: stockRecord.id,
      product: stockRecord.policy_type,
      quantity,
      unit_price: Number(stockRecord.unit_price),
      srp_cost_amount: Number(outgoingForm.srp_cost_amount),
      remarks: outgoingForm.remarks,
    };
    const result = editingOutgoingId
      ? await supabase.from("policy_outgoing_records").update(payload).eq("id", editingOutgoingId)
      : await supabase.from("policy_outgoing_records").insert(payload);

    if (result.error) {
      setError(`Could not save outgoing record: ${result.error.message}`);
      setSaving(false);
      return;
    }
    setModalOpen(false);
    setSaving(false);
    setEditingOutgoingId(null);
    await loadRecords();
  }

  async function deleteStockRecord(record: StockRecord) {
    if (!supabase || !window.confirm("Delete this stock record? This cannot be undone.")) return;
    if (outgoingRecords.some((outgoing) => outgoing.stock_record_id === record.id)) {
      setError("This stock batch cannot be deleted because outgoing items reference it.");
      return;
    }
    if (record.quantity > availableQuantity(record.policy_type)) {
      setError("This stock record cannot be deleted because some of its items have already gone out.");
      return;
    }
    setError("");
    const { error: deleteError } = await supabase.from("policy_stock_records").delete().eq("id", record.id);
    if (deleteError) {
      setError(`Could not delete stock record: ${deleteError.message}`);
      return;
    }
    await loadRecords();
  }

  async function deleteOutgoingRecord(record: OutgoingRecord) {
    if (!supabase || !window.confirm("Delete this outgoing record? Its quantity will return to stock.")) return;
    setError("");
    const { error: deleteError } = await supabase.from("policy_outgoing_records").delete().eq("id", record.id);
    if (deleteError) {
      setError(`Could not delete outgoing record: ${deleteError.message}`);
      return;
    }
    await loadRecords();
  }

  function exportCsv() {
    const outgoingColumns = ["Date", "Client name", "Product", "Quantity", "Unit price (base)", "SRP / cost amount", "Total amount", "Remarks"];
    const stockColumns = ["Recorded at", "Policy", "Unit price / base price", "Quantity"];
    const rows = view === "outgoing"
      ? [outgoingColumns, ...filteredOutgoingRecords.map((record) => [
        record.date,
        record.client_name,
        record.product,
        record.quantity,
        record.unit_price,
        record.srp_cost_amount,
        record.total_amount,
        record.remarks,
      ])]
      : [stockColumns, ...filteredStockRecords.map((record) => [
        formatRecordedAt(record.recorded_at),
        record.policy_type,
        record.unit_price,
        record.quantity,
      ])];
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const csv = rows.map((row) => row.map(escape).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    link.download = view === "outgoing" ? "policy-outgoing-records.csv" : "policy-stock-records.csv";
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
              <label className="remember-me">
                <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
                <span>Keep me signed in on this device<small>Your secure session is remembered; your password is not saved by this app.</small></span>
              </label>
              {error && <p className="form-message error-message" role="alert">{error}</p>}
              <button className="primary-button auth-submit" disabled={authLoading}>{authLoading ? "Please wait…" : "Sign in"}<Icon name="arrow" size={16} /></button>
            </form>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className={`app-shell${darkMode ? " dark-mode" : ""}`}>
      <aside className="sidebar">
        <a className="brand-lockup" href="#"><span className="brand-mark"><Icon name="shield" size={22} /></span><span>LOURDEZ</span></a>
        <div className="workspace-label">WORKSPACE</div>
        <button className={`nav-item ${view === "stock" ? "active" : ""}`} onClick={() => { setView("stock"); setQuery(""); }}> <span className="nav-icon"><Icon name="shield" size={17} /></span> Policy stock</button>
        <button className={`nav-item ${view === "outgoing" ? "active" : ""}`} onClick={() => { setView("outgoing"); setQuery(""); }}> <span className="nav-icon"><Icon name="arrow" size={17} /></span> Outgoing items</button>
        <button className={`nav-item ${view === "profit" ? "active" : ""}`} onClick={() => { setView("profit"); setQuery(""); }}> <span className="nav-icon"><Icon name="shield" size={17} /></span> Profit record</button>
        <button className={`nav-item ${view === "credit-debit" ? "active" : ""}`} onClick={() => { setView("credit-debit"); setQuery(""); }}> <span className="nav-icon"><Icon name="arrow" size={17} /></span> Credit-debit</button>
        <button className={`nav-item ${view === "cashbook" ? "active" : ""}`} onClick={() => { setView("cashbook"); setQuery(""); }}> <span className="nav-icon"><Icon name="arrow" size={17} /></span> Cashbook</button>
        <div className="sidebar-bottom">
          <div className="sidebar-help"><span className="help-dot" /><div><strong>All caught up?</strong><span>Your stock records are saved securely.</span></div></div>
          <div className="account-row"><div className="avatar">A</div><div className="account-info"><strong>admin</strong><span>Superadmin</span></div><button className="icon-button logout-button" onClick={handleSignOut} aria-label="Sign out" title="Sign out"><Icon name="logout" size={17} /></button></div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>{view === "stock" ? "Policy stock" : view === "outgoing" ? "Outgoing items" : view === "profit" ? "Profit record" : view === "credit-debit" ? "Credit-debit" : "Cashbook"}</strong></div><div className="topbar-right"><button className="theme-toggle" type="button" role="switch" aria-checked={darkMode} onClick={() => setDarkMode((current) => !current)}><span className="theme-toggle-track"><span /></span><span>{darkMode ? "Dark" : "Light"} mode</span></button><span className="sync-status"><span /> Synced to Supabase</span><div className="top-avatar">A</div></div></header>
        <div className="page-content">
          <div className="mobile-view-switcher" role="tablist" aria-label="Workspace pages">
            <button className={view === "stock" ? "active" : ""} onClick={() => { setView("stock"); setQuery(""); }}>Policy stock</button>
            <button className={view === "outgoing" ? "active" : ""} onClick={() => { setView("outgoing"); setQuery(""); }}>Outgoing</button>
            <button className={view === "profit" ? "active" : ""} onClick={() => { setView("profit"); setQuery(""); }}>Profit</button>
            <button className={view === "credit-debit" ? "active" : ""} onClick={() => { setView("credit-debit"); setQuery(""); }}>Credit</button>
            <button className={view === "cashbook" ? "active" : ""} onClick={() => { setView("cashbook"); setQuery(""); }}>Cashbook</button>
          </div>
          {view === "cashbook" ? <CashbookPage /> : view === "credit-debit" ? <CreditDebitPage /> : <>
          <div className="page-heading">
            <div><p className="eyebrow">{view === "stock" ? "POLICY INVENTORY" : view === "outgoing" ? "POLICY SALES" : "PROFIT SUMMARY"}</p><h1>{view === "stock" ? "Policy stock" : view === "outgoing" ? "Outgoing items" : "Profit record"}</h1><p className="page-subtitle">{view === "stock" ? "Track on-hand quantities for your four policy types." : view === "outgoing" ? "Record policy items issued to clients and follow up on payment." : "Review primary bills, total costs, and profit for outgoing items."}</p></div>
            {view !== "profit" && <button className="primary-button add-button" onClick={view === "stock" ? openNewStock : openNewOutgoing}><Icon name="plus" size={17} /> {view === "stock" ? "Add stock" : "Add outgoing"}</button>}
          </div>

          {error && <div className="banner-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><Icon name="close" size={16} /></button></div>}

          {view !== "profit" && <section className="summary-grid" aria-label="On-hand policy stock">
            {POLICY_TYPES.map((type, index) => (
              <article className="summary-card" key={type}>
                <div className="summary-top"><span className={`summary-icon ${["lavender", "mint", "peach", "mint"][index]}`}><Icon name="shield" size={18} /></span><span className="summary-label">{type.toUpperCase()}</span></div>
                <div className="summary-value">{inventory.get(type) ?? 0}</div>
                <div className="summary-foot">On hand after outgoing</div>
              </article>
            ))}
          </section>}

          {view === "stock" ? (
            <section className="records-section">
              <div className="records-heading"><div><h2>Incoming stock records</h2><p>{totalQuantity} policy items currently on hand.</p></div><button className="secondary-button export-button" onClick={exportCsv} disabled={!filteredStockRecords.length}><Icon name="download" size={16} /> Export CSV</button></div>
              <div className="table-toolbar">
                <label className="search-field"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search policy types…" aria-label="Search policy types" /></label>
                <span className="result-count">{filteredStockRecords.length} {filteredStockRecords.length === 1 ? "record" : "records"}</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>RECORDED AT</th><th>POLICY</th><th>UNIT PRICE (BASE)</th><th>QUANTITY</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {loading ? <tr><td className="table-empty" colSpan={5}><span className="loader" /> Loading stock…</td></tr> :
                      filteredStockRecords.length ? filteredStockRecords.map((record) => (
                        <tr key={record.id}>
                          <td className="date-cell">{formatRecordedAt(record.recorded_at)}</td>
                          <td className="client-cell">{record.policy_type}</td>
                          <td>{formatCurrency(Number(record.unit_price))}</td>
                          <td className="number-cell">{record.quantity}</td>
                          <td><div className="row-actions"><button className="icon-button delete-action" onClick={() => void deleteStockRecord(record)} aria-label={`Delete ${record.policy_type} stock record`} title="Delete"><Icon name="trash" size={15} /></button></div></td>
                        </tr>
                      )) : <tr><td className="table-empty" colSpan={5}><div className="empty-state"><span className="empty-icon"><Icon name="shield" size={21} /></span><strong>{query ? "No matching records" : "Your stock desk is ready"}</strong><span>{query ? "Try another search." : "Add your first policy stock record to get started."}</span>{!query && <button className="text-button" onClick={openNewStock}><Icon name="plus" size={15} /> Add first stock record</button>}</div></td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="table-caption"><span><span className="secure-dot" /> Outgoing items reduce the on-hand quantity</span><span>Stock dates recorded automatically</span></div>
            </section>
          ) : view === "outgoing" ? (
            <>
            <div className="chart-toggle-toolbar" role="group" aria-label="Outgoing chart visibility">
              <span>Charts</span>
              <button type="button" aria-pressed={showDailyChart} onClick={() => setShowDailyChart((visible) => !visible)}>Quantity sold over time</button>
              <button type="button" aria-pressed={showPolicyChart} onClick={() => setShowPolicyChart((visible) => !visible)}>Total sold by policy</button>
            </div>
            {(showDailyChart || showPolicyChart) && <section className={`sales-chart-grid${showDailyChart !== showPolicyChart ? " single-chart" : ""}`} aria-label="Outgoing quantity charts">
              {showDailyChart && <article className="sales-chart-card">
                <div className="chart-heading"><div><h2>Quantity sold over time</h2><p>Last 14 days · {totalSold} items total</p></div></div>
                <div className="daily-chart" role="img" aria-label={`Quantity sold by day for the last 14 days. ${dailySales.map((day) => `${formatDate(day.key)}: ${day.quantity}`).join(", ")}`}>
                  {dailySales.map((day) => (
                    <div className="chart-day" key={day.key} title={`${formatDate(day.key)}: ${day.quantity} sold`}>
                      <span className="chart-day-value">{day.quantity || ""}</span>
                      <div className="chart-bar-plot"><span className="chart-bar-fill" style={{ height: `${(day.quantity / maxDailySales) * 100}%` }} /></div>
                      <span className="chart-day-label">{day.label}</span>
                    </div>
                  ))}
                </div>
                <p className="chart-axis-caption">Date of outgoing record</p>
              </article>}
              {showPolicyChart && <article className="sales-chart-card">
                <div className="chart-heading"><div><h2>Total sold by policy</h2><p>{totalSold} items across all records</p></div></div>
                <div className="policy-chart">
                  {POLICY_TYPES.map((policy) => {
                    const quantity = soldByPolicy.get(policy) ?? 0;
                    return (
                      <div className="policy-chart-row" key={policy}>
                        <div className="policy-chart-label"><span>{policy}</span><strong>{quantity}</strong></div>
                        <div className="policy-chart-track"><span style={{ width: `${(quantity / maxPolicySales) * 100}%` }} /></div>
                      </div>
                    );
                  })}
                </div>
              </article>}
            </section>}
            <section className="records-section">
              <div className="records-heading"><div><h2>Outgoing records</h2><p>Search, update, and track each policy issue and its payment status.</p></div><button className="secondary-button export-button" onClick={exportCsv} disabled={!filteredOutgoingRecords.length}><Icon name="download" size={16} /> Export CSV</button></div>
              <div className="table-toolbar">
                <label className="search-field"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search client, policy, or status…" aria-label="Search outgoing records" /></label>
                <select className="status-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} aria-label="Filter by payment status"><option>All statuses</option><option>Paid</option><option>Unpaid</option></select>
                <span className="result-count">{filteredOutgoingRecords.length} {filteredOutgoingRecords.length === 1 ? "record" : "records"}</span>
              </div>
              <div className="table-wrap">
                <table className="wide-table">
                  <thead><tr><th>DATE</th><th>CLIENT NAME</th><th>PRODUCT</th><th>QTY</th><th>UNIT PRICE (BASE)</th><th>SRP / COST</th><th>TOTAL AMOUNT</th><th>REMARKS</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {loading ? <tr><td className="table-empty" colSpan={9}><span className="loader" /> Loading outgoing records…</td></tr> :
                      filteredOutgoingRecords.length ? filteredOutgoingRecords.map((record) => (
                        <tr key={record.id}>
                          <td className="date-cell">{formatDate(record.date)}</td>
                          <td className="client-cell">{record.client_name}</td>
                          <td>{record.product}</td>
                          <td className="number-cell">{record.quantity}</td>
                          <td>{formatCurrency(Number(record.unit_price))}</td>
                          <td>{formatCurrency(Number(record.srp_cost_amount))}</td>
                          <td className="total-cell">{formatCurrency(Number(record.total_amount))}</td>
                          <td><span className={`status-pill ${record.remarks.toLowerCase()}`}><span />{record.remarks}</span></td>
                          <td><div className="row-actions"><button className="icon-button" onClick={() => openEditOutgoing(record)} aria-label={`Edit outgoing record for ${record.client_name}`} title="Edit"><Icon name="edit" size={15} /></button><button className="icon-button delete-action" onClick={() => void deleteOutgoingRecord(record)} aria-label={`Delete outgoing record for ${record.client_name}`} title="Delete"><Icon name="trash" size={15} /></button></div></td>
                        </tr>
                      )) : <tr><td className="table-empty" colSpan={9}><div className="empty-state"><span className="empty-icon"><Icon name="shield" size={21} /></span><strong>{query || statusFilter !== "All statuses" ? "No matching records" : "No outgoing items yet"}</strong><span>{query || statusFilter !== "All statuses" ? "Try another search or filter." : "Record your first policy item going out."}</span>{!query && statusFilter === "All statuses" && <button className="text-button" onClick={openNewOutgoing}><Icon name="plus" size={15} /> Add outgoing item</button>}</div></td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="table-caption"><span><span className="secure-dot" /> Outgoing quantity is deducted from stock</span><span>Dates recorded automatically</span></div>
            </section>
            </>
          ) : (
            <>
              <div className="profit-controls">
                <label className="profit-month-filter">
                  Filter by month
                  <select value={profitMonth} onChange={(event) => setProfitMonth(event.target.value)}>
                    <option value="all">All months</option>
                    {availableProfitMonths.map((month) => (
                      <option key={month} value={month}>
                        {new Date(`${month}-01T00:00:00`).toLocaleDateString("en-PH", {
                          month: "long",
                          year: "numeric",
                        })}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="chart-toggle-toolbar profit-chart-toggle" role="group" aria-label="Profit chart visibility">
                  <span>Charts</span>
                  <button type="button" aria-pressed={showProfitChart} onClick={() => setShowProfitChart((visible) => !visible)}>
                    {showProfitChart ? "Hide by-policy chart" : "Show by-policy chart"}
                  </button>
                  <button type="button" aria-pressed={showProfitTimeChart} onClick={() => setShowProfitTimeChart((visible) => !visible)}>
                    {showProfitTimeChart ? "Hide time chart" : "Show time chart"}
                  </button>
                </div>
              </div>
              {showProfitChart && <section className="sales-chart-card profit-chart-card" aria-label="Profit amounts by policy">
                <div className="chart-heading">
                  <div><h2>Profit breakdown by policy</h2><p>Primary bill, total cost, and profit for outgoing items</p></div>
                </div>
                <div className="profit-chart-legend" aria-hidden="true">
                  <span><i className="profit-legend-primary" />Primary bill</span>
                  <span><i className="profit-legend-cost" />Total cost</span>
                  <span><i className="profit-legend-profit" />Profit</span>
                </div>
                <div className="profit-chart">
                  {POLICY_TYPES.map((policy) => {
                    const amounts = profitByPolicy.get(policy) ?? { primaryBill: 0, totalCost: 0, profit: 0 };
                    return (
                      <div className="profit-chart-row" key={policy}>
                        <strong>{policy}</strong>
                        {([
                          ["Primary bill", amounts.primaryBill, "primary"],
                          ["Total cost", amounts.totalCost, "cost"],
                          ["Profit", amounts.profit, "profit"],
                        ] as const).map(([label, amount, kind]) => {
                          const width = Math.abs(amount) / maxProfitChartValue * 50;
                          return (
                            <div className="profit-chart-measure" key={label}>
                              <span>{label}</span>
                              <div className="profit-chart-track" role="img" aria-label={`${policy} ${label}: ${formatCurrency(amount)}`}>
                                <i className="profit-chart-zero" />
                                <i
                                  className={`profit-chart-bar ${kind}${amount < 0 ? " negative" : ""}`}
                                  style={{
                                    left: amount < 0 ? `${50 - width}%` : "50%",
                                    width: `${width}%`,
                                  }}
                                />
                              </div>
                              <strong>{formatCurrency(amount)}</strong>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </section>}
              {showProfitTimeChart && <section className="sales-chart-card profit-chart-card" aria-label={`${profitPeriod} profit totals`}>
                <div className="chart-heading">
                  <div><h2>Profit over time</h2><p>Profit totals grouped by {profitPeriod === "weekly" ? "week" : profitPeriod === "monthly" ? "month" : profitPeriod === "quarterly" ? "quarter" : "year"}</p></div>
                </div>
                <div className="chart-toggle-toolbar profit-period-toggle" role="group" aria-label="Profit chart time period">
                  {(["weekly", "monthly", "quarterly", "yearly"] as const).map((period) => (
                    <button
                      key={period}
                      type="button"
                      aria-pressed={profitPeriod === period}
                      onClick={() => setProfitPeriod(period)}
                    >
                      {period.charAt(0).toUpperCase() + period.slice(1)}
                    </button>
                  ))}
                </div>
                {profitByPeriod.length ? <div className="period-profit-chart">
                  {profitByPeriod.map(({ key, label, profit }) => {
                    const width = Math.abs(profit) / maxPeriodProfit * 50;
                    return (
                      <div className="period-profit-row" key={key}>
                        <strong>{label}</strong>
                        <div className="profit-chart-track" role="img" aria-label={`${label} profit: ${formatCurrency(profit)}`}>
                          <i className="profit-chart-zero" />
                          <i
                            className={`profit-chart-bar profit${profit < 0 ? " negative" : ""}`}
                            style={{ left: profit < 0 ? `${50 - width}%` : "50%", width: `${width}%` }}
                          />
                        </div>
                        <span>{formatCurrency(profit)}</span>
                      </div>
                    );
                  })}
                </div> : <div className="period-profit-empty">No profit records for this month filter.</div>}
              </section>}
              <section className="summary-grid profit-summary" aria-label="Profit totals">
                <article className="summary-card">
                  <div className="summary-top"><span className="summary-label">TOTAL PRIMARY BILL</span></div>
                  <div className="summary-value">{formatCurrency(profitTotals.primaryBill)}</div>
                  <div className="summary-foot">Quantity × unit/base price</div>
                </article>
                <article className="summary-card">
                  <div className="summary-top"><span className="summary-label">TOTAL COST</span></div>
                  <div className="summary-value">{formatCurrency(profitTotals.totalCost)}</div>
                  <div className="summary-foot">Quantity × SRP / cost amount</div>
                </article>
                <article className="summary-card">
                  <div className="summary-top"><span className="summary-label">PROFIT</span></div>
                  <div className="summary-value">{formatCurrency(profitTotals.profit)}</div>
                  <div className="summary-foot">Total cost − primary bill</div>
                </article>
              </section>
              <section className="records-section">
                <div className="records-heading">
                  <div><h2>Profit records</h2><p>Each row is calculated from its outgoing quantity and prices.</p></div>
                </div>
                <div className="table-wrap">
                  <table className="profit-table">
                    <thead><tr><th>DATE</th><th>CLIENT NAME</th><th>POLICY</th><th>QTY</th><th>UNIT PRICE (BASE)</th><th>PRIMARY BILL</th><th>SRP / COST</th><th>TOTAL COST</th><th>PROFIT</th></tr></thead>
                    <tbody>
                      {loading ? <tr><td className="table-empty" colSpan={9}><span className="loader" /> Loading profit records…</td></tr> :
                        filteredProfitRecords.length ? filteredProfitRecords.map((record) => (
                          <tr key={record.id}>
                            <td className="date-cell">{formatDate(record.date)}</td>
                            <td className="client-cell">{record.client_name}</td>
                            <td>{record.product}</td>
                            <td className="number-cell">{record.quantity}</td>
                            <td>{formatCurrency(Number(record.unit_price))}</td>
                            <td>{formatCurrency(record.primaryBill)}</td>
                            <td>{formatCurrency(Number(record.srp_cost_amount))}</td>
                            <td>{formatCurrency(record.totalCost)}</td>
                            <td className="total-cell">{formatCurrency(record.profit)}</td>
                          </tr>
                        )) : <tr><td className="table-empty" colSpan={9}><div className="empty-state"><span className="empty-icon"><Icon name="shield" size={21} /></span><strong>{profitMonth === "all" ? "No profit records yet" : "No profit records for this month"}</strong><span>{profitMonth === "all" ? "Outgoing records will appear here with their calculated totals." : "Choose another month or select all months."}</span></div></td></tr>}
                    </tbody>
                  </table>
                </div>
                <div className="table-caption"><span>Primary bill = quantity × unit/base price</span><span>Profit = total cost − primary bill</span></div>
              </section>
            </>
          )}
          <footer className="page-footer">Made for a more organized workday <span>✦</span></footer>
          </>}
        </div>
      </section>

      {modalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
        <section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          {view === "stock" ? (
            <>
              <div className="modal-heading"><div><p className="eyebrow">ADD TO YOUR STOCK</p><h2 id="modal-title">New stock record</h2><p>Date and time are added automatically.</p></div><button className="icon-button modal-close" onClick={() => setModalOpen(false)} aria-label="Close"><Icon name="close" size={19} /></button></div>
              <form onSubmit={saveStockRecord}>
                <div className="form-grid">
                  <label className="full-field">Policy type<select value={stockForm.policy_type} onChange={(event) => setStockForm({ ...stockForm, policy_type: event.target.value as PolicyType })}>{POLICY_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
                  <label>Unit price / base price (₱)<input type="number" min="0" step="0.01" value={stockForm.unit_price} onChange={(event) => setStockForm({ ...stockForm, unit_price: event.target.value === "" ? "" : Number(event.target.value) })} required /></label>
                  <label className="full-field">Quantity<input type="number" min="1" step="1" value={stockForm.quantity} onChange={(event) => setStockForm({ ...stockForm, quantity: Number(event.target.value) })} required /></label>
                </div>
                <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : "Save record"}<Icon name="arrow" size={15} /></button></div>
              </form>
            </>
          ) : (
            <>
              <div className="modal-heading"><div><p className="eyebrow">{editingOutgoingId ? "UPDATE OUTGOING ITEM" : "RECORD AN OUTGOING ITEM"}</p><h2 id="modal-title">{editingOutgoingId ? "Edit outgoing record" : "New outgoing record"}</h2><p>Date is recorded automatically when saved.</p></div><button className="icon-button modal-close" onClick={() => setModalOpen(false)} aria-label="Close"><Icon name="close" size={19} /></button></div>
              <form onSubmit={saveOutgoingRecord}>
                <div className="form-grid">
                  <label className="full-field">Client name<input value={outgoingForm.client_name} onChange={(event) => setOutgoingForm({ ...outgoingForm, client_name: event.target.value })} maxLength={120} required /></label>
                  <div className="full-field policy-picker">
                    <span>Choose policy</span>
                    <div className="policy-picker-buttons" role="group" aria-label="Filter stock batches by policy">
                      {POLICY_TYPES.map((policy) => (
                        <button
                          key={policy}
                          type="button"
                          className="chart-toggle-button"
                          aria-pressed={outgoingForm.product === policy}
                          onClick={() => setOutgoingForm({
                            ...outgoingForm,
                            product: policy,
                            stock_record_id: "",
                            unit_price: 0,
                            quantity: 1,
                          })}
                        >
                          {policy}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="full-field">Choose stock batch<select value={outgoingForm.stock_record_id} onChange={(event) => {
                    const selectedStock = stockRecords.find((record) => record.id === event.target.value);
                    if (!selectedStock) {
                      setOutgoingForm({ ...outgoingForm, stock_record_id: "", unit_price: 0 });
                      return;
                    }
                    const available = availableQuantityForStock(selectedStock.id, editingOutgoingId ?? undefined);
                    setOutgoingForm({
                      ...outgoingForm,
                      stock_record_id: selectedStock.id,
                      product: selectedStock.policy_type,
                      unit_price: Number(selectedStock.unit_price),
                      quantity: Math.min(outgoingForm.quantity, available),
                    });
                  }} required>
                    <option value="">Select a {outgoingForm.product.toLowerCase()} batch</option>
                    {stockRecords.filter((record) =>
                      record.policy_type === outgoingForm.product &&
                      availableQuantityForStock(record.id, editingOutgoingId ?? undefined) > 0,
                    ).map((record) => {
                      const available = availableQuantityForStock(record.id, editingOutgoingId ?? undefined);
                      return <option key={record.id} value={record.id}>
                        {record.policy_type} · {formatCurrency(Number(record.unit_price))} · {available} available · {formatRecordedAt(record.recorded_at)}
                      </option>;
                    })}
                  </select></label>
                  <label>Quantity<input type="number" min="1" step="1" value={outgoingForm.quantity} onChange={(event) => setOutgoingForm({ ...outgoingForm, quantity: Number(event.target.value) })} required /></label>
                  <label>Unit price / base price (₱)<output className="readonly-price" aria-label={`Unit price / base price: ${formatCurrency(Number(outgoingForm.unit_price))}`}>{formatCurrency(Number(outgoingForm.unit_price))}</output></label>
                  <label>SRP / cost amount (₱)<input type="number" min="0" step="0.01" value={outgoingForm.srp_cost_amount} onChange={(event) => setOutgoingForm({ ...outgoingForm, srp_cost_amount: Number(event.target.value) })} required /></label>
                  <label>Remarks<select value={outgoingForm.remarks} onChange={(event) => setOutgoingForm({ ...outgoingForm, remarks: event.target.value as PaymentStatus })}><option>Unpaid</option><option>Paid</option></select></label>
                </div>
                <div className="calculated-total"><span>Total amount <small>Quantity × SRP / cost amount</small></span><strong>{formatCurrency(Number(outgoingForm.quantity) * Number(outgoingForm.srp_cost_amount))}</strong></div>
                <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : editingOutgoingId ? "Save changes" : "Save outgoing"}<Icon name="arrow" size={15} /></button></div>
              </form>
            </>
          )}
        </section>
      </div>}
    </main>
  );
}
