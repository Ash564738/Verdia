import React, { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell, Bug, Camera, ChevronDown, ClipboardList, Home, Leaf, LogOut, Menu, Search,
  KeyRound, Settings, ShieldCheck, Sprout, Stethoscope, Users, UserRound, X,
} from "lucide-react";
import { apiImage, apiRequest, clearSession, getToken, jsonHeaders, setToken, ApiError } from "../services/api";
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

function diagnosisDisplayName(diagnosis: Pick<Diagnosis, "status" | "disease">) {
  if (["healthy", "uncertain", "unknown_disease", "unsupported_crop", "poor_image_quality", "invalid_image"].includes(diagnosis.status)) {
    return statusLabel[diagnosis.status] ?? diagnosis.status;
  }
  return diagnosis.disease?.name || statusLabel[diagnosis.status] || "Diagnosis";
}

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
  { to: "/profile", label: "Profile", icon: Settings },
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
        {data.recent_diagnoses.length ? <div className="activity-list">{data.recent_diagnoses.slice(0, 6).map((item, index) => <div className="activity-row" key={`${item.id}-${index}`}><span className={`activity-dot ${item.status}`} /><div><b>{diagnosisDisplayName(item)}</b><small>{item.plant?.name}</small></div><strong>{item.confidence ? `${Math.round(item.confidence * 100)}%` : "-"}</strong></div>)}</div> : <div className="empty-state"><Camera /><h3>No diagnoses yet</h3><p>Upload a leaf photo to get your first result.</p></div>}
      </article>
      <article className="panel"><div className="panel-heading"><p className="eyebrow">RESULTS</p><h2>Current plant health</h2></div>
        <div className="health-ring" style={{ "--healthy": `${Math.round((healthy / total) * 100)}%` } as React.CSSProperties}><strong>{Math.round((healthy / total) * 100)}%</strong><small>healthy</small></div>
        <div className="legend"><span><i className="green" />Healthy <b>{healthy}</b></span><span><i className="amber" />Needs attention <b>{diseased}</b></span></div>
      </article>
    </section>
  </>;
}

function DiagnosisPage() {
  const [searchParams] = useSearchParams();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [plantId, setPlantId] = useState(() => searchParams.get("plant_id") ?? "");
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
  const guidance = getEnglishDiseaseCopy(result.disease?.canonical_class_id);
  const unsupportedCrop = result.status === "unsupported_crop";
  const message = unsupportedCrop
    ? "This plant species is outside the model's supported classes. No disease conclusion is available."
    : result.message;
  return <div className="diagnosis-result">
    <div className="result-heading"><span className={`status-badge ${result.status}`}>{statusLabel[result.status] ?? result.status}</span>{result.model && <small>Model {result.model.version}</small>}</div>
    <h2>{diagnosisDisplayName(result)}</h2>
    {result.plant?.name && <p className="result-plant">{result.plant.name}</p>}
    {result.prediction ? <>
      {message && <div className="notice">{message}</div>}
      <div className="confidence"><div><span>Confidence</span><b>{Math.round(result.prediction.confidence * 100)}%</b></div><div className="confidence-track"><i style={{ width: `${Math.round(result.prediction.confidence * 100)}%` }} /></div></div>
      <div className="top-predictions"><p className="eyebrow">TOP 3 PREDICTIONS</p>{result.prediction.top_predictions.map((item, index) => <div key={item.class}><span>{index + 1}. {item.class}</span><b>{Math.round(item.confidence * 100)}%</b></div>)}</div>
    </> : <div className="notice">{message || "Unable to determine a disease from this image."}</div>}
    {assessment && <div className="risk-row"><span>Risk level</span><b className={assessment.risk}>{riskLabel[assessment.risk]}</b></div>}
    {(result.symptoms || unsupportedCrop) && <InfoBlock title="Symptoms" text={unsupportedCrop ? "The model has no matching class for the selected plant species." : guidance?.symptoms ?? result.symptoms ?? ""} />}
    {(result.cause || unsupportedCrop) && <InfoBlock title="Possible cause" text={unsupportedCrop ? "This species is outside the model's supported training classes." : guidance?.conditions ?? result.cause ?? ""} />}
    <InfoBlock title="Recommendations" text={unsupportedCrop ? "Choose a supported plant species or retake the photo with a supported plant." : guidance?.treatment ?? result.recommendation} />
    {(result.prevention || unsupportedCrop) && <InfoBlock title="Prevention" text={unsupportedCrop ? "Check the supported species list before running another diagnosis." : guidance?.prevention ?? result.prevention ?? ""} />}
    {assessment?.scope && <p className="scope-note">This assessment covers visible leaf areas only; it does not assess roots, soil nutrition, or the whole plant.</p>}
    {result.explainability?.heatmap && <div className="heatmap-block"><p className="eyebrow">{result.explainability.method === "grad-cam" ? "GRAD-CAM" : "INPUT-GRADIENT MAP (APPROXIMATION)"}</p><img src={result.explainability.heatmap} alt="Image areas that influenced the prediction" /></div>}
  </div>;
}

