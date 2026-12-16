import React, { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell, Camera, ClipboardList, Home, Leaf, LogOut, Menu, Search,
  Settings, ShieldCheck, Sprout, Stethoscope, Users, X,
} from "lucide-react";
import { apiRequest, clearSession, getToken, jsonHeaders, setToken } from "../services/api";
import type { Dashboard, Diagnosis, Plant, PlantSpecies, User } from "../types/api";

const statusLabel: Record<string, string> = {
  diagnosed: "Disease detected",
  disease_detected: "Disease detected",
  healthy: "Healthy",
  uncertain: "Uncertain",
  unsupported_crop: "Unsupported crop",
  unknown_disease: "Undetermined disease",
  poor_image_quality: "Image quality too low",
  invalid_image: "Invalid image",
};

const riskLabel: Record<string, string> = {
  none: "None", low: "Low", medium: "Moderate", high: "High", unassessed: "Not assessed",
};

function useUser() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => apiRequest<User>("/api/v1/auth/me"),
    enabled: Boolean(getToken()),
    retry: false,
  });
}

function Protected({ children, admin = false }: { children: React.ReactNode; admin?: boolean }) {
  const { data: user, isLoading } = useUser();
  if (!getToken()) return <Navigate to="/login" replace />;
  if (isLoading) return <div className="page-loading">Loading account...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && user.role !== "ADMIN") return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function Brand() {
  return <NavLink className="brand" to="/"><span className="brand-mark"><Leaf size={22} /></span><span>Smart Plant Care <b>AI</b></span></NavLink>;
}

function PublicLayout({ children }: { children: React.ReactNode }) {
  const { data: user, isLoading } = useUser();
  const hasSession = Boolean(getToken());
  const accountLabel = user?.name ?? (hasSession ? isLoading ? "Loading..." : "Account" : "Log in");
  return <div className="public-shell">
    <header className="public-nav"><Brand /><nav><NavLink to="/diseases">Disease library</NavLink><NavLink to={hasSession ? "/dashboard" : "/login"} className="nav-login">{accountLabel}</NavLink></nav></header>
    {children}
  </div>;
}

function Landing() {
  const { data: user } = useUser();
  return <PublicLayout><main className="landing">
    <section className="landing-hero">
      <div><p className="eyebrow">SMART PLANT CARE</p><h1><span className="hero-headline-first">Identify plant leaves.</span><br /><em>Understand plant health.</em></h1><p>Analyze a leaf photo with AI, track each plant, and keep a record of its care.</p><div className="hero-actions"><NavLink className="button-primary" to={user ? "/diagnosis" : "/login"}>Start a diagnosis</NavLink><NavLink className="button-secondary" to="/diseases">Explore the library</NavLink></div></div>
      <div className="hero-visual"><div className="scan-card"><div className="scan-leaf">🌿</div><span>AI Plant Analysis</span><div className="scan-line" /></div></div>
    </section>
    <section className="feature-grid">
      <article><span className="feature-icon"><Camera /></span><h3>Photo diagnosis</h3><p>Upload an image or take a photo on your phone.</p></article>
      <article><span className="feature-icon"><Stethoscope /></span><h3>Contextual results</h3><p>See possible diseases, confidence, symptoms, and recommendations.</p></article>
      <article><span className="feature-icon"><Sprout /></span><h3>Track every plant</h3><p>Keep care logs, diagnosis history, and reminders in one place.</p></article>
    </section>
  </main></PublicLayout>;
}

function AuthPage({ register = false }: { register?: boolean }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: () => apiRequest<{ access_token: string; refresh_token?: string }>(
      register ? "/api/v1/auth/register" : "/api/v1/auth/login",
      { method: "POST", headers: jsonHeaders(), body: JSON.stringify(register ? { email, password, name } : { email, password }) },
      false,
    ),
    onSuccess: data => { setToken(data.access_token); navigate("/dashboard"); },
    onError: err => setError(err instanceof Error ? err.message : "Unable to authenticate."),
  });

  return <PublicLayout><main className="auth-page"><section className="auth-card">
    <p className="eyebrow">{register ? "JOIN SMART PLANT CARE" : "WELCOME BACK"}</p>
    <h1>{register ? "Create your account" : "Log in"}</h1>
    <form onSubmit={e => { e.preventDefault(); mutation.mutate(); }}>
      {register && <label>Full name<input value={name} onChange={e => setName(e.target.value)} minLength={2} required /></label>}
      <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
      <label>Password<span className="password-input"><input type={passwordVisible ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} minLength={8} required /><button type="button" className={`password-toggle ${passwordVisible ? "visible" : ""}`} onClick={() => setPasswordVisible(value => !value)} aria-label={passwordVisible ? "Hide password" : "Show password"} aria-pressed={passwordVisible}><Leaf size={18} /></button></span></label>
      {error && <div className="error-box">{error}</div>}
      <button className="button-primary" disabled={mutation.isPending}>{mutation.isPending ? "Please wait..." : register ? "Create account" : "Log in"}</button>
    </form>
    <NavLink className="text-link" to={register ? "/login" : "/register"}>{register ? "Already have an account? Log in" : "New here? Create an account"}</NavLink>
  </section></main></PublicLayout>;
}

