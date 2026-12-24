import {useLanguage, setLanguage, isVi, t, errorText, metric, predictionName, locale, matches, entryVi, diseaseText, guidance} from "../language";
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
    return t(statusLabel[diagnosis.status]) || diagnosis.status;
  }
  return diseaseText(diagnosis.disease) || t(statusLabel[diagnosis.status]) || t("Diagnosis");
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
  if (isLoading) return <div className="page-loading">{t("Loading account...")}</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && user.role !== "ADMIN") return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function Brand() {
  return <NavLink className="brand" to="/"><span className="brand-mark"><Leaf size={22} /></span><span>Verdia</span></NavLink>;
}

function PublicLayout({ children }: { children: React.ReactNode }) {
  const { data: user, isLoading } = useUser();
  const hasSession = Boolean(getToken());
  const accountLabel = user?.name ?? (hasSession ? isLoading ? t("Loading...") : t("Account") : t("Log in"));
  return <div className="public-shell">
    <header className="public-nav"><Brand /><LanguageSwitch /><nav><NavLink to="/diseases">{t("Disease library")}</NavLink><NavLink to={hasSession ? "/dashboard" : "/login"} className="nav-login">{accountLabel}</NavLink></nav></header>
    {children}
  </div>;
}

function Landing() {
  const { data: user } = useUser();
  return <PublicLayout><main className="landing">
    <section className="landing-hero">
      <div><p className="eyebrow">{t("SMART PLANT CARE")}</p><h1><span className="hero-headline-first">{t("Identify plant leaves.")}</span><br /><em>{t("Understand plant health.")}</em></h1><p>{t("Check a leaf photo, track each plant, and keep a record of its care.")}</p><div className="hero-actions"><NavLink className="button-primary" to={user ? "/diagnosis" : "/login"}>{t("Start a diagnosis")}</NavLink><NavLink className="button-secondary" to="/diseases">{t("Explore the library")}</NavLink></div></div>
      <figure className="leaf-study"><img src="/disease-samples/apple__healthy.webp" alt={t("Healthy apple leaf")} /><figcaption>{t("Apple · Healthy leaf ·")} <a href="https://huggingface.co/datasets/mohanty/PlantVillage">PlantVillage, CC BY-SA 3.0</a></figcaption></figure>
    </section>
    <section className="feature-grid">
      <article><span className="feature-icon"><Camera /></span><h3>{t("Photo diagnosis")}</h3><p>{t("Upload an image or take a photo on your phone.")}</p></article>
      <article><span className="feature-icon"><Stethoscope /></span><h3>{t("Contextual results")}</h3><p>{t("See possible diseases, confidence, symptoms, and recommendations.")}</p></article>
      <article><span className="feature-icon"><Sprout /></span><h3>{t("Track every plant")}</h3><p>{t("Keep care logs, diagnosis history, and reminders in one place.")}</p></article>
    </section>
  </main></PublicLayout>;
}

function AuthPage({ register = false }: { register?: boolean }) {
  const cache = useQueryClient();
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
    onSuccess: data => { cache.clear(); setToken(data.access_token); navigate("/dashboard"); },
    onError: err => setError(err instanceof Error ? err.message : "Unable to authenticate."),
  });

  return <PublicLayout><main className="auth-page"><section className="auth-card">
    <p className="eyebrow">{register ? t("JOIN SMART PLANT CARE") : t("WELCOME BACK")}</p>
    <h1>{register ? t("Create your account") : t("Log in")}</h1>
    <form onSubmit={e => { e.preventDefault(); mutation.mutate(); }}>
      {register && <label>{t("Full name")}<input value={name} onChange={e => setName(e.target.value)} minLength={2} required /></label>}
      <label>{t("Email")}<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
      <label>{t("Password")}<span className="password-input"><input type={passwordVisible ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} minLength={8} required /><button type="button" className={`password-toggle ${passwordVisible ? "visible" : ""}`} onClick={() => setPasswordVisible(value => !value)} aria-label={passwordVisible ? t("Hide password") : t("Show password")} aria-pressed={passwordVisible}><Leaf size={18} /></button></span></label>
      {error && <div className="error-box">{errorText(error)}</div>}
      <button className="button-primary" disabled={mutation.isPending}>{mutation.isPending ? t("Please wait...") : register ? t("Create account") : t("Log in")}</button>
    </form>
    <NavLink className="text-link" to={register ? "/login" : "/register"}>{register ? t("Already have an account? Log in") : t("New here? Create an account")}</NavLink>
  </section></main></PublicLayout>;
}