function InfoBlock({ title, text }: { title: string; text: string }) {
  return <div className="info-block"><b>{title}</b><p>{text}</p></div>;
}

function usePrivateImage(path: string | null) {
  const [imageUrl, setImageUrl] = useState("");
  const [imageError, setImageError] = useState("");
  const [loading, setLoading] = useState(() => Boolean(path));

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setImageUrl("");
    setImageError("");
    setLoading(Boolean(path));
    if (!path) return () => { active = false; };

    void apiImage(path)
      .then(url => {
        objectUrl = url;
        if (active) setImageUrl(url);
        else URL.revokeObjectURL(url);
      })
      .catch((reason: unknown) => {
        if (active) {
          setImageError(reason instanceof ApiError && reason.status === 404
            ? "Image is unavailable."
            : reason instanceof Error ? reason.message : "Could not load image.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  return { imageUrl, imageError, loading };
}

function PrivateImage({
  path,
  alt,
  className,
  fallback,
  loadingText = "Loading photo...",
  unavailableText = "Photo unavailable",
}: {
  path: string | null;
  alt: string;
  className: string;
  fallback: React.ReactNode;
  loadingText?: string;
  unavailableText?: string;
}) {
  const { imageUrl, imageError, loading } = usePrivateImage(path);
  if (loading) return <div className={`${className} private-image-placeholder private-image-loading`} role="status" aria-label={loadingText}><span><i aria-hidden="true" />{loadingText}</span></div>;
  if (imageUrl) return <img className={className} src={imageUrl} alt={alt} />;
  return <div className={`${className} private-image-placeholder`} role="img" aria-label={imageError || alt}>
    {imageError ? <span>{unavailableText}</span> : fallback}
  </div>;
}

function PlantsPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Plant | null>(null);
  const plants = useQuery({ queryKey: ["plants"], queryFn: () => apiRequest<Plant[]>("/api/v1/my-plants") });
  const diagnoses = useQuery({ queryKey: ["diagnoses"], queryFn: () => apiRequest<Diagnosis[]>("/api/v1/diagnoses") });
  const species = useQuery({ queryKey: ["plant-species"], queryFn: () => apiRequest<PlantSpecies[]>("/api/v1/plants") });
  const [name, setName] = useState("");
  const [speciesId, setSpeciesId] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return;
    }
    const previewUrl = URL.createObjectURL(imageFile);
    setImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [imageFile]);
  const save = useMutation({
    mutationFn: async () => ({
      plant: await apiRequest<Plant>(editing ? `/api/v1/my-plants/${editing.id}` : "/api/v1/my-plants", {
        method: editing ? "PUT" : "POST", headers: jsonHeaders(),
        body: JSON.stringify({ name, species: speciesId, location: location || null, notes: notes || null, image_path: editing?.image_path ?? null }),
      }),
      photo: imageFile,
    }),
    onSuccess: async ({ plant, photo }) => {
      if (photo) {
        const form = new FormData();
        form.append("file", photo);
        try {
          await apiRequest(`/api/v1/my-plants/${encodeURIComponent(plant.id)}/image`, {
            method: "POST",
            body: form,
          });
        } catch (reason) {
          setEditing(plant);
          setError(`Plant details were saved, but the photo could not be uploaded: ${reason instanceof Error ? reason.message : "Unknown error"}`);
          await queryClient.invalidateQueries({ queryKey: ["plants"] });
          return;
        }
      }
      setOpen(false);
      setEditing(null);
      setName("");
      setSpeciesId("");
      setLocation("");
      setNotes("");
      setImageFile(null);
      setError("");
      await queryClient.invalidateQueries({ queryKey: ["plants"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: err => setError(err instanceof Error ? err.message : "Unable to save plant."),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiRequest<{ message: string }>(`/api/v1/my-plants/${id}`, { method: "DELETE" }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["plants"] }); queryClient.invalidateQueries({ queryKey: ["dashboard"] }); },
  });
  function openAdd() { setEditing(null); setName(""); setSpeciesId(species.data?.[0]?.id ?? ""); setLocation(""); setNotes(""); setImageFile(null); setError(""); setOpen(true); }
  function openEdit(plant: Plant) { setEditing(plant); setName(plant.name); setSpeciesId(plant.species); setLocation(plant.location ?? ""); setNotes(plant.notes ?? ""); setImageFile(null); setError(""); setOpen(true); }

  return <>
    <PageHeading eyebrow="PLANT MANAGEMENT" title="My plants" action={<button className="button-primary" onClick={openAdd}>+ Add plant</button>} />
    {plants.isLoading ? <div className="page-loading">Loading plants...</div> : plants.data?.length ? <section className="plant-grid-page">{plants.data.map(plant => {
      const linkedDiagnoses = (diagnoses.data ?? [])
        .filter(diagnosis => diagnosis.tracked_plant_id === plant.id)
        .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
      const latestDiagnosis = linkedDiagnoses[0];
      return <article className="plant-card-page" key={plant.id}>
        <div className="plant-card-photo">
          <PrivateImage path={plant.image_path ? `/api/v1/my-plants/${encodeURIComponent(plant.id)}/image?inline=true` : null} alt={`${plant.name} photo`} className="plant-card-icon" fallback={<Sprout size={32} />} />
        </div>
        <div className="plant-card-details">
          <p className="eyebrow">{plant.species}</p>
          <h2>{plant.name}</h2>
          <p className="plant-card-location"><b>Location:</b> {plant.location || "Not set"}</p>
          <p className="muted plant-card-notes">{plant.notes || "No notes yet."}</p>
        </div>
        <section className="plant-health-summary" aria-label={`Diagnosis status for ${plant.name}`}>
          <div className="plant-health-heading">
            <p className="eyebrow">LATEST LINKED DIAGNOSIS</p>
            <NavLink className="button-secondary plant-diagnose-button" to={`/diagnosis?plant_id=${encodeURIComponent(plant.id)}`}>Diagnose this plant</NavLink>
          </div>
          <div className="plant-health-copy">
            {diagnoses.isLoading ? <p className="muted">Loading diagnosis history...</p> : diagnoses.isError ? <p className="error-text">Unable to load diagnosis history.</p> : latestDiagnosis ? <>
              <div className="plant-health-title"><b>{diagnosisDisplayName(latestDiagnosis)}</b><span className={`status-badge ${latestDiagnosis.status}`}>{statusLabel[latestDiagnosis.status] ?? latestDiagnosis.status}</span></div>
              <small>{latestDiagnosis.created_at ? new Date(latestDiagnosis.created_at).toLocaleString("en-US") : "Date unavailable"} · {Math.round((latestDiagnosis.prediction?.confidence ?? latestDiagnosis.confidence) * 100)}% confidence</small>
            </> : <p className="muted">No diagnosis is linked to this plant yet.</p>}
            {linkedDiagnoses.length > 0 && <NavLink className="plant-history-link" to={`/history?plant_id=${encodeURIComponent(plant.id)}`}>View history ({linkedDiagnoses.length})</NavLink>}
          </div>
        </section>
        <div className="card-actions"><button className="button-secondary" onClick={() => openEdit(plant)}>Edit</button><button className="button-danger" onClick={() => remove.mutate(plant.id)}>Delete</button></div>
      </article>;
    })}</section> : <div className="panel empty-state"><Sprout /><h3>No plants tracked</h3><p>Add a plant to link diagnoses and track its history.</p><button className="button-primary" onClick={openAdd}>Add your first plant</button></div>}
    {open && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false); }}><section className="modal"><div className="modal-heading"><div><p className="eyebrow">{editing ? "EDIT PLANT" : "NEW PLANT"}</p><h2>{editing ? "Update plant details" : "Create a plant profile"}</h2></div><button className="icon-button" onClick={() => setOpen(false)} aria-label="Close dialog"><X /></button></div><form className="plant-form" onSubmit={e => { e.preventDefault(); setError(""); save.mutate(); }}>
      <label>Plant name<input value={name} onChange={e => setName(e.target.value)} required maxLength={120} /></label>
      <label>Supported species<select value={speciesId} onChange={e => setSpeciesId(e.target.value)} required>{species.data?.map(item => <option key={item.id} value={item.id}>{item.name_en || item.name}</option>)}</select></label>
      <label className="plant-photo-label">Photo of your plant
        <div className="plant-photo-preview">
          {imagePreview ? <img src={imagePreview} alt="Selected plant" /> : editing?.image_path ? <PrivateImage path={`/api/v1/my-plants/${encodeURIComponent(editing.id)}/image?inline=true`} alt={`${editing.name} photo`} className="plant-photo-image" fallback={<Sprout size={28} />} /> : <div className="plant-photo-placeholder"><Sprout size={28} /><span>No photo added</span></div>}
        </div>
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
          const file = event.target.files?.[0];
          if (!file) return;
          if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
            setError("Choose a JPG, PNG, or WEBP photo.");
            setImageFile(null);
            event.target.value = "";
            return;
          }
          if (file.size > 10 * 1024 * 1024) {
            setError("Plant photos must be smaller than 10 MB.");
            setImageFile(null);
            event.target.value = "";
            return;
          }
          setError("");
          setImageFile(file);
        }} />
        <small>JPG, PNG, or WEBP · 10 MB maximum</small>
      </label>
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
  const [searchParams] = useSearchParams();
  const trackedPlantId = searchParams.get("plant_id") ?? "";
  const [selectedId, setSelectedId] = useState("");
  const history = useQuery({
    queryKey: ["diagnoses", status, trackedPlantId],
    queryFn: () => {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (trackedPlantId) params.set("plant_id", trackedPlantId);
      const query = params.toString();
      return apiRequest<Diagnosis[]>(`/api/v1/diagnoses${query ? `?${query}` : ""}`);
    },
  });
  const selectedDiagnosis = useQuery({
    queryKey: ["diagnosis-detail", selectedId],
    queryFn: () => apiRequest<Diagnosis>(`/api/v1/diagnoses/${encodeURIComponent(selectedId)}`),
    enabled: Boolean(selectedId),
  });
  const filtered = history.data?.filter(item => `${item.plant?.name} ${item.disease?.name} ${item.disease?.name_vi}`.toLowerCase().includes(search.toLowerCase()));
  const selectedSummary = history.data?.find(item => item.id === selectedId);
  const detail = selectedDiagnosis.data ?? selectedSummary;
  const detailGuidance = detail ? getEnglishDiseaseCopy(detail.disease?.canonical_class_id) : undefined;
  const detailRecommendation = detail?.status === "unsupported_crop"
    ? "Choose a supported plant species or retake the photo with a supported plant."
    : detailGuidance?.treatment ?? detail?.recommendation;
  return <>
    <PageHeading eyebrow="HISTORY" title="Diagnosis history" />
    <section className="toolbar"><label><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by plant or disease" /></label><select value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option><option value="diagnosed">Disease detected</option><option value="healthy">Healthy</option><option value="uncertain">Uncertain</option><option value="unsupported_crop">Unsupported crop</option></select></section>
    <p className="history-help">{trackedPlantId ? "Showing diagnosis results linked to this plant. Select a result to review its saved prediction and care guidance." : "Select a result to review its saved prediction and care guidance."}</p>
    {history.isLoading ? <div className="page-loading">Loading history...</div> : filtered?.length ? <section className="history-list">{filtered.map(item => <button type="button" className="history-row history-row-button" key={item.id} onClick={() => setSelectedId(item.id)} aria-label={`View saved diagnosis for ${item.plant?.name || "plant"}`}>
      <span className={`history-icon ${item.status}`}><Leaf /></span>
      <span className="history-copy"><b>{diagnosisDisplayName(item)}</b><small>{item.plant?.name || "No plant linked"} · {item.created_at ? new Date(item.created_at).toLocaleString("en-US") : ""}</small></span>
      <strong>{item.confidence ? `${Math.round(item.confidence * 100)}%` : "-"}</strong>
      <span className={`status-badge ${item.status}`}>{statusLabel[item.status] ?? item.status}</span>
    </button>)}</section> : <div className="panel empty-state"><ClipboardList /><h3>No diagnosis history</h3><p>Your diagnosis results will appear here.</p></div>}
    {selectedId && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedId(""); }}>
      <section className="modal diagnosis-detail-modal" role="dialog" aria-modal="true" aria-labelledby="diagnosis-detail-title">
        <div className="modal-heading"><div><p className="eyebrow">SAVED DIAGNOSIS</p><h2 id="diagnosis-detail-title">{detail ? diagnosisDisplayName(detail) : "Diagnosis details"}</h2></div><button type="button" className="icon-button" onClick={() => setSelectedId("")} aria-label="Close diagnosis details"><X /></button></div>
        {selectedDiagnosis.isLoading && !selectedDiagnosis.data ? <div className="page-loading">Loading diagnosis details...</div> : null}
        {selectedDiagnosis.isError ? <div className="error-box">Could not load the saved diagnosis details. The summary remains available below.</div> : null}
        {detail ? <>
          <PrivateImage path={`/api/v1/diagnoses/${encodeURIComponent(detail.id)}/image?inline=true`} alt="Original leaf photo for this diagnosis" className="diagnosis-original-image" loadingText="Loading original photo..." unavailableText="Original photo unavailable" fallback={<span>Original photo unavailable</span>} />
          <div className="diagnosis-detail-meta"><span>{detail.plant?.name || "No plant linked"}</span><span className={`status-badge ${detail.status}`}>{statusLabel[detail.status] ?? detail.status}</span></div>
          <p className="muted">{detail.created_at ? new Date(detail.created_at).toLocaleString("en-US") : ""}</p>
          <div className="diagnosis-detail-confidence"><b>Confidence</b><strong>{Math.round((detail.prediction?.confidence ?? detail.confidence) * 100)}%</strong></div>
          {detail.prediction?.top_predictions?.length ? <section className="diagnosis-detail-section"><h3>Other possible results</h3>{detail.prediction.top_predictions.map((prediction, index) => <div className="diagnosis-prediction-row" key={prediction.canonical_class_id ?? `${prediction.class}-${index}`}><span>{prediction.class.replaceAll("_", " ")}</span><b>{Math.round(prediction.confidence * 100)}%</b></div>)}</section> : null}
          {detailGuidance?.symptoms || detail.symptoms ? <section className="diagnosis-detail-section"><h3>Symptoms</h3><p>{detailGuidance?.symptoms ?? detail.symptoms}</p></section> : null}
          {detailRecommendation ? <section className="diagnosis-detail-section"><h3>Care guidance</h3><p>{detailRecommendation}</p></section> : null}
        </> : null}
      </section>
    </div>}
  </>;
}

