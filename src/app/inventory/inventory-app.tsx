"use client";

import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  CalendarClock,
  ChevronRight,
  Download,
  FileClock,
  FilePlus2,
  History,
  Import,
  IndianRupee,
  LoaderCircle,
  LogOut,
  PackageCheck,
  Pill,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TriangleAlert,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import Papa from "papaparse";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { calculatePurchasePrice, formatCurrency, formatQuantity } from "@/lib/pricing";

type MedicineFilter = "all" | "low" | "expiring" | "expired" | "missing";

type MedicineSummary = {
  id: string;
  name: string;
  company: string;
  category: string;
  strength: string;
  form: string;
  packDescription: string;
  unitsPerPack: number;
  reorderLevel: number;
  stock: number;
  batchCount: number;
  nearestExpiry: string | null;
  latestBillRate: number | null;
  latestEffectiveCost: number | null;
  latestMrp: number | null;
  latestBillDate: string | null;
  latestInvoice: string;
  latestSupplier: string;
  latestBatch: string;
  source: string;
};

type DashboardSummary = {
  totalMedicines: number;
  inventoryValue: number;
  lowStock: number;
  expiringSoon: number;
  expiredStock: number;
  missingPrice: number;
};

type InventoryResponse = {
  items: MedicineSummary[];
  summary: DashboardSummary;
};

type DetailBatch = {
  id: string;
  batch_number: string;
  expiry_date: string | null;
  quantity_on_hand: number;
  purchase_line_id: string | null;
  created_at: string;
};

type DetailPurchase = {
  id: string;
  batch_number: string;
  expiry_date: string | null;
  purchased_quantity: number;
  free_quantity: number;
  bill_rate: number;
  discount_percent: number;
  gst_percent: number;
  mrp: number;
  final_line_total: number;
  effective_cost: number;
  invoice_number: string;
  bill_date: string;
  source: "manual" | "legacy";
  supplier_name: string;
};

type DetailMovement = {
  id: string;
  movement_type: string;
  quantity_delta: number;
  reason: string;
  created_at: string;
  batch_number: string;
};

type MedicineDetail = {
  medicine: Record<string, string | number | null>;
  batches: DetailBatch[];
  purchases: DetailPurchase[];
  movements: DetailMovement[];
  audit: Array<Record<string, unknown>>;
};

type Notice = { type: "success" | "error"; message: string } | null;

const emptySummary: DashboardSummary = {
  totalMedicines: 0,
  inventoryValue: 0,
  lowStock: 0,
  expiringSoon: 0,
  expiredStock: 0,
  missingPrice: 0,
};

const filterLabels: Array<{ id: MedicineFilter; label: string }> = [
  { id: "all", label: "All medicines" },
  { id: "low", label: "Low stock" },
  { id: "expiring", label: "Expiring soon" },
  { id: "expired", label: "Expired stock" },
  { id: "missing", label: "Missing price" },
];

function localToday() {
  const today = new Date();
  const offset = today.getTimezoneOffset() * 60_000;
  return new Date(today.getTime() - offset).toISOString().slice(0, 10);
}

function displayDate(value?: string | null) {
  if (!value) return "—";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function daysUntil(value?: string | null) {
  if (!value) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const date = new Date(`${value}T00:00:00`);
  return Math.ceil((date.getTime() - today.getTime()) / 86_400_000);
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    window.location.href = "/login";
    throw new Error("Your session has expired.");
  }
  if (!response.ok) throw new Error(data.error || "The request could not be completed.");
  return data as T;
}