const navItems = [
  { to: "/dashboard", label: "Overview", icon: Home },
  { to: "/diagnosis", label: "Diagnosis", icon: Camera },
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
    queryClient.clear();
    clearSession();
    navigate("/login");
  }
  return <div className="app-shell">
    <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
      <div className="sidebar-brand"><Brand /><button className="mobile-close" onClick={() => setMenuOpen(false)}><X /></button></div>
      <nav>
        {navItems.map(item => <NavLink key={item.to} to={item.to} onClick={() => setMenuOpen(false)}><item.icon size={18} /><span>{t(item.label)}</span></NavLink>)}
        {user?.role === "ADMIN" && <NavLink to="/admin"><ShieldCheck size={18} /><span>{t("Admin")}</span></NavLink>}
      </nav>
      <div className="sidebar-user"><div className="avatar">{user?.name?.charAt(0).toUpperCase() ?? "U"}</div><div><b>{user?.name ?? t("Account")}</b><small>{user?.role === "ADMIN" ? t("Administrator") : t("Plant grower")}</small></div><button onClick={logout} aria-label={t("Log out")}><LogOut size={17} /></button></div>
    </aside>
    {menuOpen && <button className="drawer-overlay" aria-label={t("Close menu")} onClick={() => setMenuOpen(false)} />}
    <div className="app-main">
      <header className="app-header"><button className="menu-button" onClick={() => setMenuOpen(true)} aria-label={t("Open menu")}><Menu /></button><div><p>{t("SMART PLANT CARE")}</p><span>{user?.name ?? ""}</span></div><LanguageSwitch /><div className="notification-menu"><button className={`header-icon ${notificationsOpen ? "selected" : ""}`} onClick={() => setNotificationsOpen(value => !value)} aria-label={t("Notifications")} aria-expanded={notificationsOpen}><Bell size={19} />{unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? "9+" : unreadCount}</span>}</button>{notificationsOpen && <><button className="notification-dismiss" aria-label={t("Close notifications")} onClick={() => setNotificationsOpen(false)} /><section className="notification-popover" aria-label={t("Recent notifications")}><div className="notification-popover-heading"><h2>{t("Notifications")}</h2><span>{unreadCount ? `${unreadCount} ${isVi() ? "mới" : "new"}` : t("You're all caught up")}</span></div>{notifications.isError ? <p className="notification-feedback">{t("Unable to load notifications.")}</p> : notifications.isLoading ? <p className="notification-feedback">{t("Loading notifications...")}</p> : notifications.data?.length ? <div className="notification-popover-list">{notifications.data.slice(0, 6).map(item => <button key={item.id} className={`notification-preview ${item.is_read ? "read" : ""}`} onClick={() => { if (!item.is_read) markNotificationRead.mutate(item.id); }}><span className="notification-preview-icon"><Bell size={17} /></span><span className="notification-preview-copy"><b>{t(item.title)}</b><span>{t(item.message)}</span><small>{new Date(item.created_at).toLocaleString(locale())}</small></span>{!item.is_read && <span className="notification-unread-dot" />}</button>)}</div> : <p className="notification-feedback">{t("You don't have any notifications yet.")}</p>}<NavLink className="notification-all" to="/notifications" onClick={() => setNotificationsOpen(false)}>{t("View all notifications")}</NavLink>{markNotificationRead.isError && <p className="notification-feedback error">{t("Unable to mark as read.")}</p>}</section></>}</div></header>
      <main className="workspace">{children}</main>
    </div>
  </div>;
}

function PageHeading({ eyebrow, title, action }: { eyebrow: string; title: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div>{action}</div>;
}

function DashboardPage() {
  const dashboard = useQuery({ queryKey: ["dashboard"], queryFn: () => apiRequest<Dashboard>("/api/v1/analytics/dashboard") });
  if (dashboard.isLoading) return <div className="page-loading">{t("Loading dashboard...")}</div>;
  if (dashboard.isError) return <div className="error-box">{dashboard.error instanceof Error ? errorText(dashboard.error.message) : t("Unable to load dashboard.")}</div>;
  const data = dashboard.data!;
  const total = data.total_predictions || 1;
  const healthy = data.healthy_plants;
  const diseased = data.diseased_plants;
  return <>
    <PageHeading eyebrow={t("OVERVIEW")} title={t("Your garden")} action={<NavLink className="button-primary dashboard-cta" to="/diagnosis">{t("Check a leaf")}</NavLink>} />
    <section className="stat-grid">
      <article><span><Sprout /></span><b>{data.total_plants}</b><p>{t("Plants tracked")}</p></article>
      <article><span><Camera /></span><b>{data.total_predictions}</b><p>{t("Diagnoses")}</p></article>
      <article><span><Leaf /></span><b>{healthy}</b><p>{t("Healthy results")}</p></article>
      <article><span><Stethoscope /></span><b>{diseased}</b><p>{t("Possible disease")}</p></article>
    </section>
    <section className="dashboard-grid">
      <article className="panel"><div className="panel-heading"><div><p className="eyebrow">{t("RECENT ACTIVITY")}</p><h2>{t("Latest diagnoses")}</h2></div></div>
        {data.recent_diagnoses.length ? <div className="activity-list">{data.recent_diagnoses.slice(0, 6).map((item, index) => <NavLink to={`/history?id=${encodeURIComponent(item.id)}`} className="activity-row" key={`${item.id}-${index}`}><span className={`activity-dot ${item.status}`} /><div><b>{diagnosisDisplayName(item)}</b><small>{t(item.plant?.name)}</small></div><strong>{item.confidence ? `${Math.round(item.confidence * 100)}%` : "-"}</strong></NavLink>)}</div> : <div className="empty-state"><Camera /><h3>{t("No diagnoses yet")}</h3><p>{t("Upload a leaf photo to get your first result.")}</p></div>}
      </article>
      <article className="panel"><div className="panel-heading"><p className="eyebrow">{t("RESULTS")}</p><h2>{t("Current plant health")}</h2></div>
        <div className="health-ring" style={{ "--healthy": `${Math.round((healthy / total) * 100)}%` } as React.CSSProperties}><strong>{Math.round((healthy / total) * 100)}%</strong><small>{t("healthy")}</small></div>
        <div className="legend"><span><i className="green" />{t("Healthy")} <b>{healthy}</b></span><span><i className="amber" />{t("Disease detected")} <b>{diseased}</b></span><span>{t("Needs review")} <b>{data.total_predictions - healthy - diseased}</b></span></div>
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
  useEffect(() => {
    if (plantId && plants.data) setExpectedSpecies(plants.data.find(p => p.id === plantId)?.species ?? "");
  }, [plantId, plants.data]);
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
    <PageHeading eyebrow={t("LEAF CHECK")} title={t("Leaf analysis")} />
    <section className="diagnosis-layout">
      <article className="panel upload-panel"
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); chooseFile(e.dataTransfer.files[0]); }}>
        {preview ? <div className="image-preview"><img src={preview} alt={t("Selected leaf")} /><button onClick={removeFile} aria-label={t("Remove image")}><X /></button></div> : <label className={`upload-zone ${dragging ? "dragging" : ""}`}>
          <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={e => chooseFile(e.target.files?.[0])} />
          <span className="upload-icon"><Camera /></span><b>{t("Upload a photo or open your camera")}</b><small>{t("Drop a JPG, PNG, or WEBP · 10 MB max")}</small>
        </label>}
        {fileError && <div className="error-box">{errorText(fileError)}</div>}
        <div className="form-grid">
          <label>{t("Tracked plant")}<select value={plantId} onChange={e => { setPlantId(e.target.value); setExpectedSpecies(plants.data?.find(p => p.id === e.target.value)?.species ?? ""); }}><option value="">{t("Don't link to a plant")}</option>{plants.data?.map(plant => <option value={plant.id} key={plant.id}>{plant.name} · {t(plant.species)}</option>)}</select></label>
          <label>{t("Expected species")}<select value={expectedSpecies} onChange={e => { setExpectedSpecies(e.target.value); if (plants.data?.find(p => p.id === plantId)?.species !== e.target.value) setPlantId(""); }}><option value="">{t("Detect automatically")}</option>{species.data?.map(item => <option value={item.id} key={item.id}>{t(item.name_en || item.name)}</option>)}</select></label>
          <label className="full">{t("Notes")}<textarea value={note} onChange={e => setNote(e.target.value)} placeholder={t("Describe symptoms, when the photo was taken, or the plant's location...")} /></label>
        </div>
        {diagnosis.isError && <div className="error-box">{diagnosis.error instanceof Error ? errorText(diagnosis.error.message) : t("Unable to analyze the image.")}</div>}
        <button className="button-primary submit-diagnosis" disabled={!file || diagnosis.isPending} onClick={() => diagnosis.mutate()}>{diagnosis.isPending ? t("Analyzing...") : t("Analyze leaf")}</button>
      </article>
      <article className="panel result-panel">
        {!result ? <div className="empty-state"><Stethoscope /><h3>{t("Diagnosis results")}</h3><p>{t("Select a leaf photo and run the analysis to see results.")}</p></div> : <DiagnosisResult result={result} />}
      </article>
    </section>
  </>;
}