type Disease = { id: string; code: string; canonical_class_id?: string | null; plant: string; name: string; name_vi: string; pathogen?: string; symptoms: string; conditions: string; treatment: string; prevention: string };

type DiseaseCopy = Pick<Disease, "symptoms" | "conditions" | "treatment" | "prevention">;

const healthyLeafCopy: DiseaseCopy = {
  symptoms: "No obvious leaf damage is visible.",
  conditions: "Normal growing conditions.",
  treatment: "Continue routine monitoring; no disease treatment is indicated.",
  prevention: "Water consistently, maintain balanced nutrition, and remove fallen leaves.",
};

const englishDiseaseCopy: Record<string, DiseaseCopy> = {
  apple__apple_scab: { symptoms: "Olive-brown spots appear on the leaves.", conditions: "Leaves stay wet for long periods and airflow is limited.", treatment: "Collect fallen leaves, prune the canopy, and avoid overhead watering.", prevention: "Keep the canopy open and remove fallen leaves." },
  apple__black_rot: { symptoms: "Dark brown spots may spread from leaves to fruit.", conditions: "High humidity and wounds on leaves or fruit.", treatment: "Remove infected leaves and branches; sanitize pruning tools.", prevention: "Prune damaged branches and remove plant debris." },
  apple__cedar_apple_rust: { symptoms: "Orange or yellow spots develop on leaves.", conditions: "Prolonged leaf wetness near alternate host plants.", treatment: "Remove severely affected leaves and reduce prolonged leaf wetness.", prevention: "Water at the base and improve spacing for airflow." },
  apple__healthy: healthyLeafCopy,
  blueberry__healthy: healthyLeafCopy,
  bell_pepper__bacterial_spot: { symptoms: "Brown lesions appear; leaves may yellow and drop.", conditions: "Warm, humid weather and wet foliage.", treatment: "Remove affected leaves and follow local plant-health guidance.", prevention: "Water at the base and sanitize tools between plants." },
  bell_pepper__healthy: healthyLeafCopy,
  cherry__powdery_mildew: { symptoms: "White, powdery growth appears on the leaf surface.", conditions: "Humid air and poor airflow around the plant.", treatment: "Remove severely affected leaves and improve airflow.", prevention: "Avoid wetting foliage and remove fallen leaves." },
  cherry__healthy: healthyLeafCopy,
  corn__cercospora_leaf_spot_gray_leaf_spot: { symptoms: "Long, rectangular gray-brown lesions form between leaf veins.", conditions: "Warm, humid weather that persists over time.", treatment: "Remove heavily affected plant debris and monitor nearby leaves.", prevention: "Rotate crops and choose suitable resistant varieties." },
  corn__common_rust: { symptoms: "Raised orange-brown pustules form on the leaves.", conditions: "Humid foliage and weather favorable to fungal growth.", treatment: "Remove severely affected leaves and monitor disease spread.", prevention: "Water at the base and rotate crops." },
  corn__northern_leaf_blight: { symptoms: "Long, cigar-shaped brown lesions develop on leaves.", conditions: "Warm, humid weather and prolonged leaf wetness.", treatment: "Remove infected crop residue and monitor leaves for new lesions.", prevention: "Rotate crops and maintain good airflow." },
  corn__healthy: healthyLeafCopy,
  grape__black_rot: { symptoms: "Brown leaf spots may darken and dry out.", conditions: "High humidity and leaves that remain wet for long periods.", treatment: "Remove infected leaves and fruit, then clear plant debris.", prevention: "Improve airflow and water at the base of the vine." },
  grape__esca_black_measles: { symptoms: "Red-brown leaf patches and dark streaks may appear.", conditions: "Older vines, pruning wounds, and fungal infection.", treatment: "Prune severely affected parts and sanitize tools.", prevention: "Avoid unnecessary wounds and inspect vines regularly." },
  grape__leaf_blight_isariopsis_leaf_spot: { symptoms: "Brown areas spread across the leaves.", conditions: "High humidity and prolonged leaf wetness.", treatment: "Remove severely affected leaves and open the canopy.", prevention: "Avoid overhead watering and maintain airflow." },
  grape__healthy: healthyLeafCopy,
  orange__huanglongbing_citrus_greening: { symptoms: "Leaves show uneven yellowing with green veins; fruit may be small or misshapen.", conditions: "The disease is spread mainly by Asian citrus psyllids or infected planting material.", treatment: "Isolate suspected trees and contact your local plant-health authority for guidance.", prevention: "Use certified disease-free plants and manage psyllids according to local guidance." },
  peach__bacterial_spot: { symptoms: "Brown spots with irregular edges appear on the leaves.", conditions: "Rain and wind can spread bacteria and damage leaf tissue.", treatment: "Remove severely affected leaves and avoid overhead watering.", prevention: "Maintain an open canopy and good airflow." },
  peach__healthy: healthyLeafCopy,
  potato__early_blight: { symptoms: "Brown spots with concentric rings often appear on older leaves.", conditions: "Older leaves and foliage that remains wet for long periods.", treatment: "Remove severely affected leaves and keep foliage as dry as possible.", prevention: "Rotate crops and water at the base." },
  potato__late_blight: { symptoms: "Brown lesions can spread rapidly across leaves.", conditions: "Cool, humid weather and prolonged leaf wetness.", treatment: "Isolate severely affected plants and seek local plant-health advice.", prevention: "Reduce leaf wetness and remove infected plant debris." },
  potato__healthy: healthyLeafCopy,
  raspberry__healthy: healthyLeafCopy,
  soybean__healthy: healthyLeafCopy,
  squash__powdery_mildew: { symptoms: "White, powdery patches appear on the leaves.", conditions: "Poor airflow and humid foliage.", treatment: "Remove severely affected leaves and improve airflow.", prevention: "Avoid overhead watering and keep plants spaced apart." },
  strawberry__leaf_scorch: { symptoms: "Purple-brown spots may spread from the edges of the leaves.", conditions: "Warm weather and leaves that remain wet for long periods.", treatment: "Remove severely affected leaves and keep foliage dry.", prevention: "Water at the base and remove fallen leaves." },
  strawberry__healthy: healthyLeafCopy,
  tomato__bacterial_spot: { symptoms: "Small brown spots appear; leaves may yellow and drop.", conditions: "Warm, humid weather and wet foliage.", treatment: "Remove infected leaves and avoid overhead watering.", prevention: "Sanitize tools and rotate crops." },
  tomato__early_blight: { symptoms: "Brown spots with concentric rings often appear on older leaves.", conditions: "Older leaves and prolonged humidity.", treatment: "Remove severely affected leaves and keep foliage dry.", prevention: "Water at the base and remove fallen leaves." },
  tomato__late_blight: { symptoms: "Fast-spreading brown lesions may develop fuzzy growth.", conditions: "Cool, humid weather and leaves that remain wet for long periods.", treatment: "Isolate severely affected plants and seek local plant-health advice.", prevention: "Reduce leaf wetness, sanitize tools, and rotate crops." },
  tomato__leaf_mold: { symptoms: "Yellow-brown patches appear on the upper leaf surface; mold may grow underneath.", conditions: "High humidity and poor ventilation, especially in greenhouses.", treatment: "Improve ventilation and remove severely affected leaves.", prevention: "Reduce humidity and water at the base." },
  tomato__septoria_leaf_spot: { symptoms: "Many small, round spots with dark centers develop on leaves.", conditions: "Leaves stay wet for long periods.", treatment: "Remove affected leaves and keep foliage dry.", prevention: "Clear fallen leaves and water at the base." },
  tomato__spider_mites_two_spotted_spider_mite: { symptoms: "Yellow stippling and fine webbing may appear, often under leaves.", conditions: "Hot, dry conditions and inadequate airflow.", treatment: "Remove severely affected foliage and monitor for mites.", prevention: "Maintain moderate humidity and inspect leaves regularly." },
  tomato__target_spot: { symptoms: "Brown spots with concentric rings develop on leaves.", conditions: "Warm, humid weather and wet foliage.", treatment: "Remove severely affected leaves and keep foliage dry.", prevention: "Water at the base and improve airflow." },
  tomato__tomato_mosaic_virus: { symptoms: "Green-yellow mosaic patterns and distorted leaves may appear.", conditions: "The virus can spread through contaminated tools or infected plants.", treatment: "Isolate suspected plants and seek local plant-health advice.", prevention: "Sanitize tools and use healthy planting material." },
  tomato__tomato_yellow_leaf_curl_virus: { symptoms: "Leaves yellow and curl; shoots may become stunted.", conditions: "The virus is transmitted by whiteflies.", treatment: "Isolate suspected plants and manage whiteflies.", prevention: "Use insect screening and follow local vector-control guidance." },
  tomato__healthy: healthyLeafCopy,
};