const navItems = [
  { to: "/dashboard", label: "Overview", icon: Home },
  { to: "/diagnosis", label: "AI diagnosis", icon: Camera },
  { to: "/plants", label: "My plants", icon: Sprout },
  { to: "/history", label: "History", icon: ClipboardList },
  { to: "/diseases", label: "Disease library", icon: Leaf },
  { to: "/care", label: "Care", icon: Bell },
];

function AppShell({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { data: user } = useUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiRequest<Array<{ id: string; title: string; message: string; is_read: number; created_at: string }>>("/api/v1/notifications"),
  });
  const markNotificationRead = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v1/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const unreadCount = notifications.data?.filter(item => !item.is_read).length ?? 0;
  function logout() {
    clearSession();
    navigate("/login");
  }
  return <div className="app-shell">
    <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
      <div className="sidebar-brand"><Brand /><button className="mobile-close" onClick={() => setMenuOpen(false)}><X /></button></div>
      <nav>
        {navItems.map(item => <NavLink key={item.to} to={item.to} onClick={() => setMenuOpen(false)}><item.icon size={18} /><span>{item.label}</span></NavLink>)}
        {user?.role === "ADMIN" && <NavLink to="/admin"><ShieldCheck size={18} /><span>Admin</span></NavLink>}
      </nav>
      <div className="sidebar-user"><div className="avatar">{user?.name?.charAt(0).toUpperCase() ?? "U"}</div><div><b>{user?.name ?? "Account"}</b><small>{user?.role === "ADMIN" ? "Administrator" : "Plant grower"}</small></div><button onClick={logout} aria-label="Log out"><LogOut size={17} /></button></div>
    </aside>
    {menuOpen && <button className="drawer-overlay" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
    <div className="app-main">
      <header className="app-header"><button className="menu-button" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu /></button><div><p>SMART PLANT CARE</p><span>{user?.name ?? ""}</span></div><div className="notification-menu"><button className={`header-icon ${notificationsOpen ? "selected" : ""}`} onClick={() => setNotificationsOpen(value => !value)} aria-label="Notifications" aria-expanded={notificationsOpen}><Bell size={19} />{unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? "9+" : unreadCount}</span>}</button>{notificationsOpen && <><button className="notification-dismiss" aria-label="Close notifications" onClick={() => setNotificationsOpen(false)} /><section className="notification-popover" aria-label="Recent notifications"><div className="notification-popover-heading"><h2>Notifications</h2><span>{unreadCount ? `${unreadCount} new` : "You're all caught up"}</span></div>{notifications.isError ? <p className="notification-feedback">Unable to load notifications.</p> : notifications.isLoading ? <p className="notification-feedback">Loading notifications...</p> : notifications.data?.length ? <div className="notification-popover-list">{notifications.data.slice(0, 6).map(item => <button key={item.id} className={`notification-preview ${item.is_read ? "read" : ""}`} onClick={() => { if (!item.is_read) markNotificationRead.mutate(item.id); }}><span className="notification-preview-icon"><Bell size={17} /></span><span className="notification-preview-copy"><b>{item.title}</b><span>{item.message}</span><small>{new Date(item.created_at).toLocaleString("en-US")}</small></span>{!item.is_read && <span className="notification-unread-dot" />}</button>)}</div> : <p className="notification-feedback">You don't have any notifications yet.</p>}<NavLink className="notification-all" to="/notifications" onClick={() => setNotificationsOpen(false)}>View all notifications</NavLink>{markNotificationRead.isError && <p className="notification-feedback error">Unable to mark as read.</p>}</section></>}</div></header>
      <main className="workspace">{children}</main>
    </div>
  </div>;
}

function PageHeading({ eyebrow, title, action }: { eyebrow: string; title: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div>{action}</div>;
}

function DashboardPage() {
  const dashboard = useQuery({ queryKey: ["dashboard"], queryFn: () => apiRequest<Dashboard>("/api/v1/analytics/dashboard") });
  if (dashboard.isLoading) return <div className="page-loading">Loading dashboard...</div>;
  if (dashboard.isError) return <div className="error-box">{dashboard.error instanceof Error ? dashboard.error.message : "Unable to load dashboard."}</div>;
  const data = dashboard.data!;
  const total = data.total_predictions || 1;
  const healthy = data.healthy_plants;
  const diseased = data.diseased_plants;
  return <>
    <PageHeading eyebrow="OVERVIEW" title="Your garden" action={<NavLink className="button-primary dashboard-cta" to="/diagnosis">Check a leaf</NavLink>} />
    <section className="stat-grid">
      <article><span><Sprout /></span><b>{data.total_plants}</b><p>Plants tracked</p></article>
      <article><span><Camera /></span><b>{data.total_predictions}</b><p>Diagnoses</p></article>
      <article><span><Leaf /></span><b>{healthy}</b><p>Healthy results</p></article>
      <article><span><Stethoscope /></span><b>{diseased}</b><p>Possible disease</p></article>
    </section>
    <section className="dashboard-grid">
      <article className="panel"><div className="panel-heading"><div><p className="eyebrow">RECENT ACTIVITY</p><h2>Latest diagnoses</h2></div></div>
        {data.recent_diagnoses.length ? <div className="activity-list">{data.recent_diagnoses.slice(0, 6).map((item, index) => <div className="activity-row" key={`${item.id}-${index}`}><span className={`activity-dot ${item.status}`} /><div><b>{item.disease?.name ?? item.disease?.name_vi ?? statusLabel[item.status] ?? item.status}</b><small>{item.plant?.name ?? item.plant?.name_vi}</small></div><strong>{item.confidence ? `${Math.round(item.confidence * 100)}%` : "-"}</strong></div>)}</div> : <div className="empty-state"><Camera /><h3>No diagnoses yet</h3><p>Upload a leaf photo to get your first result.</p></div>}
      </article>
      <article className="panel"><div className="panel-heading"><p className="eyebrow">RESULTS</p><h2>Current plant health</h2></div>
        <div className="health-ring" style={{ "--healthy": `${Math.round((healthy / total) * 100)}%` } as React.CSSProperties}><strong>{Math.round((healthy / total) * 100)}%</strong><small>healthy</small></div>
        <div className="legend"><span><i className="green" />Healthy <b>{healthy}</b></span><span><i className="amber" />Needs attention <b>{diseased}</b></span></div>
      </article>
    </section>
  </>;
}

function DiagnosisPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [plantId, setPlantId] = useState("");
  const [note, setNote] = useState("");
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState("");
  const queryClient = useQueryClient();
  const plants = useQuery({ queryKey: ["plants"], queryFn: () => apiRequest<Plant[]>("/api/v1/my-plants") });
  const species = useQuery({ queryKey: ["plant-species"], queryFn: () => apiRequest<PlantSpecies[]>("/api/v1/plants") });
  const [expectedSpecies, setExpectedSpecies] = useState("");
  const diagnosis = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose or take a leaf photo.");
      const form = new FormData();
      form.append("file", file);
      if (expectedSpecies) form.append("expected_species", expectedSpecies);
      if (note) form.append("note", note);
      const suffix = plantId ? `?plant_id=${encodeURIComponent(plantId)}` : "";
      return apiRequest<Diagnosis>(`/api/v1/diagnoses${suffix}`, { method: "POST", body: form });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["diagnoses"] });
    },
  });

  function chooseFile(selected: File | undefined) {
    if (!selected) return;
    setFileError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type)) {
      setFile(null);
      setFileError("Unsupported file type. Use JPG, PNG, or WEBP.");
      return;
    }
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
  }

  function removeFile() {
    if (preview) URL.revokeObjectURL(preview);
    setPreview("");
    setFile(null);
  }

  const result = diagnosis.data;
  return <>
    <PageHeading eyebrow="AI DISEASE DETECTION" title="Leaf analysis" />
    <section className="diagnosis-layout">
      <article className="panel upload-panel"
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); chooseFile(e.dataTransfer.files[0]); }}>
        {preview ? <div className="image-preview"><img src={preview} alt="Selected leaf" /><button onClick={removeFile} aria-label="Remove image"><X /></button></div> : <label className={`upload-zone ${dragging ? "dragging" : ""}`}>
          <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={e => chooseFile(e.target.files?.[0])} />
          <span className="upload-icon"><Camera /></span><b>Upload a photo or open your camera</b><small>Drop a JPG, PNG, or WEBP · 10 MB max</small>
        </label>}
        {fileError && <div className="error-box">{fileError}</div>}
        <div className="form-grid">
          <label>Tracked plant<select value={plantId} onChange={e => setPlantId(e.target.value)}><option value="">Don't link to a plant</option>{plants.data?.map(plant => <option value={plant.id} key={plant.id}>{plant.name} · {plant.species}</option>)}</select></label>
          <label>Expected species<select value={expectedSpecies} onChange={e => setExpectedSpecies(e.target.value)}><option value="">Let AI identify it</option>{species.data?.map(item => <option value={item.id} key={item.id}>{item.name_en || item.name}</option>)}</select></label>
          <label className="full">Notes<textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Describe symptoms, when the photo was taken, or the plant's location..." /></label>
        </div>
        {diagnosis.isError && <div className="error-box">{diagnosis.error instanceof Error ? diagnosis.error.message : "Unable to analyze the image."}</div>}
        <button className="button-primary submit-diagnosis" disabled={!file || diagnosis.isPending} onClick={() => diagnosis.mutate()}>{diagnosis.isPending ? "Analyzing..." : "Analyze with AI"}</button>
      </article>
      <article className="panel result-panel">
        {!result ? <div className="empty-state"><Stethoscope /><h3>Diagnosis results</h3><p>Select a leaf photo and run the analysis to see results.</p></div> : <DiagnosisResult result={result} />}
      </article>
    </section>
  </>;
}