function DiagnosisResult({ result: source }: { result: Diagnosis }) {
  const result = guidance(source);
  const assessment = result.health_assessment;
  const unsupportedCrop = result.status === "unsupported_crop";
  const message = unsupportedCrop
    ? t("This plant species is outside the model's supported classes. No disease conclusion is available.")
    : result.message;
  return <div className="diagnosis-result">
    <div className="result-heading"><span className={`status-badge ${result.status}`}>{t(statusLabel[result.status]) || result.status}</span>{result.model && <small>{t("Model")} {result.model.version}</small>}</div>
    <h2>{diagnosisDisplayName(result)}</h2>
    {result.plant?.name && <p className="result-plant">{t(result.plant.name)}</p>}
    {result.prediction ? <>
      {message && <div className="notice">{t(message)}</div>}
      <div className="confidence"><div><span>{t("Confidence")}</span><b>{Math.round(result.prediction.confidence * 100)}%</b></div><div className="confidence-track"><i style={{ width: `${Math.round(result.prediction.confidence * 100)}%` }} /></div></div>
      <div className="top-predictions"><p className="eyebrow">{t("TOP 3 PREDICTIONS")}</p>{result.prediction.top_predictions.map((item, index) => <div key={item.class}><span>{index + 1}. {predictionName(item.class, item.canonical_class_id)}</span><b>{Math.round(item.confidence * 100)}%</b></div>)}</div>
    </> : <div className="notice">{t(message) || t("Unable to determine a disease from this image.")}</div>}
    {assessment && <div className="risk-row"><span>{t("Risk level")}</span><b className={assessment.risk}>{t(riskLabel[assessment.risk])}</b></div>}
    {(result.symptoms || unsupportedCrop) && <InfoBlock title={t("Symptoms")} text={unsupportedCrop ? t("The model has no matching class for the selected plant species.") : result.symptoms ?? ""} />}
    {(result.cause || unsupportedCrop) && <InfoBlock title={t("Possible cause")} text={unsupportedCrop ? t("This species is outside the model's supported training classes.") : result.cause ?? ""} />}
    <InfoBlock title={t("Recommendations")} text={unsupportedCrop ? t("Choose a supported plant species or retake the photo with a supported plant.") : result.recommendation} />
    {(result.prevention || unsupportedCrop) && <InfoBlock title={t("Prevention")} text={unsupportedCrop ? t("Check the supported species list before running another diagnosis.") : result.prevention ?? ""} />}
    {assessment?.scope && <p className="scope-note">{t("This assessment covers visible leaf areas only; it does not assess roots, soil nutrition, or the whole plant.")}</p>}
    {result.explainability?.heatmap && <div className="heatmap-block"><p className="eyebrow">{result.explainability.method === "grad-cam" ? t("GRAD-CAM") : t("INPUT-GRADIENT MAP (APPROXIMATION)")}</p><img src={result.explainability.heatmap} alt={t("Image areas that influenced the prediction")} /></div>}
  </div>;
}

function InfoBlock({ title, text }: { title: string; text: string }) {
  return <div className="info-block"><b>{title}</b><p>{t(text)}</p></div>;
}