const fallbackDiseaseCopy: DiseaseCopy = {
  symptoms: "No English symptom description is available yet.",
  conditions: "Conditions depend on the plant and disease.",
  treatment: "Remove heavily affected leaves and follow local plant-health guidance.",
  prevention: "Maintain airflow, water at the base, and monitor the plant regularly.",
};

function getEnglishDiseaseCopy(canonicalClassId?: string | null) {
  return canonicalClassId ? englishDiseaseCopy[canonicalClassId] : undefined;
}

function diseaseDisplayName(disease: Disease) {
  if (disease.name) return disease.name;
  const words = disease.code.split("__").pop()?.replace(/_/g, " ");
  return words ? words.replace(/\b\w/g, character => character.toUpperCase()) : "Unknown disease";
}

function DiseaseGuidance({ disease }: { disease: Disease }) {
  const [expanded, setExpanded] = useState(false);
  const copy = getEnglishDiseaseCopy(disease.canonical_class_id) ?? fallbackDiseaseCopy;
  const panelId = `disease-guidance-${disease.id}`;
  return <section className={`disease-guidance ${expanded ? "expanded" : ""}`}>
    <button className="disease-guidance-toggle" type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(value => !value)}>
      <span>Causes and care guidance</span><ChevronDown size={18} aria-hidden="true" />
    </button>
    <div className="disease-guidance-panel" id={panelId} aria-hidden={!expanded}>
      <div className="disease-guidance-content">
        <p><b>Pathogen:</b> {disease.pathogen || "Not applicable"}</p>
        <p><b>Symptoms:</b> {copy.symptoms}</p>
        <p><b>Conditions:</b> {copy.conditions}</p>
        <p><b>Treatment:</b> {copy.treatment}</p>
        <p><b>Prevention:</b> {copy.prevention}</p>
      </div>
    </div>
  </section>;
}