function DiagnosisResult({ result }: { result: Diagnosis }) {
  const assessment = result.health_assessment;
  return <div className="diagnosis-result">
    <div className="result-heading"><span className={`status-badge ${result.status}`}>{statusLabel[result.status] ?? result.status}</span>{result.model && <small>Model {result.model.version}</small>}</div>
    <h2>{result.disease?.name || result.disease?.name_vi || "Unknown disease"}</h2>
    {result.plant?.name && <p className="result-plant">{result.plant.name || result.plant.name_vi}</p>}
    {result.prediction ? <>
      {result.message && <div className="notice">{result.message}</div>}
      <div className="confidence"><div><span>Confidence</span><b>{Math.round(result.prediction.confidence * 100)}%</b></div><div className="confidence-track"><i style={{ width: `${Math.round(result.prediction.confidence * 100)}%` }} /></div></div>
      <div className="top-predictions"><p className="eyebrow">TOP 3 PREDICTIONS</p>{result.prediction.top_predictions.map((item, index) => <div key={item.class}><span>{index + 1}. {item.class}</span><b>{Math.round(item.confidence * 100)}%</b></div>)}</div>
    </> : <div className="notice">{result.message || "Unable to determine a disease from this image."}</div>}
    {assessment && <div className="risk-row"><span>Risk level</span><b className={assessment.risk}>{riskLabel[assessment.risk]}</b></div>}
    {result.symptoms && <InfoBlock title="Symptoms" text={result.symptoms} />}
    {result.cause && <InfoBlock title="Possible cause" text={result.cause} />}
    <InfoBlock title="Recommendations" text={result.recommendation} />
    {result.prevention && <InfoBlock title="Prevention" text={result.prevention} />}
    {assessment?.scope && <p className="scope-note">{assessment.scope}</p>}
    {result.explainability?.heatmap && <div className="heatmap-block"><p className="eyebrow">{result.explainability.method === "grad-cam" ? "GRAD-CAM" : "INPUT-GRADIENT MAP (APPROXIMATION)"}</p><img src={result.explainability.heatmap} alt="Image areas that influenced the prediction" /></div>}
  </div>;
}