function usePrivateImage(path: string | null, attempt: number) {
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
            ? t("Image is unavailable.")
            : reason instanceof Error ? reason.message : t("Could not load image."));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, attempt]);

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
  const [attempt, retry] = useState(0);
  const [broken, setBroken] = useState("");
  const { imageUrl, imageError, loading } = usePrivateImage(path, attempt);
  if ((imageError || (imageUrl && imageUrl === broken)) && className === "diagnosis-original-image") return <button type="button" className="button-secondary more-results" onClick={() => retry(attempt + 1)}>{t("Photo unavailable · Try again")}</button>;
  if (loading) return <div className={`${className} private-image-placeholder private-image-loading`} role="status" aria-label={t(loadingText)}><span><i aria-hidden="true" />{t(loadingText)}</span></div>;
  if (imageUrl && imageUrl !== broken) return <img className={className} src={imageUrl} alt={t(alt)} onError={() => setBroken(imageUrl)} />;
  return <div className={`${className} private-image-placeholder`} role="img" aria-label={imageError ? errorText(imageError) : t(alt)}>
    {imageError ? <span>{t(unavailableText)}</span> : fallback}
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
    <PageHeading eyebrow={t("PLANT MANAGEMENT")} title={t("My plants")} action={<button className="button-primary" onClick={openAdd}>{t("+ Add plant")}</button>} />
    {plants.isLoading ? <div className="page-loading">{t("Loading plants...")}</div> : plants.data?.length ? <section className="plant-grid-page">{plants.data.map(plant => {
      const linkedDiagnoses = (diagnoses.data ?? [])
        .filter(diagnosis => diagnosis.tracked_plant_id === plant.id)
        .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
      const latestDiagnosis = linkedDiagnoses[0];
      return <article className="plant-card-page" key={plant.id}>
        <div className="plant-card-photo">
          <PrivateImage path={plant.image_path ? `/api/v1/my-plants/${encodeURIComponent(plant.id)}/image?inline=true` : null} alt={isVi() ? `Ảnh ${plant.name}` : `${plant.name} photo`} className="plant-card-icon" fallback={<Sprout size={32} />} />
        </div>
        <div className="plant-card-details">
          <p className="eyebrow">{t(plant.species)}</p>
          <h2>{plant.name}</h2>
          <p className="plant-card-location"><b>{t("Location:")}</b> {plant.location || t("Not set")}</p>
          <p className="muted plant-card-notes">{plant.notes || t("No notes yet.")}</p>
        </div>
        <section className="plant-health-summary" aria-label={isVi() ? `Tình trạng của ${plant.name}` : `Diagnosis status for ${plant.name}`}>
          <div className="plant-health-heading">
            <p className="eyebrow">{t("LATEST LINKED DIAGNOSIS")}</p>
            <NavLink className="button-secondary plant-diagnose-button" to={`/diagnosis?plant_id=${encodeURIComponent(plant.id)}`}>{t("Diagnose this plant")}</NavLink>
          </div>
          <div className="plant-health-copy">
            {diagnoses.isLoading ? <p className="muted">{t("Loading diagnosis history...")}</p> : diagnoses.isError ? <p className="error-text">{t("Unable to load diagnosis history.")}</p> : latestDiagnosis ? <>
              <div className="plant-health-title"><b>{diagnosisDisplayName(latestDiagnosis)}</b><span className={`status-badge ${latestDiagnosis.status}`}>{t(statusLabel[latestDiagnosis.status]) || latestDiagnosis.status}</span></div>
              <small>{latestDiagnosis.created_at ? new Date(latestDiagnosis.created_at).toLocaleString(locale()) : t("Date unavailable")} · {Math.round((latestDiagnosis.prediction?.confidence ?? latestDiagnosis.confidence) * 100)}{t("% confidence")}</small>
            </> : <p className="muted">{t("No diagnosis is linked to this plant yet.")}</p>}
            {linkedDiagnoses.length > 0 && <NavLink className="plant-history-link" to={`/history?plant_id=${encodeURIComponent(plant.id)}`}>{t("View history (")}{linkedDiagnoses.length})</NavLink>}
          </div>
        </section>
        <div className="card-actions"><button className="button-secondary" onClick={() => openEdit(plant)}>{t("Edit")}</button><button className="button-danger" onClick={() => remove.mutate(plant.id)}>{t("Delete")}</button></div>
      </article>;
    })}</section> : <div className="panel empty-state"><Sprout /><h3>{t("No plants tracked")}</h3><p>{t("Add a plant to link diagnoses and track its history.")}</p><button className="button-primary" onClick={openAdd}>{t("Add your first plant")}</button></div>}
    {open && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false); }}><section className="modal"><div className="modal-heading"><div><p className="eyebrow">{editing ? t("EDIT PLANT") : t("NEW PLANT")}</p><h2>{editing ? t("Update plant details") : t("Create a plant profile")}</h2></div><button className="icon-button" onClick={() => setOpen(false)} aria-label={t("Close dialog")}><X /></button></div><form className="plant-form" onSubmit={e => { e.preventDefault(); setError(""); save.mutate(); }}>
      <label>{t("Plant name")}<input value={name} onChange={e => setName(e.target.value)} required maxLength={120} /></label>
      <label>{t("Supported species")}<select value={speciesId} onChange={e => setSpeciesId(e.target.value)} required>{species.data?.map(item => <option key={item.id} value={item.id}>{t(item.name_en || item.name)}</option>)}</select></label>
      <label className="plant-photo-label">{t("Photo of your plant")}
        <div className="plant-photo-preview">
          {imagePreview ? <img src={imagePreview} alt={t("Selected plant")} /> : editing?.image_path ? <PrivateImage path={`/api/v1/my-plants/${encodeURIComponent(editing.id)}/image?inline=true`} alt={isVi() ? `Ảnh ${editing.name}` : `${editing.name} photo`} className="plant-photo-image" fallback={<Sprout size={28} />} /> : <div className="plant-photo-placeholder"><Sprout size={28} /><span>{t("No photo added")}</span></div>}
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
        <small>{t("JPG, PNG, or WEBP · 10 MB maximum")}</small>
      </label>
      <label>{t("Growing location")}<input value={location} onChange={e => setLocation(e.target.value)} maxLength={120} /></label>
      <label>{t("Notes")}<textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={1000} /></label>
      {error && <div className="error-box">{errorText(error)}</div>}
      <div className="modal-actions"><button type="button" className="button-secondary" onClick={() => setOpen(false)}>{t("Cancel")}</button><button className="button-primary" disabled={save.isPending}>{save.isPending ? t("Saving...") : t("Save plant")}</button></div>
    </form></section></div>}
  </>;
}

function HistoryPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [searchParams] = useSearchParams();
  const trackedPlantId = searchParams.get("plant_id") ?? "";
  const [selectedId, setSelectedId] = useState(() => searchParams.get("id") ?? "");
  const [limit, setLimit] = useState(10);
  const plants = useQuery({queryKey:["plants"], queryFn:() => apiRequest<Plant[]>("/api/v1/my-plants")});
  const navigate = useNavigate();
  function closeDetail() {
    setSelectedId("");
    if (searchParams.has("id")) navigate("/history", {replace:true});
  }
  useEffect(() => setLimit(10), [status, search, trackedPlantId]);
  useEffect(() => {
    if (!selectedId) return;
    function escape(event: KeyboardEvent) { if (event.key === "Escape") closeDetail(); }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [selectedId]);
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
  const filtered = history.data?.filter(item => matches(search, [item.plant?.name, item.disease?.name, item.note,
    plants.data?.find(p => p.id === item.tracked_plant_id)?.name], item.disease));
  const selectedSummary = history.data?.find(item => item.id === selectedId);
  const saved = selectedDiagnosis.data ?? selectedSummary;
  const detail = saved && guidance(saved);
  const detailRecommendation = detail?.status === "unsupported_crop"
    ? t("Choose a supported plant species or retake the photo with a supported plant.")
    : detail?.recommendation;
  return <>
    <PageHeading eyebrow={t("HISTORY")} title={t("Diagnosis history")} />
    <section className="toolbar"><label><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder={t("Search by plant, disease or note")} /></label><select value={status} onChange={e => setStatus(e.target.value)}><option value="">{t("All statuses")}</option><option value="diagnosed">{t("Disease detected")}</option><option value="healthy">{t("Healthy")}</option><option value="uncertain">{t("Uncertain")}</option><option value="unsupported_crop">{t("Unsupported crop")}</option></select>
      <select aria-label={t("Tracked plant")} value={trackedPlantId} onChange={e => navigate(e.target.value ? "/history?plant_id="+encodeURIComponent(e.target.value) : "/history")}>
        <option value="">{t("All plants")}</option>{plants.data?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></section>
    <p className="history-help">{trackedPlantId ? t("Showing diagnosis results linked to this plant. Select a result to review its saved prediction and care guidance.") : t("Select a result to review its saved prediction and care guidance.")}</p>
    {history.isError ? <button className="button-secondary" onClick={() => history.refetch()}>{t("History unavailable · Retry")}</button> : history.isLoading ? <div className="page-loading">{t("Loading history...")}</div> : filtered?.length ? <section className="history-list">{filtered.slice(0, limit).map(item => <button type="button" className="history-row history-row-button" key={item.id} onClick={() => setSelectedId(item.id)} aria-label={`${isVi() ? "Xem chẩn đoán của" : "View saved diagnosis for"} ${t(item.plant?.name || "Plant")}`}>
      <PrivateImage path={`/api/v1/diagnoses/${encodeURIComponent(item.id)}/image?inline=true&thumbnail=true`} className="history-thumb" alt={t("Leaf preview")} loadingText="" unavailableText="—" fallback={<Leaf />} />
      <span className="history-copy"><b>{diagnosisDisplayName(item)}</b><small>{t(item.plant?.name) || t("No plant linked")} · {item.created_at ? new Date(item.created_at).toLocaleString(locale()) : ""}</small></span>
      <strong>{item.confidence ? `${Math.round(item.confidence * 100)}%` : "-"}</strong>
      <span className={`status-badge ${item.status}`}>{t(statusLabel[item.status]) || item.status}</span>
    </button>)}</section> : <div className="panel empty-state"><ClipboardList /><h3>{t("No diagnosis history")}</h3><p>{search || status || trackedPlantId ? t("No matching diagnoses.") : t("Your diagnosis results will appear here.")}</p></div>}
    {filtered && filtered.length > limit && <button className="button-secondary more-results" onClick={() => setLimit(limit + 10)}>{t("Show more")}</button>}
    {selectedId && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) closeDetail(); }}>
      <section className="modal diagnosis-detail-modal" role="dialog" aria-modal="true" aria-labelledby="diagnosis-detail-title">
        <div className="modal-heading"><div><p className="eyebrow">{t("SAVED DIAGNOSIS")}</p><h2 id="diagnosis-detail-title">{detail ? diagnosisDisplayName(detail) : t("Diagnosis details")}</h2></div><button type="button" className="icon-button" onClick={closeDetail} autoFocus aria-label={t("Close diagnosis details")}><X /></button></div>
        {selectedDiagnosis.isLoading && !selectedDiagnosis.data ? <div className="page-loading">{t("Loading diagnosis details...")}</div> : null}
        {selectedDiagnosis.isError ? <div className="error-box">{t("Could not load the saved diagnosis details. The summary remains available below.")}</div> : null}
        {detail ? <>
          <PrivateImage path={`/api/v1/diagnoses/${encodeURIComponent(detail.id)}/image?inline=true`} alt={t("Original leaf photo for this diagnosis")} className="diagnosis-original-image" loadingText={t("Loading original photo...")} unavailableText={t("Original photo unavailable")} fallback={<span>{t("Original photo unavailable")}</span>} />
          <div className="diagnosis-detail-meta"><span>{t(detail.plant?.name) || t("No plant linked")}</span><span className={`status-badge ${detail.status}`}>{t(statusLabel[detail.status]) || detail.status}</span></div>
          <p className="muted">{detail.created_at ? new Date(detail.created_at).toLocaleString(locale()) : ""}</p>
          <div className="diagnosis-detail-confidence"><b>{t("Confidence")}</b><strong>{Math.round((detail.prediction?.confidence ?? detail.confidence) * 100)}%</strong></div>
          {detail.prediction?.top_predictions?.length ? <section className="diagnosis-detail-section"><h3>{t("Top predictions")}</h3>{detail.prediction.top_predictions.map((prediction, index) => <div className="diagnosis-prediction-row" key={prediction.canonical_class_id ?? `${prediction.class}-${index}`}><span>{predictionName(prediction.class, prediction.canonical_class_id)}</span><b>{Math.round(prediction.confidence * 100)}%</b></div>)}</section> : null}
          {detail.symptoms ? <section className="diagnosis-detail-section"><h3>{t("Symptoms")}</h3><p>{t(detail.symptoms)}</p></section> : null}
          {detail.cause && <section className="diagnosis-detail-section"><h3>{t("Possible cause")}</h3><p>{t(detail.cause)}</p></section>}
          {detail.prevention && <section className="diagnosis-detail-section"><h3>{t("Prevention")}</h3><p>{t(detail.prevention)}</p></section>}
          {detail.note && <section className="diagnosis-detail-section"><h3>{t("Your notes")}</h3><p>{detail.note}</p></section>}
          {detailRecommendation ? <section className="diagnosis-detail-section"><h3>{t("Care guidance")}</h3><p>{t(detailRecommendation)}</p></section> : null}
        </> : null}
      </section>
    </div>}
  </>;
}