export default function InventoryApp() {
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MedicineFilter>("all");
  const [data, setData] = useState<InventoryResponse>({ items: [], summary: emptySummary });
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [notice, setNotice] = useState<Notice>(null);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [detailMedicine, setDetailMedicine] = useState<MedicineSummary | null>(null);
  const [adjustMedicine, setAdjustMedicine] = useState<MedicineSummary | null>(null);

  const loadInventory = useCallback(async (q: string, selectedFilter: MedicineFilter) => {
    setLoading(true);
    setPageError("");
    try {
      const next = await requestJson<InventoryResponse>(
        `/api/medicines?q=${encodeURIComponent(q)}&filter=${selectedFilter}&limit=250`,
      );
      setData(next);
      setActiveIndex(0);
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : "Unable to load inventory.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => loadInventory(query, filter), 180);
    return () => window.clearTimeout(timer);
  }, [query, filter, loadInventory]);

  useEffect(() => {
    const connected = () => setOnline(true);
    const disconnected = () => setOnline(false);
    window.addEventListener("online", connected);
    window.addEventListener("offline", disconnected);
    return () => {
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", disconnected);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  function notify(message: string, type: "success" | "error" = "success") {
    setNotice({ message, type });
  }

  function refresh(message?: string) {
    loadInventory(query, filter);
    if (message) notify(message);
  }

  function handleSearchKeys(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!data.items.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, data.items.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      setDetailMedicine(data.items[activeIndex]);
    }
  }

  const title = query ? `Results for “${query}”` : filterLabels.find((item) => item.id === filter)?.label;

  return (
    <main className="inventory-page">
      <header className="app-header">
        <div className="app-brand">
          <span className="app-logo">
            <Pill size={22} strokeWidth={2.5} />
          </span>
          <span>
            <strong>MediStock</strong>
            <small>Online inventory</small>
          </span>
        </div>
        <div className="header-actions">
          <span className={`connection-pill ${online ? "online" : "offline"}`}>
            {online ? <Wifi size={14} /> : <WifiOff size={14} />}
            <span>{online ? "Online" : "Offline"}</span>
          </span>
          <button className="icon-button" onClick={logout} title="Lock and sign out" aria-label="Lock and sign out">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <section className="inventory-shell">
        <div className="hero-row">
          <div>
            <p className="eyebrow">Today’s purchase-price desk</p>
            <h1>Find the billed cost in seconds.</h1>
            <p className="hero-copy">
              Search a medicine to see exactly what the shop last paid, plus every earlier supplier price.
            </p>
          </div>
          <button className="button button-primary hero-action" onClick={() => setPurchaseOpen(true)}>
            <FilePlus2 size={18} />
            Add purchase bill
          </button>
        </div>

        <div className="search-panel">
          <Search className="search-icon" size={24} />
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleSearchKeys}
            autoFocus
            placeholder="Type medicine, company or batch number…"
            aria-label="Search medicines"
            role="combobox"
            aria-expanded={Boolean(query && data.items.length)}
            aria-controls="medicine-results"
            aria-activedescendant={data.items[activeIndex] ? `medicine-${data.items[activeIndex].id}` : undefined}
          />
          {query ? (
            <button className="clear-search" onClick={() => setQuery("")} aria-label="Clear search">
              <X size={18} />
            </button>
          ) : (
            <span className="search-hint">Enter to open</span>
          )}
        </div>

        <section className="stats-grid" aria-label="Inventory summary">
          <StatCard
            icon={<Boxes />}
            label="Medicines"
            value={data.summary.totalMedicines.toLocaleString("en-IN")}
            note="unique items"
            tone="teal"
          />
          <StatCard
            icon={<IndianRupee />}
            label="Inventory value"
            value={formatCurrency(data.summary.inventoryValue)}
            note="latest effective cost"
            tone="blue"
          />
          <StatCard
            icon={<AlertTriangle />}
            label="Low stock"
            value={String(data.summary.lowStock)}
            note="at or below reorder"
            tone="amber"
          />
          <StatCard
            icon={<CalendarClock />}
            label="Expiring soon"
            value={String(data.summary.expiringSoon)}
            note={`${data.summary.expiredStock} already expired`}
            tone="rose"
          />
        </section>

        <div className="inventory-toolbar">
          <div className="filter-list" aria-label="Inventory filters">
            {filterLabels.map((item) => (
              <button
                key={item.id}
                className={filter === item.id ? "filter-chip active" : "filter-chip"}
                onClick={() => setFilter(item.id)}
                aria-pressed={filter === item.id}
              >
                {item.label}
                {item.id === "missing" && data.summary.missingPrice > 0 ? (
                  <span>{data.summary.missingPrice}</span>
                ) : null}
              </button>
            ))}
          </div>
          <div className="secondary-actions">
            <button className="button button-quiet" onClick={() => setImportOpen(true)}>
              <Import size={17} />
              Import old CSV
            </button>
            <a className="button button-quiet" href="/api/export?type=inventory">
              <Download size={17} />
              Inventory CSV
            </a>
            <a className="button button-quiet" href="/api/export?type=history">
              <FileClock size={17} />
              Price history
            </a>
          </div>
        </div>

        <section className="results-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Medicine inventory</p>
              <h2>{title}</h2>
            </div>
            <span className="result-count">{data.items.length} shown</span>
          </div>

          {pageError ? (
            <div className="state-card error-state">
              <TriangleAlert size={26} />
              <div>
                <strong>Inventory could not be loaded</strong>
                <p>{pageError}</p>
              </div>
              <button className="button button-quiet" onClick={() => loadInventory(query, filter)}>
                Try again
              </button>
            </div>
          ) : loading ? (
            <div className="state-card">
              <LoaderCircle className="spin" size={26} />
              <span>Checking the latest bill prices…</span>
            </div>
          ) : data.items.length ? (
            <div id="medicine-results" className="medicine-list" role="listbox" aria-label="Medicine search results">
              {data.items.map((medicine, index) => (
                <MedicineRow
                  key={medicine.id}
                  medicine={medicine}
                  active={index === activeIndex && Boolean(query)}
                  onOpen={() => setDetailMedicine(medicine)}
                  onAdjust={() => setAdjustMedicine(medicine)}
                />
              ))}
            </div>
          ) : (
            <div className="empty-inventory">
              <span className="empty-icon">
                <Search size={28} />
              </span>
              <h3>No medicine matches this search</h3>
              <p>Try a shorter name, company, or batch number—or add it from a new purchase bill.</p>
              <button className="button button-primary" onClick={() => setPurchaseOpen(true)}>
                <Plus size={17} />
                Add purchase bill
              </button>
            </div>
          )}
        </section>
      </section>

      {purchaseOpen ? (
        <PurchaseDialog
          onClose={() => setPurchaseOpen(false)}
          onSaved={(message) => {
            setPurchaseOpen(false);
            refresh(message);
          }}
        />
      ) : null}
      {detailMedicine ? (
        <MedicineDetailDialog
          medicine={detailMedicine}
          onClose={() => setDetailMedicine(null)}
          onAdjust={() => {
            setAdjustMedicine(detailMedicine);
            setDetailMedicine(null);
          }}
          onChanged={() => refresh("Purchase price corrected and recorded in the audit history.")}
        />
      ) : null}
      {adjustMedicine ? (
        <StockAdjustmentDialog
          medicine={adjustMedicine}
          onClose={() => setAdjustMedicine(null)}
          onSaved={() => {
            setAdjustMedicine(null);
            refresh("Stock adjustment recorded.");
          }}
        />
      ) : null}
      {importOpen ? (
        <LegacyImportDialog
          onClose={() => setImportOpen(false)}
          onImported={(message) => {
            setImportOpen(false);
            refresh(message);
          }}
        />
      ) : null}

      {notice ? (
        <div className={`toast ${notice.type}`} role="status">
          {notice.type === "success" ? <ShieldCheck size={19} /> : <TriangleAlert size={19} />}
          <span>{notice.message}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss notification">
            <X size={16} />
          </button>
        </div>
      ) : null}
    </main>
  );
}

function StatCard({
  icon,
  label,
  value,
  note,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  note: string;
  tone: string;
}) {
  return (
    <article className={`stat-card ${tone}`}>
      <div className="stat-icon">{icon}</div>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
        <small>{note}</small>
      </div>
    </article>
  );
}

function MedicineRow({
  medicine,
  active,
  onOpen,
  onAdjust,
}: {
  medicine: MedicineSummary;
  active: boolean;
  onOpen: () => void;
  onAdjust: () => void;
}) {
  const perUnit =
    medicine.latestBillRate !== null && medicine.unitsPerPack > 0
      ? medicine.latestBillRate / medicine.unitsPerPack
      : null;
  const margin =
    medicine.latestMrp !== null &&
    medicine.latestEffectiveCost !== null &&
    medicine.latestEffectiveCost > 0
      ? ((medicine.latestMrp - medicine.latestEffectiveCost) / medicine.latestEffectiveCost) * 100
      : null;
  const expiryDays = daysUntil(medicine.nearestExpiry);
  const expired = expiryDays !== null && expiryDays < 0;
  const expiring = expiryDays !== null && expiryDays >= 0 && expiryDays <= 30;
  const lowStock = medicine.stock <= medicine.reorderLevel;

  return (
    <article
      id={`medicine-${medicine.id}`}
      className={`medicine-row ${active ? "keyboard-active" : ""}`}
      role="option"
      aria-selected={active}
    >
      <button className="medicine-main" onClick={onOpen}>
        <span className="medicine-identity">
          <span className="medicine-glyph">
            <Pill size={19} />
          </span>
          <span>
            <strong>{medicine.name}</strong>
            <small>
              {[medicine.company, medicine.strength, medicine.packDescription]
                .filter(Boolean)
                .join(" · ") || medicine.category}
            </small>
            <span className="tag-row">
              <span className="mini-tag">{medicine.category}</span>
              {medicine.source === "legacy" ? <span className="mini-tag legacy">Legacy price</span> : null}
              {lowStock ? <span className="mini-tag warning">Low stock</span> : null}
              {expired ? <span className="mini-tag danger">Expired stock</span> : null}
              {!expired && expiring ? <span className="mini-tag warning">Expires soon</span> : null}
            </span>
          </span>
        </span>

        <span className="price-block">
          <small>Latest bill rate</small>
          <strong>{formatCurrency(medicine.latestBillRate)}</strong>
          <span>{perUnit === null ? "No price recorded" : `${formatCurrency(perUnit)} per unit`}</span>
        </span>

        <span className="supplier-block">
          <small>Last purchased from</small>
          <strong>{medicine.latestSupplier || (medicine.source === "legacy" ? "Legacy import" : "—")}</strong>
          <span>
            {medicine.latestInvoice || "No invoice"} · {displayDate(medicine.latestBillDate)}
          </span>
        </span>

        <span className="stock-block">
          <small>Stock</small>
          <strong>{formatQuantity(medicine.stock)} packs</strong>
          <span>
            {medicine.batchCount} batch{medicine.batchCount === 1 ? "" : "es"}
            {medicine.nearestExpiry ? ` · ${displayDate(medicine.nearestExpiry)}` : ""}
          </span>
        </span>

        <span className="margin-block">
          <small>Margin</small>
          <strong>{margin === null ? "—" : `${margin.toFixed(1)}%`}</strong>
          <span>MRP {formatCurrency(medicine.latestMrp)}</span>
        </span>

        <ChevronRight className="row-chevron" size={20} />
      </button>
      <button className="adjust-row-button" onClick={onAdjust} title="Adjust stock">
        <ArrowDownUp size={15} />
        Adjust
      </button>
    </article>
  );
}

function Modal({
  title,
  eyebrow,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`modal ${wide ? "modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-header">
          <div>
            {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
            <h2>{title}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

type PurchaseLineDraft = {
  key: string;
  medicineId: string;
  medicineName: string;
  company: string;
  category: string;
  strength: string;
  form: string;
  packDescription: string;
  unitsPerPack: string;
  reorderLevel: string;
  batchNumber: string;
  expiryDate: string;
  purchasedQuantity: string;
  freeQuantity: string;
  billRate: string;
  discountPercent: string;
  gstPercent: string;
  mrp: string;
};

function freshLine(): PurchaseLineDraft {
  return {
    key: crypto.randomUUID(),
    medicineId: "",
    medicineName: "",
    company: "",
    category: "Tablet",
    strength: "",
    form: "",
    packDescription: "1 strip",
    unitsPerPack: "10",
    reorderLevel: "5",
    batchNumber: "",
    expiryDate: "",
    purchasedQuantity: "1",
    freeQuantity: "0",
    billRate: "",
    discountPercent: "0",
    gstPercent: "0",
    mrp: "",
  };
}

function PurchaseDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [gstNumber, setGstNumber] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [billDate, setBillDate] = useState(localToday());
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<PurchaseLineDraft[]>([freshLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const grandTotal = useMemo(
    () =>
      lines.reduce(
        (total, line) =>
          total +
          calculatePurchasePrice({
            purchasedQuantity: Number(line.purchasedQuantity),
            freeQuantity: Number(line.freeQuantity),
            billRate: Number(line.billRate),
            discountPercent: Number(line.discountPercent),
            gstPercent: Number(line.gstPercent),
          }).finalLineTotal,
        0,
      ),
    [lines],
  );

  function updateLine(key: string, patch: Partial<PurchaseLineDraft>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const result = await requestJson<{ duplicateMatches: Array<{ entered: string; matched: string }> }>(
        "/api/purchases",
        {
          method: "POST",
          body: JSON.stringify({
            supplier: { name: supplierName, phone: supplierPhone, gstNumber },
            invoiceNumber,
            billDate,
            notes,
            lines: lines.map((line) => ({
              ...line,
              key: undefined,
              medicineId: line.medicineId || null,
              unitsPerPack: Number(line.unitsPerPack),
              reorderLevel: Number(line.reorderLevel),
              purchasedQuantity: Number(line.purchasedQuantity),
              freeQuantity: Number(line.freeQuantity),
              billRate: Number(line.billRate),
              discountPercent: Number(line.discountPercent),
              gstPercent: Number(line.gstPercent),
              mrp: Number(line.mrp),
              expiryDate: line.expiryDate || null,
            })),
          }),
        },
      );
      const matchNote = result.duplicateMatches.length
        ? ` ${result.duplicateMatches.length} matching medicine record was reused.`
        : "";
      onSaved(`Purchase bill saved and stock increased.${matchNote}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save the bill.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Add purchase bill" eyebrow="Manual supplier entry" onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="modal-body">
          <section className="form-section">
            <div className="form-section-heading">
              <span className="step-number">1</span>
              <div>
                <h3>Supplier and invoice</h3>
                <p>Record the bill exactly as received.</p>
              </div>
            </div>
            <div className="form-grid four">
              <Field label="Supplier name" required>
                <input value={supplierName} onChange={(event) => setSupplierName(event.target.value)} required />
              </Field>
              <Field label="Invoice number">
                <input value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} />
              </Field>
              <Field label="Bill date" required>
                <input type="date" value={billDate} onChange={(event) => setBillDate(event.target.value)} required />
              </Field>
              <Field label="Supplier phone">
                <input value={supplierPhone} onChange={(event) => setSupplierPhone(event.target.value)} />
              </Field>
              <Field label="Supplier GST number">
                <input value={gstNumber} onChange={(event) => setGstNumber(event.target.value.toUpperCase())} />
              </Field>
              <Field label="Notes" className="span-three">
                <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional bill notes" />
              </Field>
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-heading">
              <span className="step-number">2</span>
              <div>
                <h3>Medicines on this bill</h3>
                <p>The printed rate stays unchanged; effective cost is calculated separately.</p>
              </div>
            </div>
            <div className="purchase-lines">
              {lines.map((line, index) => (
                <PurchaseLineEditor
                  key={line.key}
                  index={index}
                  line={line}
                  onChange={(patch) => updateLine(line.key, patch)}
                  onRemove={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                  canRemove={lines.length > 1}
                />
              ))}
            </div>
            <button type="button" className="button button-quiet add-line" onClick={() => setLines((current) => [...current, freshLine()])}>
              <Plus size={17} />
              Add another medicine
            </button>
          </section>
        </div>
        <footer className="modal-footer purchase-footer">
          <div className="bill-total">
            <small>Calculated invoice total</small>
            <strong>{formatCurrency(grandTotal)}</strong>
          </div>
          {error ? <p className="form-error footer-error">{error}</p> : null}
          <button type="button" className="button button-quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button button-primary" disabled={saving}>
            {saving ? <LoaderCircle className="spin" size={18} /> : <PackageCheck size={18} />}
            {saving ? "Saving bill…" : "Save bill & add stock"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function PurchaseLineEditor({
  line,
  index,
  onChange,
  onRemove,
  canRemove,
}: {
  line: PurchaseLineDraft;
  index: number;
  onChange: (patch: Partial<PurchaseLineDraft>) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const [suggestions, setSuggestions] = useState<MedicineSummary[]>([]);
  const [suggesting, setSuggesting] = useState(false);

  useEffect(() => {
    if (line.medicineId || line.medicineName.trim().length < 2) {
      return;
    }
    const timer = window.setTimeout(async () => {
      setSuggesting(true);
      try {
        const result = await requestJson<InventoryResponse>(
          `/api/medicines?q=${encodeURIComponent(line.medicineName)}&limit=5`,
        );
        setSuggestions(result.items.slice(0, 5));
      } catch {
        setSuggestions([]);
      } finally {
        setSuggesting(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [line.medicineId, line.medicineName]);

  const pricing = calculatePurchasePrice({
    purchasedQuantity: Number(line.purchasedQuantity),
    freeQuantity: Number(line.freeQuantity),
    billRate: Number(line.billRate),
    discountPercent: Number(line.discountPercent),
    gstPercent: Number(line.gstPercent),
  });

  function selectMedicine(medicine: MedicineSummary) {
    onChange({
      medicineId: medicine.id,
      medicineName: medicine.name,
      company: medicine.company,
      category: medicine.category,
      strength: medicine.strength,
      form: medicine.form,
      packDescription: medicine.packDescription || line.packDescription,
      unitsPerPack: String(medicine.unitsPerPack || 1),
      reorderLevel: String(medicine.reorderLevel || 0),
    });
    setSuggestions([]);
  }

  return (
    <article className="purchase-line-card">
      <header>
        <div>
          <span>Line {index + 1}</span>
          <strong>{line.medicineName || "New medicine"}</strong>
        </div>
        {canRemove ? (
          <button type="button" className="icon-button danger-icon" onClick={onRemove} aria-label={`Remove line ${index + 1}`}>
            <Trash2 size={17} />
          </button>
        ) : null}
      </header>

      <div className="form-grid four">
        <Field label="Medicine name" required className="span-two medicine-combobox">
          <input
            value={line.medicineName}
            onChange={(event) => {
              setSuggestions([]);
              onChange({ medicineName: event.target.value, medicineId: "" });
            }}
            autoComplete="off"
            required
          />
          {suggesting ? <LoaderCircle className="suggestion-loader spin" size={15} /> : null}
          {suggestions.length ? (
            <div className="suggestions">
              <p>Possible existing medicines</p>
              {suggestions.map((medicine) => (
                <button type="button" key={medicine.id} onClick={() => selectMedicine(medicine)}>
                  <span>
                    <strong>{medicine.name}</strong>
                    <small>{medicine.company || medicine.category}</small>
                  </span>
                  <span>{formatCurrency(medicine.latestBillRate)}</span>
                </button>
              ))}
              <small className="suggestion-footnote">Select a match to avoid a duplicate.</small>
            </div>
          ) : null}
          {line.medicineId ? (
            <span className="matched-label">
              <Sparkles size={13} /> Existing medicine selected
            </span>
          ) : null}
        </Field>
        <Field label="Company / brand">
          <input value={line.company} onChange={(event) => onChange({ company: event.target.value })} />
        </Field>
        <Field label="Category" required>
          <select value={line.category} onChange={(event) => onChange({ category: event.target.value })}>
            <option>Tablet</option>
            <option>Capsule</option>
            <option>Syrup</option>
            <option>Injection</option>
            <option>Drops</option>
            <option>Cream</option>
            <option>Other</option>
          </select>
        </Field>
        <Field label="Strength">
          <input value={line.strength} onChange={(event) => onChange({ strength: event.target.value })} placeholder="e.g. 500 mg" />
        </Field>
        <Field label="Form">
          <input value={line.form} onChange={(event) => onChange({ form: event.target.value })} placeholder="e.g. film coated" />
        </Field>
        <Field label="Pack description">
          <input value={line.packDescription} onChange={(event) => onChange({ packDescription: event.target.value })} placeholder="e.g. 1 strip" />
        </Field>
        <Field label="Units per pack" required>
          <input type="number" min="0.01" step="0.01" value={line.unitsPerPack} onChange={(event) => onChange({ unitsPerPack: event.target.value })} required />
        </Field>
        <Field label="Batch number">
          <input value={line.batchNumber} onChange={(event) => onChange({ batchNumber: event.target.value })} />
        </Field>
        <Field label="Expiry">
          <input type="date" value={line.expiryDate} onChange={(event) => onChange({ expiryDate: event.target.value })} />
        </Field>
        <Field label="Purchased packs" required>
          <input type="number" min="0.01" step="0.01" value={line.purchasedQuantity} onChange={(event) => onChange({ purchasedQuantity: event.target.value })} required />
        </Field>
        <Field label="Free packs">
          <input type="number" min="0" step="0.01" value={line.freeQuantity} onChange={(event) => onChange({ freeQuantity: event.target.value })} />
        </Field>
        <Field label="Bill rate / pack" required>
          <input type="number" min="0" step="0.01" value={line.billRate} onChange={(event) => onChange({ billRate: event.target.value })} required />
        </Field>
        <Field label="Discount %">
          <input type="number" min="0" max="100" step="0.01" value={line.discountPercent} onChange={(event) => onChange({ discountPercent: event.target.value })} />
        </Field>
        <Field label="GST %">
          <input type="number" min="0" max="100" step="0.01" value={line.gstPercent} onChange={(event) => onChange({ gstPercent: event.target.value })} />
        </Field>
        <Field label="MRP / pack">
          <input type="number" min="0" step="0.01" value={line.mrp} onChange={(event) => onChange({ mrp: event.target.value })} />
        </Field>
        <Field label="Low stock alert">
          <input type="number" min="0" step="0.01" value={line.reorderLevel} onChange={(event) => onChange({ reorderLevel: event.target.value })} />
        </Field>
      </div>

      <div className="line-calculation">
        <span>
          <small>Printed bill rate</small>
          <strong>{formatCurrency(Number(line.billRate || 0))}</strong>
        </span>
        <span>
          <small>Effective cost / pack</small>
          <strong>{formatCurrency(pricing.effectiveCost)}</strong>
        </span>
        <span>
          <small>Line total</small>
          <strong>{formatCurrency(pricing.finalLineTotal)}</strong>
        </span>
      </div>
    </article>
  );
}

function Field({
  label,
  children,
  required,
  className = "",
}: {
  label: string;
  children: ReactNode;
  required?: boolean;
  className?: string;
}) {
  return (
    <label className={`field ${className}`}>
      <span>
        {label} {required ? <em>*</em> : null}
      </span>
      {children}
    </label>
  );
}

function MedicineDetailDialog({
  medicine,
  onClose,
  onAdjust,
  onChanged,
}: {
  medicine: MedicineSummary;
  onClose: () => void;
  onAdjust: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<MedicineDetail | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<DetailPurchase | null>(null);

  async function reloadDetail() {
    try {
      setDetail(await requestJson<MedicineDetail>(`/api/medicines/${medicine.id}`));
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load history.");
    }
  }

  useEffect(() => {
    let active = true;
    requestJson<MedicineDetail>(`/api/medicines/${medicine.id}`)
      .then((next) => {
        if (active) {
          setDetail(next);
          setError("");
        }
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load history.");
      });
    return () => {
      active = false;
    };
  }, [medicine.id]);

  return (
    <>
      <Modal title={medicine.name} eyebrow="Medicine price history" onClose={onClose} wide>
        {!detail ? (
          <div className="modal-state">
            {error ? <TriangleAlert size={24} /> : <LoaderCircle className="spin" size={24} />}
            <span>{error || "Loading batches and bill prices…"}</span>
          </div>
        ) : (
          <>
            <div className="detail-hero">
              <div>
                <small>Latest printed bill rate</small>
                <strong>{formatCurrency(medicine.latestBillRate)}</strong>
                <span>
                  Effective cost {formatCurrency(medicine.latestEffectiveCost)} · MRP{" "}
                  {formatCurrency(medicine.latestMrp)}
                </span>
              </div>
              <div>
                <small>Stock on hand</small>
                <strong>{formatQuantity(medicine.stock)} packs</strong>
                <span>{medicine.batchCount} active purchase lot(s)</span>
              </div>
              <button className="button button-primary" onClick={onAdjust}>
                <ArrowDownUp size={17} />
                Adjust stock
              </button>
            </div>

            <div className="detail-sections">
              <section>
                <div className="subsection-title">
                  <Boxes size={18} />
                  <div>
                    <h3>Available batches</h3>
                    <p>Stock is kept separately by purchase lot and expiry.</p>
                  </div>
                </div>
                <div className="compact-table-wrap">
                  <table className="compact-table">
                    <thead>
                      <tr>
                        <th>Batch</th>
                        <th>Expiry</th>
                        <th>Stock</th>
                        <th>Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.batches.map((batch) => (
                        <tr key={batch.id}>
                          <td>{batch.batch_number || "Unassigned"}</td>
                          <td>{displayDate(batch.expiry_date)}</td>
                          <td>{formatQuantity(batch.quantity_on_hand)} packs</td>
                          <td>{batch.purchase_line_id ? "Purchase" : "Manual adjustment"}</td>
                        </tr>
                      ))}
                      {!detail.batches.length ? (
                        <tr>
                          <td colSpan={4}>No batches have been recorded.</td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </section>

              <section>
                <div className="subsection-title">
                  <History size={18} />
                  <div>
                    <h3>Purchase price history</h3>
                    <p>Newest supplier bill first. Price corrections remain in the audit log.</p>
                  </div>
                </div>
                <div className="history-list">
                  {detail.purchases.map((purchase, index) => (
                    <article className={index === 0 ? "history-card latest" : "history-card"} key={purchase.id}>
                      <div className="history-price">
                        <small>{index === 0 ? "Latest bill rate" : "Bill rate"}</small>
                        <strong>{formatCurrency(purchase.bill_rate)}</strong>
                        <span>Effective {formatCurrency(purchase.effective_cost)}</span>
                      </div>
                      <div>
                        <small>Supplier & invoice</small>
                        <strong>{purchase.supplier_name || "Legacy import"}</strong>
                        <span>
                          {purchase.invoice_number || "No invoice"} · {displayDate(purchase.bill_date)}
                        </span>
                      </div>
                      <div>
                        <small>Batch</small>
                        <strong>{purchase.batch_number || "Unassigned"}</strong>
                        <span>Expiry {displayDate(purchase.expiry_date)}</span>
                      </div>
                      <div>
                        <small>Quantity</small>
                        <strong>{formatQuantity(purchase.purchased_quantity)} packs</strong>
                        <span>{formatQuantity(purchase.free_quantity)} free · MRP {formatCurrency(purchase.mrp)}</span>
                      </div>
                      <div className="history-actions">
                        {purchase.source === "manual" ? (
                          <button className="button button-quiet button-small" onClick={() => setEditing(purchase)}>
                            <SlidersHorizontal size={15} />
                            Correct price
                          </button>
                        ) : (
                          <span className="mini-tag legacy">Legacy opening balance</span>
                        )}
                      </div>
                    </article>
                  ))}
                  {!detail.purchases.length ? <p className="muted-copy">No purchase price has been recorded.</p> : null}
                </div>
              </section>

              <section>
                <div className="subsection-title">
                  <Activity size={18} />
                  <div>
                    <h3>Stock movement history</h3>
                    <p>Every purchase and manual change stays visible.</p>
                  </div>
                </div>
                <div className="movement-list">
                  {detail.movements.map((movement) => (
                    <article key={movement.id}>
                      <span className={Number(movement.quantity_delta) > 0 ? "movement-value positive" : "movement-value negative"}>
                        {Number(movement.quantity_delta) > 0 ? "+" : ""}
                        {formatQuantity(Number(movement.quantity_delta))}
                      </span>
                      <div>
                        <strong>{movement.movement_type.replaceAll("_", " ")}</strong>
                        <span>{movement.reason}</span>
                      </div>
                      <div>
                        <strong>{movement.batch_number || "Unassigned batch"}</strong>
                        <span>{displayDate(movement.created_at)}</span>
                      </div>
                    </article>
                  ))}
                  {!detail.movements.length ? <p className="muted-copy">No stock movements recorded.</p> : null}
                </div>
              </section>

              {detail.audit.length ? (
                <section className="audit-note">
                  <ShieldCheck size={18} />
                  <span>
                    {detail.audit.length} price correction{detail.audit.length === 1 ? "" : "s"} retained in the audit log.
                  </span>
                </section>
              ) : null}
            </div>
          </>
        )}
      </Modal>
      {editing ? (
        <PriceCorrectionDialog
          purchase={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reloadDetail();
            onChanged();
          }}
        />
      ) : null}
    </>
  );
}

function PriceCorrectionDialog({
  purchase,
  onClose,
  onSaved,
}: {
  purchase: DetailPurchase;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [billRate, setBillRate] = useState(String(purchase.bill_rate));
  const [discount, setDiscount] = useState(String(purchase.discount_percent));
  const [gst, setGst] = useState(String(purchase.gst_percent));
  const [mrp, setMrp] = useState(String(purchase.mrp));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pricing = calculatePurchasePrice({
    purchasedQuantity: purchase.purchased_quantity,
    freeQuantity: purchase.free_quantity,
    billRate: Number(billRate),
    discountPercent: Number(discount),
    gstPercent: Number(gst),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await requestJson(`/api/purchases/lines/${purchase.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          billRate: Number(billRate),
          discountPercent: Number(discount),
          gstPercent: Number(gst),
          mrp: Number(mrp),
        }),
      });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to correct the price.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Correct purchase price" eyebrow="Audited change" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body">
          <p className="info-callout">
            This updates the selected purchase line without changing stock. The previous and corrected values are both kept in the audit history.
          </p>
          <div className="form-grid two">
            <Field label="Printed bill rate" required>
              <input type="number" min="0" step="0.01" value={billRate} onChange={(event) => setBillRate(event.target.value)} required />
            </Field>
            <Field label="MRP / pack">
              <input type="number" min="0" step="0.01" value={mrp} onChange={(event) => setMrp(event.target.value)} />
            </Field>
            <Field label="Discount %">
              <input type="number" min="0" max="100" step="0.01" value={discount} onChange={(event) => setDiscount(event.target.value)} />
            </Field>
            <Field label="GST %">
              <input type="number" min="0" max="100" step="0.01" value={gst} onChange={(event) => setGst(event.target.value)} />
            </Field>
          </div>
          <div className="line-calculation correction-calculation">
            <span>
              <small>Corrected effective cost</small>
              <strong>{formatCurrency(pricing.effectiveCost)}</strong>
            </span>
            <span>
              <small>Corrected line total</small>
              <strong>{formatCurrency(pricing.finalLineTotal)}</strong>
            </span>
          </div>
          {error ? <p className="form-error">{error}</p> : null}
        </div>
        <footer className="modal-footer">
          <button type="button" className="button button-quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button button-primary" disabled={saving}>
            {saving ? <LoaderCircle className="spin" size={18} /> : <ShieldCheck size={18} />}
            Save audited correction
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function StockAdjustmentDialog({
  medicine,
  onClose,
  onSaved,
}: {
  medicine: MedicineSummary;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [detail, setDetail] = useState<MedicineDetail | null>(null);
  const [batchId, setBatchId] = useState("");
  const [movementType, setMovementType] = useState<"sold" | "damage" | "expiry" | "return" | "correction">("sold");
  const [direction, setDirection] = useState<"remove" | "add">("remove");
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState("Sold from shop counter");
  const [newBatch, setNewBatch] = useState("");
  const [newExpiry, setNewExpiry] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    requestJson<MedicineDetail>(`/api/medicines/${medicine.id}`)
      .then((next) => {
        setDetail(next);
        const available = next.batches.find((batch) => Number(batch.quantity_on_hand) > 0);
        if (available) setBatchId(available.id);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load batches."));
  }, [medicine.id]);

  function selectMovementType(next: typeof movementType) {
    const defaults: Record<typeof movementType, string> = {
      sold: "Sold from shop counter",
      damage: "Damaged stock removed",
      expiry: "Expired stock removed",
      return: "Returned to supplier",
      correction: "Physical stock count reduced",
    };
    setMovementType(next);
    setReason(defaults[next]);
    if (next !== "correction") setDirection("remove");
  }

  function selectDirection(next: "add" | "remove") {
    setDirection(next);
    setReason(next === "add" ? "Physical stock count increased" : "Physical stock count reduced");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const amount = Math.abs(Number(quantity));
    setSaving(true);
    setError("");
    try {
      await requestJson("/api/stock-adjustments", {
        method: "POST",
        body: JSON.stringify({
          medicineId: medicine.id,
          batchId: batchId || null,
          batchNumber: newBatch,
          expiryDate: newExpiry || null,
          movementType,
          quantityDelta: direction === "add" ? amount : -amount,
          reason,
        }),
      });
      onSaved();
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : "Unable to adjust stock.");
    } finally {
      setSaving(false);
    }
  }

  const allowNew = movementType === "correction" && direction === "add";

  return (
    <Modal title={`Adjust ${medicine.name}`} eyebrow="Stock movement" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body">
          <div className="adjustment-summary">
            <span>
              <small>Current total stock</small>
              <strong>{formatQuantity(medicine.stock)} packs</strong>
            </span>
            <span>
              <small>Reorder level</small>
              <strong>{formatQuantity(medicine.reorderLevel)} packs</strong>
            </span>
          </div>
          <div className="form-grid two">
            <Field label="Reason type" required>
              <select value={movementType} onChange={(event) => selectMovementType(event.target.value as typeof movementType)}>
                <option value="sold">Sold</option>
                <option value="damage">Damaged</option>
                <option value="expiry">Expired</option>
                <option value="return">Returned to supplier</option>
                <option value="correction">Stock-count correction</option>
              </select>
            </Field>
            {movementType === "correction" ? (
              <Field label="Correction direction" required>
                <select value={direction} onChange={(event) => selectDirection(event.target.value as "add" | "remove")}>
                  <option value="remove">Remove stock</option>
                  <option value="add">Add stock</option>
                </select>
              </Field>
            ) : (
              <Field label="Movement">
                <input value="Remove from stock" disabled />
              </Field>
            )}
            <Field label="Batch / purchase lot" required={!allowNew} className="span-two">
              <select value={batchId} onChange={(event) => setBatchId(event.target.value)} required={!allowNew}>
                {allowNew ? <option value="">Create an unassigned adjustment batch</option> : null}
                {!allowNew && !batchId ? <option value="">Select a batch</option> : null}
                {detail?.batches
                  .filter((batch) => Number(batch.quantity_on_hand) > 0)
                  .map((batch) => (
                    <option value={batch.id} key={batch.id}>
                      {batch.batch_number || "Unassigned"} · {formatQuantity(batch.quantity_on_hand)} packs · exp{" "}
                      {displayDate(batch.expiry_date)}
                    </option>
                  ))}
              </select>
            </Field>
            {allowNew && !batchId ? (
              <>
                <Field label="New batch number">
                  <input value={newBatch} onChange={(event) => setNewBatch(event.target.value)} />
                </Field>
                <Field label="Expiry">
                  <input type="date" value={newExpiry} onChange={(event) => setNewExpiry(event.target.value)} />
                </Field>
              </>
            ) : null}
            <Field label="Quantity in packs" required>
              <input type="number" min="0.01" step="0.01" value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
            </Field>
            <Field label="Required note" required>
              <input value={reason} onChange={(event) => setReason(event.target.value)} minLength={3} required />
            </Field>
          </div>
          <p className="info-callout">
            This does not change any purchase price. It creates a permanent stock-movement entry for traceability.
          </p>
          {error ? <p className="form-error">{error}</p> : null}
        </div>
        <footer className="modal-footer">
          <button type="button" className="button button-quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="button button-primary" disabled={saving || !detail}>
            {saving ? <LoaderCircle className="spin" size={18} /> : <ArrowDownUp size={18} />}
            Record adjustment
          </button>
        </footer>
      </form>
    </Modal>
  );
}

type LegacyRow = Record<string, string>;

function LegacyImportDialog({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (message: string) => void;
}) {
  const [filename, setFilename] = useState("");
  const [rows, setRows] = useState<LegacyRow[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function chooseFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setRows([]);
    setParseErrors([]);
    setError("");
    if (!file) return;
    setFilename(file.name);
    Papa.parse<LegacyRow>(file, {
      header: true,
      skipEmptyLines: "greedy",
      complete(result) {
        const issues = result.errors
          .slice(0, 8)
          .map((item) => `Row ${(item.row ?? 0) + 2}: ${item.message}`);
        const valid = result.data.filter((row) => String(row.Name || "").trim());
        const headers = result.meta.fields || [];
        if (!headers.includes("Name") || !headers.includes("Stock") || !headers.includes("Cost/Strip(Rs)")) {
          issues.unshift("This is not a MediStock inventory export. Required columns are missing.");
        }
        setParseErrors(issues);
        setRows(valid);
      },
      error(reason) {
        setParseErrors([reason.message]);
      },
    });
  }

  async function importRows() {
    setSaving(true);
    setError("");
    try {
      const result = await requestJson<{
        alreadyImported: boolean;
        imported: number;
        created: number;
        reused: number;
        skipped: number;
      }>("/api/import/legacy", {
        method: "POST",
        body: JSON.stringify({ filename, rows }),
      });
      onImported(
        result.alreadyImported
          ? `This exact CSV was already imported (${result.imported} rows). No duplicate stock was added.`
          : `Imported ${result.imported} rows: ${result.created} medicines created and ${result.reused} matched.`,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to import the CSV.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Import the old inventory" eyebrow="One-time migration" onClose={onClose} wide>
      <div className="modal-body">
        <div className="import-guide">
          <span className="import-icon">
            <Import size={24} />
          </span>
          <div>
            <h3>Use the CSV exported by the original app</h3>
            <p>
              Existing rows become medicines and legacy opening-balance batches. They are clearly marked as legacy prices without a supplier bill.
            </p>
          </div>
        </div>
        <label className="file-drop">
          <input type="file" accept=".csv,text/csv" onChange={chooseFile} />
          <Download size={22} />
          <strong>{filename || "Choose MediStock CSV"}</strong>
          <span>The same file cannot be imported twice.</span>
        </label>

        {parseErrors.length ? (
          <div className="parse-errors">
            <strong>Check the file before importing</strong>
            {parseErrors.map((issue) => (
              <p key={issue}>{issue}</p>
            ))}
          </div>
        ) : null}

        {rows.length ? (
          <>
            <div className="import-summary">
              <PackageCheck size={18} />
              <span>
                <strong>{rows.length}</strong> valid medicine row{rows.length === 1 ? "" : "s"} ready to import
              </span>
            </div>
            <div className="compact-table-wrap">
              <table className="compact-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Company</th>
                    <th>Cost / strip</th>
                    <th>Stock</th>
                    <th>Batch</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 5).map((row, index) => (
                    <tr key={`${row.Name}-${index}`}>
                      <td>{row.Name}</td>
                      <td>{row.Company || "—"}</td>
                      <td>{formatCurrency(Number(row["Cost/Strip(Rs)"] || 0))}</td>
                      <td>{row.Stock || "0"}</td>
                      <td>{row.Batch || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 5 ? <p className="preview-note">Previewing 5 of {rows.length} rows.</p> : null}
          </>
        ) : null}
        {error ? <p className="form-error">{error}</p> : null}
      </div>
      <footer className="modal-footer">
        <button className="button button-quiet" onClick={onClose}>
          Cancel
        </button>
        <button className="button button-primary" disabled={!rows.length || Boolean(parseErrors.length) || saving} onClick={importRows}>
          {saving ? <LoaderCircle className="spin" size={18} /> : <Import size={18} />}
          {saving ? "Importing…" : `Import ${rows.length || ""} rows`}
        </button>
      </footer>
    </Modal>
  );
}