function InfoBlock({ title, text }: { title: string; text: string }) {
  return <div className="info-block"><b>{title}</b><p>{text}</p></div>;
}

function PlantsPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Plant | null>(null);
  const plants = useQuery({ queryKey: ["plants"], queryFn: () => apiRequest<Plant[]>("/api/v1/my-plants") });
  const species = useQuery({ queryKey: ["plant-species"], queryFn: () => apiRequest<PlantSpecies[]>("/api/v1/plants") });
  const [name, setName] = useState("");
  const [speciesId, setSpeciesId] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => apiRequest<Plant>(editing ? `/api/v1/my-plants/${editing.id}` : "/api/v1/my-plants", {
      method: editing ? "PUT" : "POST", headers: jsonHeaders(),
      body: JSON.stringify({ name, species: speciesId, location: location || null, notes: notes || null }),
    }),
    onSuccess: () => { setOpen(false); setEditing(null); setName(""); setSpeciesId(""); setLocation(""); setNotes(""); queryClient.invalidateQueries({ queryKey: ["plants"] }); queryClient.invalidateQueries({ queryKey: ["dashboard"] }); },
    onError: err => setError(err instanceof Error ? err.message : "Unable to save plant."),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiRequest<{ message: string }>(`/api/v1/my-plants/${id}`, { method: "DELETE" }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["plants"] }); queryClient.invalidateQueries({ queryKey: ["dashboard"] }); },
  });
  function openAdd() { setEditing(null); setName(""); setSpeciesId(species.data?.[0]?.id ?? ""); setLocation(""); setNotes(""); setError(""); setOpen(true); }
  function openEdit(plant: Plant) { setEditing(plant); setName(plant.name); setSpeciesId(plant.species); setLocation(plant.location ?? ""); setNotes(plant.notes ?? ""); setError(""); setOpen(true); }

  return <>
    <PageHeading eyebrow="PLANT MANAGEMENT" title="My plants" action={<button className="button-primary" onClick={openAdd}>+ Add plant</button>} />
    {plants.isLoading ? <div className="page-loading">Loading plants...</div> : plants.data?.length ? <section className="plant-grid-page">{plants.data.map(plant => <article className="plant-card-page" key={plant.id}><div className="plant-card-icon">🌿</div><div><p className="eyebrow">{plant.species}</p><h2>{plant.name}</h2>{plant.location && <p><b>Location:</b> {plant.location}</p>}<p className="muted">{plant.notes || "No notes yet."}</p></div><div className="card-actions"><button className="button-secondary" onClick={() => openEdit(plant)}>Edit</button><button className="button-danger" onClick={() => remove.mutate(plant.id)}>Delete</button></div></article>)}</section> : <div className="panel empty-state"><Sprout /><h3>No plants tracked</h3><p>Add a plant to link diagnoses and track its history.</p><button className="button-primary" onClick={openAdd}>Add your first plant</button></div>}
    {open && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false); }}><section className="modal"><div className="modal-heading"><div><p className="eyebrow">{editing ? "EDIT PLANT" : "NEW PLANT"}</p><h2>{editing ? "Update plant details" : "Create a plant profile"}</h2></div><button className="icon-button" onClick={() => setOpen(false)} aria-label="Close dialog"><X /></button></div><form className="plant-form" onSubmit={e => { e.preventDefault(); save.mutate(); }}>
      <label>Plant name<input value={name} onChange={e => setName(e.target.value)} required maxLength={120} /></label>
      <label>Supported species<select value={speciesId} onChange={e => setSpeciesId(e.target.value)} required>{species.data?.map(item => <option key={item.id} value={item.id}>{item.name_en || item.name}</option>)}</select></label>
      <label>Growing location<input value={location} onChange={e => setLocation(e.target.value)} maxLength={120} /></label>
      <label>Notes<textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={1000} /></label>
      {error && <div className="error-box">{error}</div>}
      <div className="modal-actions"><button type="button" className="button-secondary" onClick={() => setOpen(false)}>Cancel</button><button className="button-primary" disabled={save.isPending}>{save.isPending ? "Saving..." : "Save plant"}</button></div>
    </form></section></div>}
  </>;
}

function HistoryPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const history = useQuery({
    queryKey: ["diagnoses", status],
    queryFn: () => apiRequest<Diagnosis[]>(`/api/v1/diagnoses${status ? `?status=${encodeURIComponent(status)}` : ""}`),
  });
  const filtered = history.data?.filter(item => `${item.plant?.name} ${item.disease?.name} ${item.disease?.name_vi}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    <PageHeading eyebrow="HISTORY" title="Diagnosis history" />
    <section className="toolbar"><label><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by plant or disease" /></label><select value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option><option value="diagnosed">Disease detected</option><option value="healthy">Healthy</option><option value="uncertain">Uncertain</option><option value="unsupported_crop">Unsupported crop</option></select></section>
    {history.isLoading ? <div className="page-loading">Loading history...</div> : filtered?.length ? <section className="history-list">{filtered.map(item => <article className="history-row" key={item.id}><span className={`history-icon ${item.status}`}><Leaf /></span><div><b>{item.disease?.name || item.disease?.name_vi || statusLabel[item.status] || item.status}</b><small>{item.plant?.name || item.plant?.name_vi || "No plant linked"} · {item.created_at ? new Date(item.created_at).toLocaleString("en-US") : ""}</small></div><strong>{item.confidence ? `${Math.round(item.confidence * 100)}%` : "-"}</strong><span className={`status-badge ${item.status}`}>{statusLabel[item.status] ?? item.status}</span></article>)}</section> : <div className="panel empty-state"><ClipboardList /><h3>No diagnosis history</h3><p>Your diagnosis results will appear here.</p></div>}
  </>;
}

type Disease = { id: string; code: string; plant: string; name: string; name_vi: string; pathogen?: string; symptoms: string; conditions: string; treatment: string; prevention: string };

function DiseasesPage() {
  const [search, setSearch] = useState("");
  const [plant, setPlant] = useState("");
  const diseases = useQuery({ queryKey: ["diseases", search, plant], queryFn: () => apiRequest<Disease[]>(`/api/v1/diseases${search ? `?search=${encodeURIComponent(search)}${plant ? `&plant=${encodeURIComponent(plant)}` : ""}` : plant ? `?plant=${encodeURIComponent(plant)}` : ""}`) });
  const catalog = useQuery({ queryKey: ["disease-catalog"], queryFn: () => apiRequest<Disease[]>("/api/v1/diseases") });
  const plants = Array.from(new Set((catalog.data ?? []).map(item => item.plant))).sort();
  return <>
    <PageHeading eyebrow="PLANT KNOWLEDGE" title="Disease library" />
    <section className="library-summary"><div><b>{catalog.data?.length ?? "-"}</b><span>diseases in library</span></div><div><b>{plants.length}</b><span>plant species</span></div></section>
    <section className="toolbar"><label><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search diseases..." /></label><select value={plant} onChange={e => setPlant(e.target.value)}><option value="">All plant types</option>{plants.map(item => <option key={item} value={item}>{item}</option>)}</select></section>
    {diseases.isLoading ? <div className="page-loading">Loading library...</div> : diseases.data?.length ? <section className="disease-grid">{diseases.data.map(disease => <article className="disease-card" key={disease.id}><div className="disease-icon"><Leaf /></div><p className="eyebrow">{disease.plant}</p><h2>{disease.name || disease.name_vi}</h2><p>{disease.symptoms}</p><details><summary>Causes and care guidance</summary><p><b>Pathogen:</b> {disease.pathogen || "Not available"}</p><p><b>Conditions:</b> {disease.conditions}</p><p><b>Treatment:</b> {disease.treatment}</p><p><b>Prevention:</b> {disease.prevention}</p></details></article>)}</section> : <div className="panel empty-state"><Leaf /><h3>No matching diseases</h3><p>Try changing your search or plant filter.</p></div>}
  </>;
}

type CareLog = { id: string; plant_id?: string; kind: string; note?: string; occurred_at: string };
type Reminder = { id: string; plant_id?: string; kind: string; due_at: string; note?: string; completed: boolean };

function CarePage() {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState("Leaf check");
  const [note, setNote] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [reminderKind, setReminderKind] = useState("Watering");
  const [reminderNote, setReminderNote] = useState("");
  const [reminderPlantId, setReminderPlantId] = useState("");
  const logs = useQuery({ queryKey: ["care"], queryFn: () => apiRequest<CareLog[]>("/api/v1/care-logs") });
  const reminders = useQuery({ queryKey: ["reminders"], queryFn: () => apiRequest<Reminder[]>("/api/v1/reminders") });
  const plants = useQuery({ queryKey: ["plants"], queryFn: () => apiRequest<Plant[]>("/api/v1/my-plants") });
  const [plantId, setPlantId] = useState("");
  const [error, setError] = useState("");
  const careMutation = useMutation({
    mutationFn: () => apiRequest("/api/v1/care-logs", { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ kind, note: note || null, plant_id: plantId || null }) }),
    onSuccess: () => { setNote(""); setError(""); queryClient.invalidateQueries({ queryKey: ["care"] }); },
    onError: reason => setError(reason instanceof Error ? reason.message : "Unable to save the care log."),
  });
  const reminderMutation = useMutation({
    mutationFn: () => apiRequest("/api/v1/reminders", { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ kind: reminderKind, due_at: new Date(dueAt).toISOString(), note: reminderNote || null, plant_id: reminderPlantId || null }) }),
    onSuccess: () => { setDueAt(""); setReminderNote(""); setError(""); queryClient.invalidateQueries({ queryKey: ["reminders"] }); },
    onError: reason => setError(reason instanceof Error ? reason.message : "Unable to create the reminder."),
  });
  const completeReminder = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v1/reminders/${id}/complete`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ completed: true }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reminders"] }),
    onError: reason => setError(reason instanceof Error ? reason.message : "Unable to update the reminder."),
  });
  const openReminders = reminders.data?.filter(reminder => !reminder.completed).length;

  return <>
    <PageHeading eyebrow="PLANT CARE" title="Care schedule" />
    <section className="care-overview">
      <div className="care-overview-copy"><span className="care-overview-icon"><Sprout size={24} /></span><div><p className="eyebrow">HEALTHY PLANTS START WITH GOOD ROUTINES</p><h2>Build a simple care routine</h2><p>Log completed activities and schedule reminders so every plant gets timely care.</p></div></div>
      <div className="care-overview-stats"><div><b>{logs.data?.length ?? (logs.isLoading ? "…" : "—")}</b><span>Activities logged</span></div><div><b>{openReminders ?? (reminders.isLoading ? "…" : "—")}</b><span>Tasks to do</span></div></div>
    </section>
    {error && <div className="error-box care-error">{error}</div>}
    <section className="care-form-grid">
      <article className="panel care-form-panel"><div className="care-panel-heading"><span className="care-panel-icon"><ClipboardList size={20} /></span><div><p className="eyebrow">CARE LOG</p><h2>Log an activity</h2><p>Record something you have done for your plant.</p></div></div><form className="plant-form" onSubmit={e => { e.preventDefault(); setError(""); careMutation.mutate(); }}>
        <label>Activity<select value={kind} onChange={e => setKind(e.target.value)}><option>Leaf check</option><option>Watering</option><option>Fertilizing</option><option>Pruning</option><option>Disease treatment</option><option>Other</option></select></label>
        <label>Plant<select value={plantId} onChange={e => setPlantId(e.target.value)}><option value="">All plants</option>{plants.data?.map(plant => <option key={plant.id} value={plant.id}>{plant.name}</option>)}</select></label>
        <label>Notes<textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Add a note about this activity..." /></label>
        <button className="button-primary" disabled={careMutation.isPending}>{careMutation.isPending ? "Saving..." : "Save care log"}</button>
      </form></article>
      <article className="panel care-form-panel"><div className="care-panel-heading"><span className="care-panel-icon reminder"><Bell size={20} /></span><div><p className="eyebrow">REMINDERS</p><h2>Schedule plant care</h2><p>Choose a task and when you want to be reminded.</p></div></div><form className="plant-form" onSubmit={e => { e.preventDefault(); if (dueAt && !Number.isNaN(Date.parse(dueAt))) { setError(""); reminderMutation.mutate(); } }}>
        <label>Task<select value={reminderKind} onChange={e => setReminderKind(e.target.value)}><option>Watering</option><option>Leaf check</option><option>Fertilizing</option><option>Pruning</option><option>Disease treatment</option><option>Other</option></select></label>
        <label>Plant<select value={reminderPlantId} onChange={e => setReminderPlantId(e.target.value)}><option value="">All plants</option>{plants.data?.map(plant => <option key={plant.id} value={plant.id}>{plant.name}</option>)}</select></label>
        <label>Date and time<input type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)} required /></label>
        <label>Notes<textarea value={reminderNote} onChange={e => setReminderNote(e.target.value)} placeholder="Add an optional note..." /></label>
        <button className="button-primary" disabled={reminderMutation.isPending}>{reminderMutation.isPending ? "Creating..." : "Create reminder"}</button>
      </form></article>
    </section>
    <section className="care-content-grid">
      <article className="panel care-list-panel"><div className="care-list-heading"><div><p className="eyebrow">CARE LOG</p><h2>Recent activity</h2></div><span className="care-list-count">{logs.data?.length ?? (logs.isLoading ? "…" : "—")}</span></div>{logs.isLoading ? <div className="page-loading">Loading care logs...</div> : logs.isError ? <div className="error-box">{logs.error instanceof Error ? logs.error.message : "Unable to load care logs."}</div> : logs.data?.length ? <div className="care-timeline">{logs.data.map(log => <div className="care-timeline-item" key={log.id}><span className="care-timeline-icon"><Sprout size={18} /></span><div className="care-timeline-copy"><div><b>{log.kind}</b><time>{new Date(log.occurred_at).toLocaleString("en-US")}</time></div><p>{log.note || "No notes"}</p></div></div>)}</div> : <div className="empty-state"><ClipboardList /><p>No care activities yet.</p></div>}</article>
      <article className="panel care-list-panel"><div className="care-list-heading"><div><p className="eyebrow">PLAN</p><h2>Upcoming tasks</h2></div><span className="care-list-count">{openReminders ?? (reminders.isLoading ? "…" : "—")}</span></div>{reminders.isLoading ? <div className="page-loading">Loading reminders...</div> : reminders.isError ? <div className="error-box">{reminders.error instanceof Error ? reminders.error.message : "Unable to load reminders."}</div> : reminders.data?.length ? <div className="care-reminder-list">{reminders.data.map(reminder => <div className={`care-reminder-item ${reminder.completed ? "completed" : ""}`} key={reminder.id}><span className="care-reminder-icon"><Bell size={17} /></span><div className="care-reminder-copy"><b>{reminder.kind}</b><small>{new Date(reminder.due_at).toLocaleString("en-US")}</small>{reminder.note && <p>{reminder.note}</p>}</div><div className="care-reminder-action">{reminder.completed ? <span className="care-status complete">Completed</span> : <button className="care-complete-button" disabled={completeReminder.isPending} onClick={() => completeReminder.mutate(reminder.id)}>Mark complete</button>}</div></div>)}</div> : <div className="empty-state"><Bell /><p>No reminders yet.</p></div>}</article>
    </section>
  </>;
}