type Disease = { id: string; code: string; canonical_class_id?: string | null; plant: string; name: string; name_vi: string; pathogen?: string; symptoms: string; conditions: string; treatment: string; prevention: string };

function diseaseDisplayName(disease: Disease) {
  if (disease.name) return diseaseText(disease);
  const words = disease.code.split("__").pop()?.replace(/_/g, " ");
  return words ? words.replace(/\b\w/g, character => character.toUpperCase()) : t("Unknown disease");
}

function DiseaseGuidance({ disease }: { disease: Disease }) {
  const [expanded, setExpanded] = useState(false);
  const copy = (isVi() && entryVi(disease)) || disease;
  const panelId = `disease-guidance-${disease.id}`;
  return <section className={`disease-guidance ${expanded ? "expanded" : ""}`}>
    <button className="disease-guidance-toggle" type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(value => !value)}>
      <span>{t("Causes and care guidance")}</span><ChevronDown size={18} aria-hidden="true" />
    </button>
    <div className="disease-guidance-panel" id={panelId} aria-hidden={!expanded}>
      <div className="disease-guidance-content">
        <p><b>{t("Pathogen:")}</b> {copy.pathogen || t("Not applicable")}</p>
        <p><b>{t("Symptoms:")}</b> {copy.symptoms}</p>
        <p><b>{t("Conditions:")}</b> {copy.conditions}</p>
        <p><b>{t("Treatment:")}</b> {copy.treatment}</p>
        <p><b>{t("Prevention:")}</b> {copy.prevention}</p>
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
      ? <img src={imagePath} alt={isVi() ? `Ảnh mẫu PlantVillage · ${t(disease.plant)} · ${diseaseText(disease)}` : `PlantVillage reference photo for ${disease.name} on ${disease.plant}`} loading="lazy" decoding="async" onError={() => setUnavailable(true)} />
      : <div className="disease-sample-placeholder"><Leaf size={32} /><span>{t("Sample image unavailable")}</span></div>}
    <figcaption>{t("Reference photo ·")} <a href="https://huggingface.co/datasets/mohanty/PlantVillage" target="_blank" rel="noreferrer">PlantVillage, CC BY-SA 3.0</a></figcaption>
  </figure>;
}

