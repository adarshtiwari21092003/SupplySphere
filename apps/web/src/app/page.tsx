"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, Boxes, Factory, Truck, ClipboardCheck, ShoppingCart,
  Users, ChartNoAxesCombined, Warehouse, RefreshCw, Search,
  Menu, AlertCircle, Database, Package
} from "lucide-react";

const nav = [
  ["Overview", ChartNoAxesCombined],
  ["Procurement", ShoppingCart],
  ["Suppliers", Users],
  ["Inventory", Boxes],
  ["Warehouses", Warehouse],
  ["Production", Factory],
  ["Quality", ClipboardCheck],
  ["Dispatch", Truck],
  ["Analytics", Activity]
] as const;

const endpoints: Record<string, string> = {
  Procurement: "/api/v1/purchase-orders",
  Suppliers: "/api/v1/suppliers",
  Inventory: "/api/v1/items",
  Production: "/api/v1/work-orders",
  Quality: "/api/v1/quality",
  Dispatch: "/api/v1/dispatches"
};

type RecordRow = Record<string, unknown>;

export default function Home() {
  const [active, setActive] = useState("Overview");
  const [search, setSearch] = useState("");
  const [menu, setMenu] = useState(false);
  const [dashboard, setDashboard] = useState<RecordRow | null>(null);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [health, setHealth] = useState("Checking");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [token, setToken] = useState("");

  const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/$/, "");

  const load = useCallback(async () => {
    const savedToken = localStorage.getItem("supplysphere_token") || localStorage.getItem("token") || "";
    setToken(savedToken);
    setLoading(true);
    setError("");

    try {
      const healthResponse = await fetch(`${base}/health`);
      setHealth(healthResponse.ok ? "Connected" : "Unavailable");
    } catch {
      setHealth("Offline");
    }

    if (!savedToken) {
      setDashboard(null);
      setRecords([]);
      setError("Login required. Sign in to view live operational data.");
      setLoading(false);
      return;
    }

    const headers = { Authorization: `Bearer ${savedToken}` };

    try {
      if (active === "Overview" || active === "Analytics") {
        const response = await fetch(`${base}/api/v1/dashboard`, { headers });
        if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? "Session expired or access denied." : "Dashboard endpoint unavailable.");
        const result = await response.json();
        setDashboard(result.data || {});
        setRecords([]);
      } else {
        const endpoint = endpoints[active];
        if (!endpoint) {
          setRecords([]);
          setError("No API endpoint is currently available for this module.");
        } else {
          const response = await fetch(`${base}${endpoint}`, { headers });
          if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? "Session expired or access denied." : `${active} endpoint returned ${response.status}.`);
          const result = await response.json();
          setRecords(Array.isArray(result.data) ? result.data : []);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load live data.");
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [active, base]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => records.filter(row =>
    JSON.stringify(row).toLowerCase().includes(search.toLowerCase())
  ), [records, search]);

  const metrics = [
    ["Suppliers", dashboard?.suppliers, Users],
    ["Inventory items", dashboard?.items, Boxes],
    ["Purchase orders", dashboard?.purchaseOrders, ShoppingCart],
    ["Work orders", dashboard?.workOrders, Factory]
  ] as const;

  const format = (value: unknown) => {
    if (value === null || value === undefined) return "—";
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-800">
      <aside className={`${menu ? "block" : "hidden"} lg:block w-64 shrink-0 bg-[#101b32] text-white min-h-screen px-5 py-6`}>
        <div className="flex items-center gap-3 mb-10">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center"><Package size={22}/></div>
          <div><div className="font-bold text-lg">SupplySphere</div><div className="text-[10px] text-slate-400 tracking-widest">OPERATIONS CLOUD</div></div>
        </div>
        <div className="text-[10px] font-bold tracking-widest text-slate-500 mb-3">WORKSPACE</div>
        <nav className="space-y-1">
          {nav.map(([name, Icon]) => (
            <button key={name} onClick={() => { setActive(name); setMenu(false); setSearch(""); }}
              className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm ${active === name ? "bg-blue-600 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white"}`}>
              <Icon size={17}/>{name}
            </button>
          ))}
        </nav>
        <div className="mt-10 rounded-xl border border-white/10 p-4">
          <div className="text-xs text-slate-400">API STATUS</div>
          <div className="mt-2 flex items-center gap-2 text-sm"><span className={`w-2 h-2 rounded-full ${health === "Connected" ? "bg-emerald-400" : "bg-amber-400"}`}/>{health}</div>
        </div>
        <div className="absolute bottom-6 text-xs text-slate-500">SupplySphere · Manufacturing</div>
      </aside>

      <main className="flex-1 min-w-0">
        <header className="h-[76px] bg-white border-b border-slate-200 flex items-center justify-between px-5 lg:px-9 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button className="lg:hidden" onClick={() => setMenu(!menu)}><Menu/></button>
            <div><div className="text-xs text-slate-400">Workspace / {active}</div><h1 className="font-bold text-xl">{active === "Overview" ? "Operations overview" : active}</h1></div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center bg-slate-50 border rounded-xl px-3 py-2 w-64">
              <Search size={16} className="text-slate-400"/>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search live records..." className="bg-transparent outline-none text-xs ml-2 w-full"/>
            </div>
            <button onClick={() => void load()} disabled={loading} className="p-2 rounded-xl border hover:bg-slate-50 disabled:opacity-50" title="Refresh data"><RefreshCw size={17} className={loading ? "animate-spin" : ""}/></button>
          </div>
        </header>

        <div className="p-5 lg:p-9 max-w-[1500px] mx-auto">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-7">
            <div><div className="text-sm text-slate-500">Live operational workspace</div><h2 className="text-2xl lg:text-3xl font-bold mt-1">{active}</h2><p className="text-sm text-slate-500 mt-1">Data shown here is retrieved from the SupplySphere API.</p></div>
            <div className="flex items-center gap-2 text-xs text-slate-500"><Database size={15}/>{token ? "Authenticated session" : "Not authenticated"}</div>
          </div>

          {error && <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 flex gap-3 text-sm text-amber-900"><AlertCircle size={18} className="shrink-0"/><span>{error}</span></div>}

          {active === "Overview" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
                {metrics.map(([label, value, Icon]) => (
                  <div key={label} className="bg-white rounded-2xl border p-5 shadow-sm">
                    <div className="flex justify-between"><span className="text-xs text-slate-500">{label}</span><span className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center"><Icon size={18}/></span></div>
                    <div className="text-2xl font-bold mt-3">{format(value)}</div>
                    <div className="text-[11px] text-slate-400 mt-2">Live database count</div>
                  </div>
                ))}
              </div>
              <section className="bg-white rounded-2xl border p-6 shadow-sm">
                <h3 className="font-bold text-sm mb-2">Operational modules</h3>
                <p className="text-xs text-slate-500 mb-5">Choose a module to view its current API records.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {nav.slice(1).map(([name, Icon]) => (
                    <button key={name} onClick={() => setActive(name)} className="flex items-center gap-3 border rounded-xl p-4 text-left hover:border-blue-400 hover:bg-blue-50/50">
                      <Icon size={20} className="text-blue-600"/><span className="text-sm font-semibold">{name}</span>
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}

          {active === "Analytics" && (
            <section className="bg-white rounded-2xl border p-6">
              <h3 className="font-bold mb-2">Analytics summary</h3>
              {dashboard ? <pre className="text-xs whitespace-pre-wrap break-words text-slate-600">{JSON.stringify(dashboard, null, 2)}</pre> : <p className="text-sm text-slate-500">No analytics data returned by the dashboard API.</p>}
            </section>
          )}

          {active !== "Overview" && active !== "Analytics" && (
            <section className="bg-white rounded-2xl border shadow-sm overflow-hidden">
              <div className="p-5 border-b flex justify-between items-center">
                <div><h3 className="font-bold text-sm">{active} records</h3><p className="text-xs text-slate-400 mt-1">Live API results · {filtered.length} records</p></div>
                <span className="text-xs text-slate-500">{loading ? "Loading..." : "Up to date"}</span>
              </div>
              {loading ? <div className="p-10 text-center text-sm text-slate-500">Loading live records...</div>
                : filtered.length === 0 ? <div className="p-10 text-center"><Database size={28} className="mx-auto text-slate-300 mb-3"/><div className="font-semibold text-sm">No records available</div><p className="text-xs text-slate-400 mt-1">The API returned no records for this module.</p></div>
                : <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{Object.keys(filtered[0]).map(key => <th key={key} className="px-4 py-3 font-semibold whitespace-nowrap">{key}</th>)}</tr></thead><tbody>{filtered.map((row, index) => <tr key={String(row.id || row.number || row.batchNo || index)} className="border-t hover:bg-slate-50">{Object.keys(filtered[0]).map(key => <td key={key} className="px-4 py-3 max-w-xs truncate">{format(row[key])}</td>)}</tr>)}</tbody></table></div>}
            </section>
          )}

          <div className="mt-5 flex flex-wrap justify-between gap-2 text-[11px] text-slate-400">
            <span>SupplySphere · Manufacturing operations</span><span>API: {health} · {loading ? "Syncing" : "Refresh available"}</span>
          </div>
        </div>
      </main>
    </div>
  );
}