function DiseaseSample({ disease }: { disease: Disease }) {
  const [unavailable, setUnavailable] = useState(false);
  const imagePath = disease.canonical_class_id
    ? `/disease-samples/${disease.canonical_class_id}.webp`
    : "";
  return <figure className="disease-sample">
    {imagePath && !unavailable
      ? <img src={imagePath} alt={`PlantVillage reference photo for ${disease.name} on ${disease.plant}`} loading="lazy" decoding="async" onError={() => setUnavailable(true)} />
      : <div className="disease-sample-placeholder"><Leaf size={32} /><span>Sample image unavailable</span></div>}
    <figcaption>Reference photo · <a href="https://huggingface.co/datasets/mohanty/PlantVillage" target="_blank" rel="noreferrer">PlantVillage, CC BY-SA 3.0</a></figcaption>
  </figure>;
}

function DiseasesPage() {
  const [search, setSearch] = useState("");
  const [plant, setPlant] = useState("");
  const diseases = useQuery({ queryKey: ["diseases", search, plant], queryFn: () => apiRequest<Disease[]>(`/api/v1/diseases${search ? `?search=${encodeURIComponent(search)}${plant ? `&plant=${encodeURIComponent(plant)}` : ""}` : plant ? `?plant=${encodeURIComponent(plant)}` : ""}`) });
  const catalog = useQuery({ queryKey: ["disease-catalog"], queryFn: () => apiRequest<Disease[]>("/api/v1/diseases") });
  const plants = Array.from(new Set((catalog.data ?? []).map(item => item.plant))).sort();
  return <>
    <PageHeading eyebrow="PLANT KNOWLEDGE" title="Disease library" />
    <section className="library-summary">
      <div className="library-summary-card"><span className="library-summary-icon library-summary-diseases"><Bug size={20} /></span><span className="library-summary-copy"><b>{catalog.data?.length ?? "-"}</b><span>diseases in library</span></span></div>
      <div className="library-summary-card"><span className="library-summary-icon library-summary-species"><Sprout size={20} /></span><span className="library-summary-copy"><b>{plants.length}</b><span>plant species</span></span></div>
    </section>
    <section className="toolbar"><label><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search diseases..." /></label><select value={plant} onChange={e => setPlant(e.target.value)}><option value="">All plant types</option>{plants.map(item => <option key={item} value={item}>{item}</option>)}</select></section>
    {diseases.isLoading ? <div className="page-loading">Loading library...</div> : diseases.data?.length ? <section className="disease-grid">{diseases.data.map(disease => {
      const copy = getEnglishDiseaseCopy(disease.canonical_class_id) ?? fallbackDiseaseCopy;
      return <article className="disease-card" key={disease.id}>
        <DiseaseSample disease={disease} />
        <p className="eyebrow">{disease.plant}</p>
        <h2>{diseaseDisplayName(disease)}</h2>
        <p>{copy.symptoms}</p>
        <DiseaseGuidance disease={disease} />
      </article>;
    })}</section> : <div className="panel empty-state"><Leaf /><h3>No matching diseases</h3><p>Try changing your search or plant filter.</p></div>}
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
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  const me = useUser();
  useEffect(() => { if (me.data) setName(me.data.name); }, [me.data]);
  const mutation = useMutation({
    mutationFn: async () => {
      const updatedUser = await apiRequest<User>("/api/v1/auth/me", { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ name: name.trim() }) });
      if (currentPassword && newPassword) await apiRequest("/api/v1/auth/password", { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }) });
      return updatedUser;
    },
    onSuccess: updatedUser => {
      queryClient.setQueryData(["me"], updatedUser);
      setCurrentPassword("");
      setNewPassword("");
      setError("");
      setMessage("Profile updated successfully.");
    },
    onError: reason => {
      setError(reason instanceof Error ? reason.message : "Unable to update your profile.");
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
  return <>
    <PageHeading eyebrow="ACCOUNT" title="Profile" />
    <section className="profile-layout">
      <header className="profile-banner">
        <span className="profile-avatar">{name.trim().charAt(0).toUpperCase() || <UserRound size={23} />}</span>
        <div className="profile-banner-copy">
          <p className="eyebrow">YOUR ACCOUNT</p>
          <h2>{name || "Your profile"}</h2>
          <span>{me.data?.email}</span>
        </div>
        <span className="profile-role"><ShieldCheck size={15} />{me.data?.role === "ADMIN" ? "Administrator" : "Plant grower"}</span>
      </header>
      <section className="panel profile-page">
        <form className="plant-form" onSubmit={e => {
          e.preventDefault();
          setError("");
          setMessage("");
          if (Boolean(currentPassword) !== Boolean(newPassword)) {
            setError("Enter both your current and new password to change it.");
            return;
          }
          mutation.mutate();
        }}>
          <div className="profile-section-heading">
            <span className="profile-section-icon"><UserRound size={18} /></span>
            <div><h2>Personal information</h2><p>Manage the details associated with your account.</p></div>
          </div>
          <div className="profile-fields">
            <label>Full name<input value={name} onChange={e => setName(e.target.value)} required /></label>
            <label>Email address<input value={me.data?.email ?? ""} disabled /></label>
          </div>
          <div className="profile-section-heading profile-password-heading">
            <span className="profile-section-icon profile-key-icon"><KeyRound size={18} /></span>
            <div><h2>Password</h2><p>Leave both fields empty to keep your current password.</p></div>
          </div>
          <div className="profile-fields">
            <label>Current password<input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} autoComplete="current-password" /></label>
            <label>New password<input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} minLength={8} autoComplete="new-password" /></label>
          </div>
          {error && <div className="error-box">{error}</div>}
          {message && <div className="success-box">{message}</div>}
          <div className="profile-form-actions">
            <span>Your changes are saved securely to your account.</span>
            <button className="button-primary" disabled={mutation.isPending}>{mutation.isPending ? "Saving..." : "Save changes"}</button>
          </div>
        </form>
      </section>
    </section>
  </>;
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