function NotificationsPage() {
  const queryClient = useQueryClient();
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: () => apiRequest<Array<{ id: string; title: string; message: string; is_read: number; created_at: string }>>("/api/v1/notifications") });
  const read = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/v1/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });
  return <><PageHeading eyebrow="NOTIFICATIONS" title="Your notifications" /><section className="panel">{notifications.data?.length ? notifications.data.map(item => <button className={`notification-row ${item.is_read ? "read" : ""}`} key={item.id} onClick={() => read.mutate(item.id)}><Bell /><div><b>{item.title}</b><p>{item.message}</p><small>{new Date(item.created_at).toLocaleString("en-US")}</small></div></button>) : <div className="empty-state"><Bell /><h3>No new notifications</h3></div>}</section></>;
}

function AdminPage() {
  const queryClient = useQueryClient();
  const [userSearch, setUserSearch] = useState("");
  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => apiRequest<Array<{ id: string; email: string; name: string; role: string; is_active: boolean | number }>>("/api/v1/admin/users") });
  const scans = useQuery({ queryKey: ["admin-scans"], queryFn: () => apiRequest<Array<{ id: string; plant: string; disease_code: string; status: string; confidence: number }>>("/api/v1/admin/scans") });
  const models = useQuery({ queryKey: ["admin-models"], queryFn: () => apiRequest<Array<{ id: string; name: string; version: string; status: string }>>("/api/v1/admin/models") });
  const evaluation = useQuery({ queryKey: ["admin-evaluation"], queryFn: () => apiRequest<{ evaluation: Record<string, number>; metrics: string[] }>("/api/v1/admin/model-evaluations") });
  const audit = useQuery({ queryKey: ["admin-audit"], queryFn: () => apiRequest<Array<{ id: string; actor_id: string; action: string; target_type: string; created_at: string }>>("/api/v1/admin/audit-logs") });
  const lockUser = useMutation({ mutationFn: (userId: string) => apiRequest(`/api/v1/admin/users/${userId}/lock`, { method: "POST" }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-users"] }) });
  const visibleUsers = users.data?.filter(user => `${user.name} ${user.email}`.toLowerCase().includes(userSearch.toLowerCase()));
  return <>
    <PageHeading eyebrow="ADMINISTRATION" title="System administration" />
    <section className="stat-grid">
      <article><span><Users /></span><b>{users.data?.length ?? "-"}</b><p>Users</p></article>
      <article><span><Camera /></span><b>{scans.data?.length ?? "-"}</b><p>Predictions</p></article>
      <article><span><ShieldCheck /></span><b>{models.data?.length ?? "-"}</b><p>Model versions</p></article>
      <article><span><Settings /></span><b>{audit.data?.length ?? "-"}</b><p>Audit events</p></article>
    </section>
    <section className="dashboard-grid">
      <article className="panel"><div className="panel-heading"><p className="eyebrow">MODEL EVALUATION</p><h2>Performance metrics</h2></div>{evaluation.isError ? <div className="notice">No model evaluation report is available.</div> : evaluation.data ? <div className="metric-grid">{Object.entries(evaluation.data.evaluation).filter(([key]) => key !== "classes").map(([key, value]) => typeof value === "number" && <div key={key}><small>{key}</small><b>{key.includes("accuracy") || key.includes("f1") || key.includes("precision") || key.includes("recall") ? `${(value * 100).toFixed(1)}%` : value}</b></div>)}</div> : <div className="page-loading">Loading metrics...</div>}</article>
      <article className="panel"><div className="panel-heading"><p className="eyebrow">USERS</p><h2>Account management</h2></div><section className="toolbar"><label><Search size={16} /><input value={userSearch} onChange={event => setUserSearch(event.target.value)} placeholder="Search name or email" /></label></section><div className="admin-table">{visibleUsers?.map(user => <div key={user.id}><b>{user.name}</b><span>{user.email}</span><em>{user.role} · {user.is_active ? "Active" : "Locked"}</em>{user.role !== "ADMIN" && <button className="button-secondary" disabled={lockUser.isPending} onClick={() => lockUser.mutate(user.id)}>{user.is_active ? "Lock account" : "Unlock account"}</button>}</div>)}</div></article>
    </section>
  </>;
}

function ProfilePage() {
  const [name, setName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const me = useUser();
  useEffect(() => { if (me.data) setName(me.data.name); }, [me.data]);
  const mutation = useMutation({
    mutationFn: async () => {
      await apiRequest("/api/v1/auth/me", { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ name }) });
      if (currentPassword && newPassword) await apiRequest("/api/v1/auth/password", { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }) });
    },
    onSuccess: () => setMessage("Profile updated successfully."),
  });
  return <><PageHeading eyebrow="ACCOUNT" title="Profile" /><section className="panel profile-page"><form className="plant-form" onSubmit={e => { e.preventDefault(); mutation.mutate(); }}><label>Full name<input value={name} onChange={e => setName(e.target.value)} required /></label><label>Email<input value={me.data?.email ?? ""} disabled /></label><label>Current password<input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} /></label><label>New password<input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} minLength={8} /></label>{message && <div className="success-box">{message}</div>}<button className="button-primary" disabled={mutation.isPending}>{mutation.isPending ? "Saving..." : "Save changes"}</button></form></section></>;
}

function DiseaseLibraryRoute() {
  if (getToken()) {
    return <Protected><AppShell><DiseasesPage /></AppShell></Protected>;
  }
  return <PublicLayout><main className="public-content"><DiseasesPage /></main></PublicLayout>;
}

export function App() {
  return <Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/login" element={<AuthPage />} />
    <Route path="/register" element={<AuthPage register />} />
    <Route path="/diseases" element={<DiseaseLibraryRoute />} />
    <Route path="/*" element={<Protected><AppShell><Routes>
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/diagnosis" element={<DiagnosisPage />} />
      <Route path="/plants" element={<PlantsPage />} />
      <Route path="/history" element={<HistoryPage />} />
      <Route path="/diseases" element={<DiseasesPage />} />
      <Route path="/care" element={<CarePage />} />
      <Route path="/notifications" element={<NotificationsPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/admin" element={<Protected admin><AdminPage /></Protected>} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes></AppShell></Protected>} />
  </Routes>;
}