function DiseasesPage() {
  const [search, setSearch] = useState("");
  const [plant, setPlant] = useState("");
  const catalog = useQuery({ queryKey: ["disease-catalog"], queryFn: () => apiRequest<Disease[]>("/api/v1/diseases") });
  const diseases = (catalog.data ?? []).filter(d => (!plant || plant === d.plant) &&
    matches(search, [d.name, d.pathogen, d.code, d.plant], d));
  const plants = Array.from(new Set((catalog.data ?? []).map(item => item.plant))).sort();
  return <>
    <PageHeading eyebrow={t("PLANT KNOWLEDGE")} title={t("Disease library")} />
    <section className="library-summary">
      <div className="library-summary-card"><span className="library-summary-icon library-summary-diseases"><Bug size={20} /></span><span className="library-summary-copy"><b>{catalog.data?.length ?? "-"}</b><span>{t("library entries")}</span></span></div>
      <div className="library-summary-card"><span className="library-summary-icon library-summary-species"><Sprout size={20} /></span><span className="library-summary-copy"><b>{plants.length}</b><span>{t("plant species")}</span></span></div>
    </section>
    <section className="toolbar"><label><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder={t("Search diseases...")} /></label><select aria-label={t("Plant type")} value={plant} onChange={e => setPlant(e.target.value)}><option value="">{t("All plant types")}</option>{plants.map(item => <option key={item} value={item}>{t(item)}</option>)}</select></section>
    <p className="history-help">{diseases.length} {t("of")} {catalog.data?.length ?? 0} {t("entries")}</p>
    {catalog.isError ? <button className="button-secondary" onClick={() => catalog.refetch()}>{t("Library unavailable · Retry")}</button> : catalog.isLoading ? <div className="page-loading">{t("Loading library...")}</div> : diseases.length ? <section className="disease-grid">{diseases.map(disease => {
      const copy = (isVi() && entryVi(disease)) || disease;
      return <article className="disease-card" key={disease.id}>
        <DiseaseSample disease={disease} />
        <p className="eyebrow">{t(disease.plant)}</p>
        <h2>{diseaseDisplayName(disease)}</h2>
        <p>{copy.symptoms}</p>
        <DiseaseGuidance disease={disease} />
      </article>;
    })}</section> : <div className="panel empty-state"><Leaf /><h3>{t("No matching diseases")}</h3><p>{t("Try changing your search or plant filter.")}</p></div>}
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
    <PageHeading eyebrow={t("PLANT CARE")} title={t("Care schedule")} />
    <section className="care-overview">
      <div className="care-overview-copy"><span className="care-overview-icon"><Sprout size={24} /></span><div><p className="eyebrow">{t("HEALTHY PLANTS START WITH GOOD ROUTINES")}</p><h2>{t("Build a simple care routine")}</h2><p>{t("Log completed activities and schedule reminders so every plant gets timely care.")}</p></div></div>
      <div className="care-overview-stats"><div><b>{logs.data?.length ?? (logs.isLoading ? "…" : "—")}</b><span>{t("Activities logged")}</span></div><div><b>{openReminders ?? (reminders.isLoading ? "…" : "—")}</b><span>{t("Tasks to do")}</span></div></div>
    </section>
    {error && <div className="error-box care-error">{errorText(error)}</div>}
    <section className="care-form-grid">
      <article className="panel care-form-panel"><div className="care-panel-heading"><span className="care-panel-icon"><ClipboardList size={20} /></span><div><p className="eyebrow">{t("CARE LOG")}</p><h2>{t("Log an activity")}</h2><p>{t("Record something you have done for your plant.")}</p></div></div><form className="plant-form" onSubmit={e => { e.preventDefault(); setError(""); careMutation.mutate(); }}>
        <label>{t("Activity")}<select value={kind} onChange={e => setKind(e.target.value)}><option value="Leaf check">{t("Leaf check")}</option><option value="Watering">{t("Watering")}</option><option value="Fertilizing">{t("Fertilizing")}</option><option value="Pruning">{t("Pruning")}</option><option value="Disease treatment">{t("Disease treatment")}</option><option value="Other">{t("Other")}</option></select></label>
        <label>{t("Plant")}<select value={plantId} onChange={e => setPlantId(e.target.value)}><option value="">{t("All plants")}</option>{plants.data?.map(plant => <option key={plant.id} value={plant.id}>{plant.name}</option>)}</select></label>
        <label>{t("Notes")}<textarea value={note} onChange={e => setNote(e.target.value)} placeholder={t("Add a note about this activity...")} /></label>
        <button className="button-primary" disabled={careMutation.isPending}>{careMutation.isPending ? t("Saving...") : t("Save care log")}</button>
      </form></article>
      <article className="panel care-form-panel"><div className="care-panel-heading"><span className="care-panel-icon reminder"><Bell size={20} /></span><div><p className="eyebrow">{t("REMINDERS")}</p><h2>{t("Schedule plant care")}</h2><p>{t("Choose a task and when you want to be reminded.")}</p></div></div><form className="plant-form" onSubmit={e => { e.preventDefault(); if (dueAt && !Number.isNaN(Date.parse(dueAt))) { setError(""); reminderMutation.mutate(); } }}>
        <label>{t("Task")}<select value={reminderKind} onChange={e => setReminderKind(e.target.value)}><option value="Watering">{t("Watering")}</option><option value="Leaf check">{t("Leaf check")}</option><option value="Fertilizing">{t("Fertilizing")}</option><option value="Pruning">{t("Pruning")}</option><option value="Disease treatment">{t("Disease treatment")}</option><option value="Other">{t("Other")}</option></select></label>
        <label>{t("Plant")}<select value={reminderPlantId} onChange={e => setReminderPlantId(e.target.value)}><option value="">{t("All plants")}</option>{plants.data?.map(plant => <option key={plant.id} value={plant.id}>{plant.name}</option>)}</select></label>
        <label>{t("Date and time")}<input type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)} required /></label>
        <label>{t("Notes")}<textarea value={reminderNote} onChange={e => setReminderNote(e.target.value)} placeholder={t("Add an optional note...")} /></label>
        <button className="button-primary" disabled={reminderMutation.isPending}>{reminderMutation.isPending ? t("Creating...") : t("Create reminder")}</button>
      </form></article>
    </section>
    <section className="care-content-grid">
      <article className="panel care-list-panel"><div className="care-list-heading"><div><p className="eyebrow">{t("CARE LOG")}</p><h2>{t("Recent activity")}</h2></div><span className="care-list-count">{logs.data?.length ?? (logs.isLoading ? "…" : "—")}</span></div>{logs.isLoading ? <div className="page-loading">{t("Loading care logs...")}</div> : logs.isError ? <div className="error-box">{logs.error instanceof Error ? errorText(logs.error.message) : t("Unable to load care logs.")}</div> : logs.data?.length ? <div className="care-timeline">{logs.data.map(log => <div className="care-timeline-item" key={log.id}><span className="care-timeline-icon"><Sprout size={18} /></span><div className="care-timeline-copy"><div><b>{t(log.kind)}</b><time>{new Date(log.occurred_at).toLocaleString(locale())}</time></div><p>{log.note || t("No notes")}</p></div></div>)}</div> : <div className="empty-state"><ClipboardList /><p>{t("No care activities yet.")}</p></div>}</article>
      <article className="panel care-list-panel"><div className="care-list-heading"><div><p className="eyebrow">{t("PLAN")}</p><h2>{t("Upcoming tasks")}</h2></div><span className="care-list-count">{openReminders ?? (reminders.isLoading ? "…" : "—")}</span></div>{reminders.isLoading ? <div className="page-loading">{t("Loading reminders...")}</div> : reminders.isError ? <div className="error-box">{reminders.error instanceof Error ? errorText(reminders.error.message) : t("Unable to load reminders.")}</div> : reminders.data?.length ? <div className="care-reminder-list">{reminders.data.map(reminder => <div className={`care-reminder-item ${reminder.completed ? "completed" : ""}`} key={reminder.id}><span className="care-reminder-icon"><Bell size={17} /></span><div className="care-reminder-copy"><b>{t(reminder.kind)}</b><small>{new Date(reminder.due_at).toLocaleString(locale())}</small>{reminder.note && <p>{reminder.note}</p>}</div><div className="care-reminder-action">{reminder.completed ? <span className="care-status complete">{t("Completed")}</span> : <button className="care-complete-button" disabled={completeReminder.isPending} onClick={() => completeReminder.mutate(reminder.id)}>{t("Mark complete")}</button>}</div></div>)}</div> : <div className="empty-state"><Bell /><p>{t("No reminders yet.")}</p></div>}</article>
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
  return <><PageHeading eyebrow={t("NOTIFICATIONS")} title={t("Your notifications")} /><section className="panel">{notifications.data?.length ? notifications.data.map(item => <button className={`notification-row ${item.is_read ? "read" : ""}`} key={item.id} onClick={() => read.mutate(item.id)}><Bell /><div><b>{t(item.title)}</b><p>{t(item.message)}</p><small>{new Date(item.created_at).toLocaleString(locale())}</small></div></button>) : <div className="empty-state"><Bell /><h3>{t("No new notifications")}</h3></div>}</section></>;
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
    <PageHeading eyebrow={t("ADMINISTRATION")} title={t("System administration")} />
    <section className="stat-grid">
      <article><span><Users /></span><b>{users.data?.length ?? "-"}</b><p>{t("Users")}</p></article>
      <article><span><Camera /></span><b>{scans.data?.length ?? "-"}</b><p>{t("Predictions")}</p></article>
      <article><span><ShieldCheck /></span><b>{models.data?.length ?? "-"}</b><p>{t("Model versions")}</p></article>
      <article><span><Settings /></span><b>{audit.data?.length ?? "-"}</b><p>{t("Audit events")}</p></article>
    </section>
    <section className="dashboard-grid">
      <article className="panel"><div className="panel-heading"><p className="eyebrow">{t("MODEL EVALUATION")}</p><h2>{t("Performance metrics")}</h2></div>{evaluation.isError ? <div className="notice">{t("No model evaluation report is available.")}</div> : evaluation.data ? <div className="metric-grid">{Object.entries(evaluation.data.evaluation).filter(([key]) => key !== "classes").map(([key, value]) => typeof value === "number" && <div key={key}><small>{metric(key)}</small><b>{key.includes("accuracy") || key.includes("f1") || key.includes("precision") || key.includes("recall") ? `${(value * 100).toFixed(1)}%` : value}</b></div>)}</div> : <div className="page-loading">{t("Loading metrics...")}</div>}</article>
      <article className="panel"><div className="panel-heading"><p className="eyebrow">{t("USERS")}</p><h2>{t("Account management")}</h2></div><section className="toolbar"><label><Search size={16} /><input value={userSearch} onChange={event => setUserSearch(event.target.value)} placeholder={t("Search name or email")} /></label></section><div className="admin-table">{visibleUsers?.map(user => <div key={user.id}><b>{user.name}</b><span>{user.email}</span><em>{t(user.role)} · {user.is_active ? t("Active") : t("Locked")}</em>{user.role !== "ADMIN" && <button className="button-secondary" disabled={lockUser.isPending} onClick={() => lockUser.mutate(user.id)}>{user.is_active ? t("Lock account") : t("Unlock account")}</button>}</div>)}</div></article>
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
    <PageHeading eyebrow={t("ACCOUNT")} title={t("Profile")} />
    <section className="profile-layout">
      <header className="profile-banner">
        <span className="profile-avatar">{name.trim().charAt(0).toUpperCase() || <UserRound size={23} />}</span>
        <div className="profile-banner-copy">
          <p className="eyebrow">{t("YOUR ACCOUNT")}</p>
          <h2>{name || t("Your profile")}</h2>
          <span>{me.data?.email}</span>
        </div>
        <span className="profile-role"><ShieldCheck size={15} />{me.data?.role === "ADMIN" ? t("Administrator") : t("Plant grower")}</span>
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
            <div><h2>{t("Personal information")}</h2><p>{t("Manage the details associated with your account.")}</p></div>
          </div>
          <div className="profile-fields">
            <label>{t("Full name")}<input value={name} onChange={e => setName(e.target.value)} required /></label>
            <label>{t("Email address")}<input value={me.data?.email ?? ""} disabled /></label>
          </div>
          <div className="profile-section-heading profile-password-heading">
            <span className="profile-section-icon profile-key-icon"><KeyRound size={18} /></span>
            <div><h2>{t("Password")}</h2><p>{t("Leave both fields empty to keep your current password.")}</p></div>
          </div>
          <div className="profile-fields">
            <label>{t("Current password")}<input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} autoComplete="current-password" /></label>
            <label>{t("New password")}<input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} minLength={8} autoComplete="new-password" /></label>
          </div>
          {error && <div className="error-box">{errorText(error)}</div>}
          {message && <div className="success-box">{t(message)}</div>}
          <div className="profile-form-actions">
            <span>{t("Your changes are saved securely to your account.")}</span>
            <button className="button-primary" disabled={mutation.isPending}>{mutation.isPending ? t("Saving...") : t("Save changes")}</button>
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

const LANG_KEY = "verdia.language";
try { setLanguage(localStorage.getItem(LANG_KEY) === "en" ? "en" : "vi"); } catch {}
function LanguageSwitch() {
  const current = useLanguage();
  return <div className="language-toggle" role="group" aria-label={isVi() ? "Ngôn ngữ" : "Language"}>
    {(["vi","en"] as const).map(lang => <button type="button" key={lang} lang={lang}
      aria-label={lang === "vi" ? "Tiếng Việt" : "English"} aria-pressed={current === lang}
      onClick={() => {setLanguage(lang); try {localStorage.setItem(LANG_KEY, lang)} catch {}}}>
      {lang.toUpperCase()}</button>)}
  </div>;
}

export function App() {
  const language = useLanguage();
  useEffect(() => {document.documentElement.lang = language}, [language]);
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
