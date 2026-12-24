import {useLanguage, setLanguage, isVi, t, errorText, predictionName, locale, matches, entryVi, diseaseText, guidance} from "./src/language";
import * as ImagePicker from "expo-image-picker";
import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import {
  AppState,
  Animated,
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ApiError,
  apiRequest,
  apiUrl,
  diagnoseImage,
  uploadPlantImage,
  type ApiDiagnosis,
  type ApiDisease,
  type ApiPlant,
  type ApiPlantSpecies,
  type ApiUser,
} from "./src/api";

type Tab =
  | "home"
  | "diagnose"
  | "history"
  | "plants"
  | "care"
  | "notifications"
  | "diseases"
  | "profile"
  | "admin";
type TabIconName = keyof typeof Ionicons.glyphMap;
type TabItem = { key: Tab; label: string; icon: TabIconName; activeIcon: TabIconName };
type HistoryItem = ApiDiagnosis & { diagnosis_id?: string };
type Dashboard = {
  total_plants: number;
  total_predictions: number;
  healthy_plants: number;
  diseased_plants: number;
};
type CareLog = { id: string; kind: string; note?: string; occurred_at: string };
type Reminder = {
  id: string;
  kind: string;
  note?: string;
  due_at: string;
  completed: boolean;
};
type NotificationItem = {
  id: string;
  title?: string;
  message?: string;
  body?: string;
  is_read?: boolean | number;
  created_at?: string;
};

const TOKEN_KEY = "smart-plant-care-token";
const tabs: TabItem[] = [
  { key: "plants", label: "My plants", icon: "leaf-outline", activeIcon: "leaf" },
  { key: "history", label: "History", icon: "time-outline", activeIcon: "time" },
  { key: "home", label: "Overview", icon: "home-outline", activeIcon: "home" },
  { key: "care", label: "Care schedule", icon: "water-outline", activeIcon: "water" },
  { key: "diagnose", label: "Diagnosis", icon: "camera-outline", activeIcon: "camera" },
  { key: "notifications", label: "Notifications", icon: "notifications-outline", activeIcon: "notifications" },
  { key: "diseases", label: "Disease library", icon: "medkit-outline", activeIcon: "medkit" },
  { key: "profile", label: "Profile", icon: "person-outline", activeIcon: "person" },
];
const primaryTabKeys = new Set<Tab>(["plants", "history", "home", "care"]);
const primaryTabs = tabs.filter((item) => primaryTabKeys.has(item.key));

const LANG_KEY = "verdia.language";
function LanguageSwitch() {
  const current = useLanguage();
  return <View style={styles.languageSwitch}>
    {(["vi","en"] as const).map(lang => <Pressable key={lang} accessibilityRole="button"
      accessibilityLabel={lang === "vi" ? "Tiếng Việt" : "English"}
      accessibilityState={{selected:current===lang}}
      style={[styles.languageButton, current===lang && {backgroundColor:palette.green}]}
      onPress={() => {setLanguage(lang); void SecureStore.setItemAsync(LANG_KEY, lang).catch(() =>
        Alert.alert(isVi() ? "Không lưu được ngôn ngữ." : "Could not save the language."));}}>
      <Text style={{fontSize:12,fontWeight:"700",color:current===lang ? "#fff" : palette.green}}>{lang.toUpperCase()}</Text>
    </Pressable>)}
  </View>;
}

export default function App() {
  useLanguage();
  const [token, setToken] = useState("");
  const [user, setUser] = useState<ApiUser | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [diagnosisPlantId, setDiagnosisPlantId] = useState("");
  const [recent, setRecent] = useState<HistoryItem | null>(null);
  const [historyPlantId, setHistoryPlantId] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [booting, setBooting] = useState(true);
  const [loading, setLoading] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [error, setError] = useState("");
  const [notificationError, setNotificationError] = useState("");
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [plants, setPlants] = useState<ApiPlant[]>([]);
  const [species, setSpecies] = useState<ApiPlantSpecies[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [diseases, setDiseases] = useState<ApiDisease[]>([]);
  const [careLogs, setCareLogs] = useState<CareLog[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const visibleTabs =
    user?.role === "ADMIN"
      ? [...tabs, { key: "admin" as const, label: t("Admin"), icon: "shield-checkmark-outline", activeIcon: "shield-checkmark" } satisfies TabItem]
      : tabs;
  const unreadNotificationCount = notifications.filter((item) => !item.is_read).length;

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const language = await SecureStore.getItemAsync(LANG_KEY).catch(() => null);
        if (active && language === "en") setLanguage("en");
        const savedToken = await SecureStore.getItemAsync(TOKEN_KEY);
        if (!active) return;
        if (!savedToken) {
          setBooting(false);
          return;
        }
        const account = await apiRequest<ApiUser>("/api/v1/auth/me", savedToken);
        if (active) {
          setToken(savedToken);
          setUser(account);
        }
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 401) {
          await SecureStore.deleteItemAsync(TOKEN_KEY);
        } else if (active) {
          setError(errorMessage(reason));
        }
      } finally {
        if (active) setBooting(false);
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const loadVersion = useRef(0);
  useEffect(() => {
    if (!token) return;
    void loadWorkspace(token);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void loadWorkspace(token);
    });
    return () => { subscription.remove(); loadVersion.current++; };
  }, [token]);

  async function loadWorkspace(sessionToken: string) {
    const version = ++loadVersion.current;
    setLoading(true);
    setNotificationsLoading(true);
    setNotificationError("");
    setError("");
    const results = await Promise.allSettled([
      apiRequest<Dashboard>("/api/v1/analytics/dashboard", sessionToken),
      apiRequest<ApiPlant[]>("/api/v1/my-plants", sessionToken),
      apiRequest<HistoryItem[]>("/api/v1/diagnoses", sessionToken),
      apiRequest<ApiPlantSpecies[]>("/api/v1/catalog/plants"),
      apiRequest<ApiDisease[]>("/api/v1/diseases"),
      apiRequest<CareLog[]>("/api/v1/care-logs", sessionToken),
      apiRequest<Reminder[]>("/api/v1/reminders", sessionToken),
      apiRequest<NotificationItem[]>("/api/v1/notifications", sessionToken),
    ]);
    if (version !== loadVersion.current) return;
    if (results[0].status === "fulfilled") setDashboard(results[0].value);
    if (results[1].status === "fulfilled") setPlants(results[1].value);
    if (results[2].status === "fulfilled") setHistory(results[2].value);
    if (results[3].status === "fulfilled") setSpecies(results[3].value);
    if (results[4].status === "fulfilled") setDiseases(results[4].value);
    if (results[5].status === "fulfilled") setCareLogs(results[5].value);
    if (results[6].status === "fulfilled") setReminders(results[6].value);
    if (results[7].status === "fulfilled") {
      setNotifications(results[7].value);
    } else {
      setNotificationError(errorMessage(results[7].reason));
    }
    setNotificationsLoading(false);
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failed) {
      if (failed.reason instanceof ApiError && failed.reason.status === 401) {
        await logout();
        setError("Your session has expired. Please log in again.");
      } else {
        setError(errorMessage(failed.reason));
      }
    }
    setLoading(false);
  }

  async function authenticate(email: string, password: string, name?: string) {
    setError("");
    const response = await apiRequest<{ access_token: string }>(
      name ? "/api/v1/auth/register" : "/api/v1/auth/login",
      "",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(name ? { email, password, name } : { email, password }),
      },
    );
    const account = await apiRequest<ApiUser>(
      "/api/v1/auth/me",
      response.access_token,
    );
    await SecureStore.setItemAsync(TOKEN_KEY, response.access_token);
    setUser(account);
    setToken(response.access_token);
    setTab("home");
  }

  async function logout() {
    loadVersion.current++;
    setHistoryPlantId("");
    setRecent(null);
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    setToken("");
    setUser(null);
    setDashboard(null);
    setPlants([]);
    setHistory([]);
    setCareLogs([]);
    setReminders([]);
    setNotifications([]);
    setNotificationsOpen(false);
    setMenuOpen(false);
    setNotificationError("");
    setError("");
  }

  async function markNotificationRead(id: string) {
    setNotificationError("");
    try {
      await apiRequest(
        `/api/v1/notifications/${encodeURIComponent(id)}/read`,
        token,
        { method: "POST" },
      );
      setNotifications((current) =>
        current.map((item) => (item.id === id ? { ...item, is_read: true } : item)),
      );
    } catch (reason) {
      setNotificationError(errorMessage(reason));
    }
  }

  if (booting) {
    return <LoadingScreen label={t("Checking your session...")} />;
  }
  if (!token || !user) {
    return (
      <AuthScreen
        onAuthenticate={authenticate}
        error={error}
        clearError={() => setError("")}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.appHeader}>
        <View style={{flex:1,marginRight:6}}>
          <Text style={styles.brand}>VERDIA</Text>
          <Text style={styles.headerTitle}>{t(tabTitle(tab))}</Text>
        </View>
        <LanguageSwitch />
        <View style={styles.notificationHeaderWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Notifications")}
            accessibilityState={{ expanded: notificationsOpen, selected: notificationsOpen }}
            onPress={() => {
              setNotificationsOpen((open) => !open);
              setMenuOpen(false);
            }}
            style={[
              styles.notificationHeaderButton,
              notificationsOpen && styles.notificationHeaderButtonSelected,
            ]}
          >
            <Ionicons
              name={notificationsOpen ? "notifications" : "notifications-outline"}
              size={20}
              color={palette.green}
            />
            {unreadNotificationCount > 0 ? (
              <View style={styles.notificationCount}>
                <Text style={styles.notificationCountText}>
                  {unreadNotificationCount > 9 ? "9+" : unreadNotificationCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => void loadWorkspace(token)}
          accessibilityLabel={t("Refresh")} style={styles.refreshButton}
        >
          <Ionicons name="refresh-outline" size={21} color={palette.green} />
        </Pressable>
      </View>
      {error ? (
        <Pressable style={styles.bannerError} onPress={() => setError("")}>
          <Text style={styles.bannerErrorText}>{errorText(error)}</Text>
        </Pressable>
      ) : null}
      <ScrollView key={tab}
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
      >
        {tab === "home" && (
          <HomeScreen
            onOpen={item => { setHistoryPlantId(""); setRecent(item); setTab("history"); }}
            user={user}
            dashboard={dashboard}
            history={history}
            loading={loading}
            onDiagnose={() => setTab("diagnose")}
          />
        )}
        {tab === "diagnose" && (
          <DiagnosisScreen
            token={token}
            plants={plants}
            species={species}
            initialPlantId={diagnosisPlantId}
            onSaved={() => void loadWorkspace(token)}
          />
        )}
        {tab === "history" && (
          <HistoryScreen
            initialItem={recent}
            token={token}
            history={history}
            plants={plants}
            loading={loading}
            initialPlantId={historyPlantId}
          />
        )}
        {tab === "plants" && (
          <PlantsScreen
            token={token}
            plants={plants}
            species={species}
            history={history}
            loading={loading}
            onDiagnose={(plantId) => {
              setDiagnosisPlantId(plantId);
              setTab("diagnose");
            }}
            onViewHistory={(plantId) => {
              setRecent(null); setHistoryPlantId(plantId);
              setTab("history");
            }}
            onChanged={() => void loadWorkspace(token)}
          />
        )}
        {tab === "care" && (
          <CareScreen
            token={token}
            plants={plants}
            careLogs={careLogs}
            reminders={reminders}
            onChanged={() => void loadWorkspace(token)}
          />
        )}
        {tab === "notifications" && (
          <NotificationsScreen
            token={token}
            notifications={notifications}
            onChanged={() => void loadWorkspace(token)}
          />
        )}
        {tab === "diseases" && (
          <DiseasesScreen diseases={diseases} loading={loading} />
        )}
        {tab === "profile" && (
          <ProfileScreen
            token={token}
            user={user}
            onLogout={logout}
            onUserUpdate={setUser}
          />
        )}
        {tab === "admin" && user.role === "ADMIN" && (
          <AdminScreen token={token} />
        )}
      </ScrollView>
      {notificationsOpen ? (
        <View style={styles.notificationsOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Close notifications")}
            style={StyleSheet.absoluteFill}
            onPress={() => setNotificationsOpen(false)}
          />
          <View style={styles.notificationPopover}>
            <View style={styles.notificationPopoverHeading}>
              <Text style={styles.notificationPopoverTitle}>{t("Notifications")}</Text>
              <Text style={styles.notificationPopoverCount}>
                {unreadNotificationCount
                  ? `${unreadNotificationCount} ${isVi() ? "mới" : "new"}`
                  : t("You're all caught up")}
              </Text>
            </View>
            {notificationError ? (
              <Text style={styles.notificationFeedbackError}>{errorText(notificationError)}</Text>
            ) : null}
            {notificationsLoading ? (
              <Text style={styles.notificationFeedback}>{t("Loading notifications...")}</Text>
            ) : notifications.length ? (
              <ScrollView
                style={styles.notificationList}
                showsVerticalScrollIndicator={false}
              >
                {notifications.slice(0, 6).map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${t(item.title || t("Plant care reminder"))}${item.is_read ? "" : t(", unread")}`}
                    onPress={() => {
                      if (!item.is_read) void markNotificationRead(item.id);
                    }}
                    style={[
                      styles.notificationPreview,
                      !item.is_read && styles.notificationPreviewUnread,
                    ]}
                  >
                    <View style={styles.notificationPreviewIcon}>
                      <Ionicons name="notifications-outline" size={18} color={palette.green} />
                    </View>
                    <View style={styles.notificationPreviewCopy}>
                      <Text numberOfLines={1} style={styles.notificationPreviewTitle}>
                        {t(item.title || t("Plant care reminder"))}
                      </Text>
                      <Text numberOfLines={1} style={styles.notificationPreviewMessage}>
                        {t(item.message || item.body || "")}
                      </Text>
                      <Text style={styles.notificationPreviewDate}>
                        {item.created_at
                          ? new Date(item.created_at).toLocaleString(locale())
                          : ""}
                      </Text>
                    </View>
                    {!item.is_read ? <View style={styles.notificationUnreadDot} /> : null}
                  </Pressable>
                ))}
              </ScrollView>
            ) : (
              <Text style={styles.notificationFeedback}>
                {notificationError
                  ? t("Unable to load notifications.")
                  : t("You don't have any notifications yet.")}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setTab("notifications");
                setNotificationsOpen(false);
              }}
              style={styles.notificationAllButton}
            >
              <Text style={styles.notificationAllButtonText}>{t("View all notifications")}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {menuOpen ? (
        <View style={styles.menuOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Close menu")}
            style={StyleSheet.absoluteFill}
            onPress={() => setMenuOpen(false)}
          />
          <View style={styles.moreMenu}>
            <Text style={styles.moreMenuTitle}>{t("More")}</Text>
            <ScrollView
              style={styles.moreMenuList}
              showsVerticalScrollIndicator={false}
            >
              {visibleTabs.filter((item) => !primaryTabKeys.has(item.key)).map((item) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={t(item.label)}
                  accessibilityState={{ selected: tab === item.key }}
                  onPress={() => {
                    if (item.key === "history") { setRecent(null); setHistoryPlantId(""); }
              setTab(item.key);
                    setMenuOpen(false);
                    setError("");
                  }}
                  style={[
                    styles.moreMenuItem,
                    tab === item.key && styles.moreMenuItemSelected,
                  ]}
                >
                  <AnimatedNavIcon
                    active={tab === item.key}
                    icon={item.icon}
                    activeIcon={item.activeIcon}
                    color={tab === item.key ? palette.green : palette.muted}
                    size={21}
                  />
                  <Text
                    style={[
                      styles.moreMenuItemText,
                      tab === item.key && styles.moreMenuItemTextSelected,
                    ]}
                  >
                    {t(item.label)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      ) : null}
      <View style={styles.tabBar}>
        {primaryTabs.map((item) => (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={t(item.label)}
            accessibilityHint={`${isVi() ? "Mở" : "Open"} ${t(item.label)}`}
            accessibilityState={{ selected: tab === item.key }}
            onPress={() => {
              if (item.key === "history") { setRecent(null); setHistoryPlantId(""); }
              setTab(item.key);
              setMenuOpen(false);
              setNotificationsOpen(false);
              setError("");
            }}
            style={[
              styles.tabItem,
              !menuOpen && tab === item.key && styles.tabItemSelected,
            ]}
          >
            <AnimatedNavIcon
              active={!menuOpen && tab === item.key}
              icon={item.icon}
              activeIcon={item.activeIcon}
              color={!menuOpen && tab === item.key ? palette.green : palette.muted}
              size={24}
            />
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("More options")}
          accessibilityHint={t("Open additional pages")}
          accessibilityState={{
            expanded: menuOpen,
            selected: menuOpen || !primaryTabKeys.has(tab),
          }}
          onPress={() => {
            setMenuOpen((open) => !open);
            setNotificationsOpen(false);
          }}
          style={[
            styles.tabItem,
            (menuOpen || !primaryTabKeys.has(tab)) && styles.tabItemSelected,
          ]}
        >
          <AnimatedNavIcon
            active={menuOpen || !primaryTabKeys.has(tab)}
            icon="menu-outline"
            activeIcon="menu"
            color={menuOpen || !primaryTabKeys.has(tab) ? palette.green : palette.muted}
            size={25}
          />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function AnimatedNavIcon({
  active,
  icon,
  activeIcon,
  color,
  size,
}: {
  active: boolean;
  icon: TabIconName;
  activeIcon: TabIconName;
  color: string;
  size: number;
}) {
  const scale = useRef(new Animated.Value(active ? 1.12 : 1)).current;

  useEffect(() => {
    const animation = Animated.spring(scale, {
      toValue: active ? 1.12 : 1,
      useNativeDriver: true,
      speed: 24,
      bounciness: 5,
    });
    animation.start();
    return () => animation.stop();
  }, [active, scale]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name={active ? activeIcon : icon} size={size} color={color} />
    </Animated.View>
  );
}

function AuthScreen({
  onAuthenticate,
  error,
  clearError,
}: {
  onAuthenticate: (email: string, password: string, name?: string) => Promise<void>;
  error: string;
  clearError: () => void;
}) {
  const [register, setRegister] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");

  async function submit() {
    setLocalError("");
    clearError();
    setBusy(true);
    try {
      await onAuthenticate(email.trim(), password, register ? name.trim() : undefined);
    } catch (reason) {
      setLocalError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.authContainer}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.authContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{alignSelf:"flex-end"}}><LanguageSwitch /></View>
          <Text style={styles.authMark}>🌱</Text>
          <Text style={styles.brand}>VERDIA</Text>
          <Text style={styles.authTitle}>
            {register ? t("Create your account") : t("Smart plant care")}
          </Text>
          <Text style={styles.bodyText}>
            {t("Log in to track your plants and analyze leaf photos with AI.")}
          </Text>
          {register ? (
            <Field
              label={t("Full name")}
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
            />
          ) : null}
          <Field
            label={t("Email")}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <Field
            label={t("Password")}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            passwordVisible={passwordVisible}
            onTogglePassword={() => setPasswordVisible((visible) => !visible)}
          />
          {register ? (
            <Text style={styles.hint}>{t("Use at least 8 characters.")}</Text>
          ) : null}
          {localError || error ? (
            <Text style={styles.errorText}>{errorText(localError || error)}</Text>
          ) : null}
          <PrimaryButton
            label={busy ? t("Please wait...") : register ? t("Create account") : t("Log in")}
            disabled={busy || !email || !password || (register && !name)}
            onPress={() => void submit()}
          />
          <Pressable
            onPress={() => {
              setRegister(!register);
              setLocalError("");
              clearError();
            }}
            style={styles.authSwitch}
          >
            <Text style={styles.linkText}>
              {register ? t("Already have an account? Log in") : t("New here? Create an account")}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function HomeScreen({
  onOpen,
  user,
  dashboard,
  history,
  loading,
  onDiagnose,
}: {
  user: ApiUser;
  dashboard: Dashboard | null;
  history: HistoryItem[];
  loading: boolean;
  onOpen: (item: HistoryItem) => void;
  onDiagnose: () => void;
}) {
  return (
    <View>
      <Text style={styles.eyebrow}>{t("WELCOME")}</Text>
      <Text style={styles.screenTitle}>{user.name}</Text>
      <Text style={styles.bodyText}>
        {t("Monitor plant health and keep a record of every check.")}
      </Text>
      <PrimaryButton label={t("Take a photo to diagnose")} onPress={onDiagnose} />
      {loading ? <ActivityIndicator color={palette.green} /> : null}
      <View style={styles.statGrid}>
        <StatCard label={t("Plants tracked")} value={dashboard?.total_plants} />
        <StatCard label={t("Diagnoses")} value={dashboard?.total_predictions} />
        <StatCard label={t("Healthy")} value={dashboard?.healthy_plants} />
        <StatCard label={t("Possible disease")} value={dashboard?.diseased_plants} />
      </View>
      <SectionTitle title={t("Recent diagnoses")} />
      {history.slice(0, 3).map((item) => (
        <Pressable accessibilityRole="button" key={item.id} onPress={() => onOpen(item)}><DiagnosisCard item={item} /></Pressable>
      ))}
      {!history.length && !loading ? (
        <EmptyState text={t("No diagnoses yet. Take your first leaf photo to get started.")} />
      ) : null}
    </View>
  );
}

function DiagnosisScreen({
  token,
  plants,
  species,
  initialPlantId,
  onSaved,
}: {
  token: string;
  plants: ApiPlant[];
  species: ApiPlantSpecies[];
  initialPlantId: string;
  onSaved: () => void;
}) {
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [selectedSpecies, setSelectedSpecies] = useState(
    () => plants.find((plant) => plant.id === initialPlantId)?.species ?? "",
  );
  const [selectedPlant, setSelectedPlant] = useState(initialPlantId);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<ApiDiagnosis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function choosePhoto(camera: boolean) {
    setError("");
    if (camera) {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError("Camera access is required to take a photo.");
        return;
      }
    } else {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError("Photo library access is required to choose an image.");
        return;
      }
    }
    const response = camera
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ["images"],
          allowsEditing: true,
          quality: 0.9,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsEditing: true,
          quality: 0.9,
        });
    if (!response.canceled && response.assets[0]) {
      const selected = response.assets[0];
      if (selected.fileSize && selected.fileSize > 10 * 1024 * 1024) {
        setError("The image must be smaller than 10 MB.");
        return;
      }
      setPhoto(selected);
      setResult(null);
    }
  }

  async function submit() {
    if (!photo) {
      setError("Take or choose a leaf photo first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const prediction = await diagnoseImage(token, photo, {
        expectedSpecies: selectedSpecies || undefined,
        plantId: selectedPlant || undefined,
        note: note.trim() || undefined,
      });
      setResult(prediction);
      onSaved();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <Text style={styles.eyebrow}>{t("LEAF CHECK")}</Text>
      <Text style={styles.screenTitle}>{t("Leaf analysis")}</Text>
      <Text style={styles.bodyText}>
        {t("Take a clear photo of the affected area. JPG, PNG, or WEBP files up to 10 MB are supported.")}
      </Text>
      <View style={styles.row}>
        <SecondaryButton label={t("Open camera")} onPress={() => void choosePhoto(true)} />
        <SecondaryButton label={t("Choose photo")} onPress={() => void choosePhoto(false)} />
      </View>
      {photo ? (
        <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="cover" />
      ) : (
        <EmptyState text={t("No leaf photo selected.")} />
      )}
      <SectionTitle title={t("Expected plant species (optional)")} />
      <SelectDropdown
        value={selectedSpecies}
        placeholder={t("Detect automatically")}
        accessibilityLabel={t("Expected plant species")}
        options={[
          { label: t("Detect automatically"), value: "" },
          ...species.map((item) => ({ label: t(item.name_en || item.name), value: item.id })),
        ]}
        onChange={value => {
          setSelectedSpecies(value);
          if (plants.find(p => p.id === selectedPlant)?.species !== value) setSelectedPlant("");
        }}
      />
      {plants.length ? (
        <>
          <SectionTitle title={t("Link to a tracked plant (optional)")} />
          <SelectDropdown
            value={selectedPlant}
            placeholder={t("Don't link a plant")}
            accessibilityLabel={t("Tracked plant")}
            options={[
              { label: t("Don't link a plant"), value: "" },
              ...plants.map((plant) => ({
                label: `${plant.name} · ${t(plant.species)}`,
                value: plant.id,
              })),
            ]}
            onChange={(plantId) => {
              setSelectedPlant(plantId);
              const plant = plants.find((item) => item.id === plantId);
              if (plant) setSelectedSpecies(plant.species);
            }}
          />
        </>
      ) : null}
      <Field
        label={t("Notes (optional)")}
        value={note}
        onChangeText={setNote}
        multiline
      />
      {error ? <Text style={styles.errorText}>{errorText(error)}</Text> : null}
      <PrimaryButton
        label={busy ? t("Analyzing...") : t("Analyze leaf")}
        onPress={() => void submit()}
        disabled={!photo || busy}
      />
      {result ? <DiagnosisResult result={result} /> : null}
      <Text style={styles.disclaimer}>
        {t("AI results are for guidance only. Blurry photos or unsupported plants may not produce a diagnosis.")}
      </Text>
    </View>
  );
}

function DiagnosisResult({ result }: { result: ApiDiagnosis }) {
  const confidence = result.prediction?.confidence ?? result.confidence;
  return (
    <View style={styles.resultCard}>
      <Text style={styles.eyebrow}>{t("RESULT")}</Text>
      <Text style={styles.resultTitle}>
        {diseaseText(result.disease) || diagnosisStatus(result.status)}
      </Text>
      <Text style={styles.bodyText}>
        {t("Status:")} {diagnosisStatus(result.status)} {t("· Confidence")}{" "}
        {Math.round((confidence ?? 0) * 100)}%
      </Text>
      {result.message ? <Text style={styles.bodyText}>{t(result.message)}</Text> : null}
      {result.prediction?.top_predictions?.map((prediction, index) => (
        <Text key={`${prediction.class}-${index}`} style={styles.listText}>
          {index + 1}. {predictionName(prediction.class, prediction.canonical_class_id)} —{" "}
          {Math.round(prediction.confidence * 100)}%
        </Text>
      ))}
      <Guidance item={result} />
    </View>
  );
}

function HistoryScreen({
  initialItem,
  token,
  history,
  plants,
  loading,
  initialPlantId,
}: {
  token: string;
  history: HistoryItem[];
  plants: ApiPlant[];
  loading: boolean;
  initialItem: HistoryItem | null;
  initialPlantId: string;
}) {
  const [selected, setSelected] = useState<HistoryItem | null>(initialItem);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [limit, setLimit] = useState(10);

  const [plantFilter, setPlantFilter] = useState(initialPlantId);
  const [detail, setDetail] = useState<HistoryItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      setDetailError("");
      return;
    }

    let active = true;
    setDetail(selected);
    setDetailError("");
    setDetailLoading(true);
    void apiRequest<HistoryItem>(
      `/api/v1/diagnoses/${encodeURIComponent(selected.id)}`,
      token,
    )
      .then((response) => {
        if (active) setDetail(response);
      })
      .catch((reason: unknown) => {
        if (active) setDetailError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selected, token]);

  useEffect(() => setLimit(10), [search, status, plantFilter]);
  const filteredHistory = history.filter(
    item => (!plantFilter || item.tracked_plant_id === plantFilter)
      && (!status || status === item.status)
      && matches(search, [item.plant?.name, item.disease?.name, item.note, plants.find(p => p.id === item.tracked_plant_id)?.name], item.disease),
  );
  return (
    <View>
      <Text style={styles.screenTitle}>{t("Diagnosis history")}</Text>
      <Field label={t("Search by plant, disease or note")} value={search} onChangeText={setSearch} />
      <SelectDropdown value={status} accessibilityLabel={t("Status")} placeholder={t("All statuses")}
        options={[{label:t("All statuses"), value:""}, ...["diagnosed","healthy","uncertain","unsupported_crop"].map(value => ({value,label:diagnosisStatus(value)}))]}
        onChange={setStatus} />
      {plants.length || plantFilter ? <SelectDropdown value={plantFilter} accessibilityLabel={t("Tracked plant")} placeholder={t("All plants")}
        options={[{label:t("All plants"),value:""}, ...plants.map(p => ({label:p.name,value:p.id}))]}
        onChange={setPlantFilter} /> : null}
      <Text style={styles.hint}>{filteredHistory.length} {t("results")}</Text>
      {loading ? <ActivityIndicator color={palette.green} /> : null}
      {filteredHistory.slice(0, limit).map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`${isVi() ? "Xem chẩn đoán của" : "View saved diagnosis for"} ${t(item.plant?.name || "Plant")}`}
          onPress={() => setSelected(item)}
        >
          <DiagnosisCard item={item} token={token} />
        </Pressable>
      ))}
      {filteredHistory.length > limit && <SecondaryButton label={t("Show more")} onPress={() => setLimit(limit + 10)} />}
      {!filteredHistory.length && !loading ? (
        <EmptyState text={plantFilter || search || status ? t("No matching diagnoses.") : t("Your diagnoses will appear here.")} />
      ) : null}
      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <View style={styles.diagnosisModalBackdrop}>
          <View style={styles.diagnosisModal}>
            <View style={styles.diagnosisModalHeader}>
              <View style={styles.diagnosisModalHeadingCopy}>
                <Text style={styles.eyebrow}>{t("SAVED DIAGNOSIS")}</Text>
                <Text style={styles.diagnosisModalTitle}>
                  {diseaseText(detail?.disease) || (detail ? diagnosisStatus(detail.status) : t("Diagnosis details"))}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("Close diagnosis details")}
                onPress={() => setSelected(null)}
                style={styles.diagnosisModalClose}
              >
                <Ionicons name="close" size={22} color={palette.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.diagnosisModalContent}>
              {detailLoading ? <ActivityIndicator color={palette.green} /> : null}
              {detailError ? <Text style={styles.errorText}>{errorText(detailError)}</Text> : null}
              {detail && selected?.id === detail.id ? (
                <>
                  <SavedPhoto key={detail.id} id={detail.id} token={token} />
                  <Text style={styles.bodyText}>
                    {t(detail.plant?.name) || t("No linked plant")}
                    {" · "}
                    {diagnosisStatus(detail.status)}
                  </Text>
                  <Text style={styles.hint}>
                    {detail.created_at ? new Date(detail.created_at).toLocaleString(locale()) : ""}
                  </Text>
                  <View style={styles.diagnosisConfidence}>
                    <Text style={styles.diagnosisConfidenceLabel}>{t("Confidence")}</Text>
                    <Text style={styles.diagnosisConfidenceValue}>
                      {Math.round((detail.prediction?.confidence ?? detail.confidence ?? 0) * 100)}%
                    </Text>
                  </View>
                  {detail.prediction?.top_predictions?.length ? (
                    <>
                      <Text style={styles.sectionTitle}>{t("Top predictions")}</Text>
                      {detail.prediction.top_predictions.map((prediction, index) => (
                        <View key={`${prediction.class}-${index}`} style={styles.diagnosisPredictionRow}>
                          <Text style={styles.diagnosisPredictionName}>
                            {predictionName(prediction.class, prediction.canonical_class_id)}
                          </Text>
                          <Text style={styles.diagnosisPredictionConfidence}>
                            {Math.round(prediction.confidence * 100)}%
                          </Text>
                        </View>
                      ))}
                    </>
                  ) : null}
                  <Guidance item={detail} />
                </>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function PlantsScreen({
  token,
  plants,
  species,
  history,
  loading,
  onDiagnose,
  onViewHistory,
  onChanged,
}: {
  token: string;
  plants: ApiPlant[];
  species: ApiPlantSpecies[];
  history: HistoryItem[];
  loading: boolean;
  onDiagnose: (plantId: string) => void;
  onViewHistory: (plantId: string) => void;
  onChanged: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ApiPlant | null>(null);
  const [name, setName] = useState("");
  const [selectedSpecies, setSelectedSpecies] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function openAdd() {
    setEditing(null);
    setName("");
    setSelectedSpecies(species[0]?.id ?? "");
    setLocation("");
    setNotes("");
    setPhoto(null);
    setError("");
    setAdding(true);
  }

  function openEdit(plant: ApiPlant) {
    setEditing(plant);
    setName(plant.name);
    setSelectedSpecies(plant.species);
    setLocation(plant.location ?? "");
    setNotes(plant.notes ?? "");
    setPhoto(null);
    setError("");
    setAdding(true);
  }

  async function choosePlantPhoto() {
    setError("");
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Photo library access is required to choose an image.");
      return;
    }
    const response = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.85,
    });
    if (response.canceled || !response.assets[0]) return;
    const selected = response.assets[0];
    if (selected.fileSize && selected.fileSize > 10 * 1024 * 1024) {
      setError("Plant photos must be smaller than 10 MB.");
      return;
    }
    if (
      selected.mimeType &&
      !["image/jpeg", "image/png", "image/webp"].includes(selected.mimeType)
    ) {
      setError("Choose a JPG, PNG, or WEBP photo.");
      return;
    }
    setPhoto(selected);
  }

  async function savePlant() {
    if (!name.trim() || !selectedSpecies) {
      setError("Enter a plant name and choose a species.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const savedPlant = await apiRequest<ApiPlant>(
        editing
          ? `/api/v1/my-plants/${encodeURIComponent(editing.id)}`
          : "/api/v1/my-plants",
        token,
        {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          species: selectedSpecies,
          location: location.trim() || null,
          notes: notes.trim() || null,
          image_path: editing?.image_path ?? null,
        }),
        },
      );
      if (photo) {
        try {
          await uploadPlantImage(token, savedPlant.id, photo);
        } catch (reason) {
          setEditing(savedPlant);
          setError(`Plant details were saved, but the photo could not be uploaded: ${errorMessage(reason)}`);
          onChanged();
          return;
        }
      }
      setAdding(false);
      setEditing(null);
      setName("");
      setLocation("");
      setNotes("");
      setSelectedSpecies("");
      setPhoto(null);
      onChanged();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function deletePlant(plant: ApiPlant) {
    Alert.alert(t("Delete plant?"), isVi() ? `Bạn có chắc muốn xóa cây “${plant.name}”?` : `Are you sure you want to delete "${plant.name}"?`, [
      { text: t("Cancel"), style: "cancel" },
      {
        text: t("Delete"),
        style: "destructive",
        onPress: () => {
          void apiRequest(
            `/api/v1/my-plants/${encodeURIComponent(plant.id)}`,
            token,
            { method: "DELETE" },
          )
            .then(onChanged)
            .catch((reason: unknown) => setError(errorMessage(reason)));
        },
      },
    ]);
  }

  return (
    <View>
      <View style={styles.plantsHeader}>
        <View>
          <Text style={styles.eyebrow}>{t("PLANT MANAGEMENT")}</Text>
          <Text style={styles.screenTitle}>{t("My plants")}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={openAdd}
          style={styles.addPlantButton}
        >
          <Ionicons name="add" size={19} color="#ffffff" />
          <Text style={styles.addPlantButtonText}>{t("Add plant")}</Text>
        </Pressable>
      </View>
      {loading ? <ActivityIndicator color={palette.green} /> : null}
      {plants.map((plant) => (
        <View key={plant.id} style={[styles.card, styles.plantCard]}>
          <View style={styles.plantCardHeader}>
            {plant.image_path ? (
              <SavedPhoto key={plant.image_path} kind="plantCardPhoto" id={plant.id} token={token} />
            ) : (
              <View style={styles.plantCardIcon}>
                <Ionicons name="leaf" size={22} color={palette.green} />
              </View>
            )}
            <View style={styles.plantCardDetails}>
              <Text style={styles.cardTitle}>{plant.name}</Text>
              <Text style={styles.plantCardSpecies}>
                {t(species.find((item) => item.id === plant.species)?.name_en || plant.species)}
              </Text>
            </View>
          </View>
          <View style={styles.plantCardMeta}>
            <Text style={styles.plantCardMetaLabel}>{t("Location")}</Text>
            <Text style={styles.plantCardMetaValue}>{plant.location || t("Not set")}</Text>
          </View>
          <View style={styles.plantCardMeta}>
            <Text style={styles.plantCardMetaLabel}>{t("Notes")}</Text>
            <Text style={styles.plantCardMetaValue}>{plant.notes || t("No notes yet.")}</Text>
          </View>
          <View style={styles.plantHealthSummary}>
            <View style={styles.plantHealthHeading}>
              <Text style={styles.plantCardMetaLabel}>{t("LATEST LINKED DIAGNOSIS")}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => onDiagnose(plant.id)}
                style={styles.diagnosePlantButton}
              >
                <Text style={styles.diagnosePlantButtonText}>{t("Diagnose this plant")}</Text>
              </Pressable>
            </View>
            {(() => {
              const linked = history
                .filter((item) => item.tracked_plant_id === plant.id)
                .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
              const latest = linked[0];
              return latest ? (
                <View style={styles.plantDiagnosisInfo}>
                  <Text style={styles.plantDiagnosisName}>
                    {diseaseText(latest.disease) || diagnosisStatus(latest.status)}
                  </Text>
                  <Text style={styles.plantDiagnosisMeta}>
                    {latest.created_at ? new Date(latest.created_at).toLocaleDateString(locale()) : t("Date unavailable")}
                    {" · "}
                    {Math.round((latest.prediction?.confidence ?? latest.confidence ?? 0) * 100)}{t("% confidence")}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onViewHistory(plant.id)}
                    style={styles.plantHistoryLink}
                  >
                    <Text style={styles.plantHistoryLinkText}>{t("View history (")}{linked.length})</Text>
                  </Pressable>
                </View>
              ) : (
                <Text style={styles.plantDiagnosisMeta}>{t("No diagnosis is linked to this plant yet.")}</Text>
              );
            })()}
          </View>
          <View style={styles.plantActions}>
            <SecondaryButton label={t("Edit")} onPress={() => openEdit(plant)} />
            <SecondaryButton label={t("Delete")} onPress={() => deletePlant(plant)} />
          </View>
        </View>
      ))}
      {!plants.length && !loading ? (
        <EmptyState text={t("Add a plant to link diagnoses and track its history.")} />
      ) : null}
      <Modal
        visible={adding}
        transparent
        animationType="slide"
        onRequestClose={() => setAdding(false)}
      >
        <View style={styles.plantModalBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={styles.plantModalKeyboard}
          >
            <View style={styles.plantModal}>
              <View style={styles.plantModalHeader}>
                <View>
                  <Text style={styles.eyebrow}>{editing ? t("EDIT PLANT") : t("NEW PLANT")}</Text>
                  <Text style={styles.plantModalTitle}>
                    {editing ? t("Update plant details") : t("Create a plant profile")}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("Close plant form")}
                  onPress={() => setAdding(false)}
                  style={styles.diagnosisModalClose}
                >
                  <Ionicons name="close" size={22} color={palette.text} />
                </Pressable>
              </View>
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.plantModalContent}
              >
                <Field label={t("Plant name")} value={name} onChangeText={setName} />
                <SelectDropdown label={t("Plant type")} accessibilityLabel={t("Plant type")}
                  value={selectedSpecies} placeholder={t("Choose a plant type")}
                  options={species.map(item => ({ label: t(item.name_en || item.name), value: item.id }))}
                  onChange={setSelectedSpecies} />
                <Field label={t("Growing location")} value={location} onChangeText={setLocation} />
                <Field label={t("Notes")} value={notes} onChangeText={setNotes} multiline />
                <Text style={styles.fieldLabel}>{t("Photo of your plant")}</Text>
                {photo ? (
                  <Image source={{ uri: photo.uri }} style={styles.plantPhotoPreview} resizeMode="cover" />
                ) : editing?.image_path ? (
                  <SavedPhoto key={editing.image_path} kind="plantPhotoPreview" id={editing.id} token={token} />
                ) : (
                  <View style={[styles.plantPhotoPreview, styles.plantPhotoPlaceholder]}>
                    <Ionicons name="leaf-outline" size={30} color={palette.green} />
                    <Text style={styles.plantPhotoPlaceholderText}>{t("No photo added")}</Text>
                  </View>
                )}
                <SecondaryButton label={photo || editing?.image_path ? t("Change photo") : t("Choose photo")} onPress={() => void choosePlantPhoto()} />
                {error ? <Text style={styles.errorText}>{errorText(error)}</Text> : null}
                <View style={styles.plantModalActions}>
                  <SecondaryButton label={t("Cancel")} onPress={() => setAdding(false)} />
                  <PrimaryButton
                    label={busy ? t("Saving...") : t("Save plant")}
                    disabled={busy || !name.trim() || !selectedSpecies}
                    onPress={() => void savePlant()}
                  />
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

function DiseasesScreen({
  diseases,
  loading,
}: {
  diseases: ApiDisease[];
  loading: boolean;
}) {
  const [search, setSearch] = useState("");
  const [selectedPlant, setSelectedPlant] = useState("");
  const plantTypes = [
    ...new Set(
      diseases
        .map((disease) => disease.plant)
        .filter((plant): plant is string => Boolean(plant)),
    ),
  ].sort();
  const filtered = diseases.filter((disease) => {
    const matchesSearch = matches(search, [disease.name,disease.pathogen,disease.code,disease.plant], disease);
    return matchesSearch && (!selectedPlant || disease.plant === selectedPlant);
  });
  return (
    <View>
      <Text style={styles.eyebrow}>{t("PLANT KNOWLEDGE")}</Text>
      <Text style={styles.screenTitle}>{t("Disease library")}</Text>
      <View style={styles.librarySummary}>
        <View style={styles.librarySummaryCard}>
          <View style={styles.librarySummaryIcon}>
            <Ionicons name="medkit-outline" size={19} color={palette.green} />
          </View>
          <View>
            <Text style={styles.librarySummaryValue}>{diseases.length}</Text>
            <Text style={styles.librarySummaryLabel}>{t("Library entries")}</Text>
          </View>
        </View>
        <View style={styles.librarySummaryCard}>
          <View style={[styles.librarySummaryIcon, styles.librarySpeciesIcon]}>
            <Ionicons name="leaf-outline" size={19} color={palette.green} />
          </View>
          <View>
            <Text style={styles.librarySummaryValue}>{plantTypes.length}</Text>
            <Text style={styles.librarySummaryLabel}>{t("Plant species")}</Text>
          </View>
        </View>
      </View>
      <Field
        label={t("Search diseases")}
        value={search}
        onChangeText={setSearch}
      />
      <SelectDropdown label={t("Plant type")} accessibilityLabel={t("Plant type")}
        value={selectedPlant} placeholder={t("All plant types")}
        options={[{ label: t("All plant types"), value: "" }, ...plantTypes.map(plant => ({ label: t(plant), value: plant }))]}
        onChange={setSelectedPlant} />
      <Text style={styles.hint}>{filtered.length} {t("of")} {diseases.length} {t("entries")}</Text>
      {loading ? <ActivityIndicator color={palette.green} /> : null}
      {filtered.map((disease) => (
        <DiseaseCard
          key={disease.id ?? disease.code ?? disease.name}
          disease={disease}
        />
      ))}
      {!filtered.length && !loading ? (
        <EmptyState text={t("No matching diseases found.")} />
      ) : null}
    </View>
  );
}

function DiseaseCard({ disease: source }: { disease: ApiDisease }) {
  const disease = isVi() ? {...source,...entryVi(source)} : source;
  const [expanded, setExpanded] = useState(false);
  const [imageUnavailable, setImageUnavailable] = useState(false);
  const imagePath = disease.canonical_class_id
    ? apiUrl(`/api/v1/diseases/${encodeURIComponent(disease.canonical_class_id)}/sample`)
    : disease.image_url || "";
  const diseaseName =
    disease.name ||
    disease.code?.split("__").pop()?.replace(/_/g, " ") ||
    t("Unknown disease");

  return (
    <View style={[styles.card, styles.diseaseCard]}>
      {imagePath && !imageUnavailable ? (
        <Image
          source={{ uri: imagePath }}
          style={styles.diseaseSample}
          resizeMode="cover"
          onError={() => setImageUnavailable(true)}
        />
      ) : (
        <View style={[styles.diseaseSample, styles.diseaseSamplePlaceholder]}>
          <Ionicons name="leaf-outline" size={30} color={palette.green} />
          <Text style={styles.diseaseSamplePlaceholderText}>{t("Sample image unavailable")}</Text>
        </View>
      )}
      <Text style={styles.diseasePlantLabel}>{disease.plant || t("Plant")}</Text>
      <Text style={styles.diseaseTitle}>{diseaseName}</Text>
      <Text style={styles.diseaseSymptoms}>
        {disease.symptoms || t("No English symptom description is available yet.")}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((value) => !value)}
        style={styles.diseaseGuidanceToggle}
      >
        <Text style={styles.diseaseGuidanceToggleText}>{t("Causes and care guidance")}</Text>
        <Ionicons
          name={expanded ? "chevron-up" : "chevron-down"}
          size={18}
          color={palette.green}
        />
      </Pressable>
      {expanded ? (
        <View style={styles.diseaseGuidance}>
          <DiseaseGuidanceRow label={t("Pathogen")} value={disease.pathogen} fallback={t("Not applicable")} />
          <DiseaseGuidanceRow
            label={t("Symptoms")}
            value={disease.symptoms}
            fallback={t("No English symptom description is available yet.")}
          />
          <DiseaseGuidanceRow
            label={t("Conditions")}
            value={disease.conditions}
            fallback={t("Conditions depend on the plant and disease.")}
          />
          <DiseaseGuidanceRow
            label={t("Treatment")}
            value={disease.treatment}
            fallback={t("Remove heavily affected leaves and follow local plant-health guidance.")}
          />
          <DiseaseGuidanceRow
            label={t("Prevention")}
            value={disease.prevention}
            fallback={t("Maintain airflow, water at the base, and monitor the plant regularly.")}
          />
        </View>
      ) : null}
    </View>
  );
}

function DiseaseGuidanceRow({
  label,
  value,
  fallback,
}: {
  label: string;
  value?: string;
  fallback: string;
}) {
  return (
    <View style={styles.diseaseGuidanceRow}>
      <Text style={styles.diseaseGuidanceLabel}>{label}</Text>
      <Text style={styles.diseaseGuidanceText}>{value || fallback}</Text>
    </View>
  );
}

function ProfileScreen({
  token,
  user,
  onLogout,
  onUserUpdate,
}: {
  token: string;
  user: ApiUser;
  onLogout: () => Promise<void>;
  onUserUpdate: (user: ApiUser) => void;
}) {
  const [name, setName] = useState(user.name);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function saveProfile() {
    if (Boolean(currentPassword) !== Boolean(newPassword)) {
      setError("Enter both your current and new password to change it.");
      return;
    }
    if (newPassword && newPassword.length < 8) {
      setError("The new password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated = await apiRequest<ApiUser>("/api/v1/auth/me", token, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      onUserUpdate(updated);
      if (currentPassword && newPassword) {
        await apiRequest("/api/v1/auth/password", token, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
          }),
        });
      }
      setCurrentPassword("");
      setNewPassword("");
      setMessage("Profile updated successfully.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.profileScreen}>
      <View style={styles.profileHero}>
        <View style={styles.profileAvatar}>
          <Text style={styles.profileAvatarText}>{name.trim().charAt(0).toUpperCase() || "U"}</Text>
        </View>
        <View style={styles.profileHeroCopy}>
          <Text style={styles.eyebrow}>{t("YOUR ACCOUNT")}</Text>
          <Text style={styles.profileHeroName}>{user.name}</Text>
          <Text style={styles.profileHeroEmail}>{user.email}</Text>
        </View>
        <View style={styles.profileRoleBadge}>
          <Ionicons name="shield-checkmark-outline" size={14} color={palette.green} />
          <Text style={styles.profileRoleText}>{user.role === "ADMIN" ? t("Administrator") : t("Plant grower")}</Text>
        </View>
      </View>
      <View style={[styles.card, styles.profilePanel]}>
        <View style={styles.profileSectionHeading}>
          <View style={styles.profileSectionIcon}>
            <Ionicons name="person-outline" size={18} color={palette.green} />
          </View>
          <View style={styles.profileSectionCopy}>
            <Text style={styles.cardTitle}>{t("Personal information")}</Text>
            <Text style={styles.profileSectionSubtitle}>{t("Manage the details associated with your account.")}</Text>
          </View>
        </View>
        <Field label={t("Full name")} value={name} onChangeText={setName} />
        <Text style={styles.fieldLabel}>{t("Email address")}</Text>
        <Text style={styles.profileEmailField}>{user.email}</Text>
        <View style={[styles.profileSectionHeading, styles.profilePasswordHeading]}>
          <View style={[styles.profileSectionIcon, styles.profileKeyIcon]}>
            <Ionicons name="key-outline" size={18} color="#7042a6" />
          </View>
          <View style={styles.profileSectionCopy}>
            <Text style={styles.cardTitle}>{t("Password")}</Text>
            <Text style={styles.profileSectionSubtitle}>{t("Leave both fields empty to keep your current password.")}</Text>
          </View>
        </View>
        <Field
          label={t("Current password")}
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureTextEntry
        />
        <Field
          label={t("New password")}
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
        />
        {error ? <Text style={styles.errorText}>{errorText(error)}</Text> : null}
        {message ? <Text style={styles.successText}>{t(message)}</Text> : null}
        <PrimaryButton
          label={busy ? t("Saving...") : t("Save changes")}
          disabled={busy || !name.trim()}
          onPress={() => void saveProfile()}
        />
      </View>
      <SecondaryButton label={t("Log out")} onPress={() => void onLogout()} />
    </View>
  );
}

function CareScreen({
  token,
  plants,
  careLogs,
  reminders,
  onChanged,
}: {
  token: string;
  plants: ApiPlant[];
  careLogs: CareLog[];
  reminders: Reminder[];
  onChanged: () => void;
}) {
  const [kind, setKind] = useState("");
  const [note, setNote] = useState("");
  const [selectedPlant, setSelectedPlant] = useState("");
  const [reminderKind, setReminderKind] = useState<string | null>(null);
  const [reminderNote, setReminderNote] = useState("");
  const [reminderPlant, setReminderPlant] = useState("");
  const [dueAt, setDueAt] = useState(
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function createCareLog() {
    if (!kind.trim()) {
      setError("Enter a care activity.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await apiRequest("/api/v1/care-logs", token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: kind.trim(),
          note: note.trim() || null,
          plant_id: selectedPlant || null,
        }),
      });
      setKind("");
      setNote("");
      setError("");
      onChanged();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function createReminder() {
    if (!(reminderKind ?? "Watering").trim() || Number.isNaN(Date.parse(dueAt))) {
      setError("Enter a reminder task and a valid ISO date and time.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await apiRequest("/api/v1/reminders", token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: (reminderKind ?? "Watering").trim(),
          due_at: dueAt,
          plant_id: reminderPlant || null,
          note: reminderNote.trim() || null,
        }),
      });
      setReminderNote("");
      setError("");
      onChanged();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <View style={styles.careHero}>
        <View style={styles.careHeroIcon}><Text style={styles.careHeroEmoji}>🌿</Text></View>
        <Text style={styles.eyebrow}>{t("HEALTHY PLANTS START WITH GOOD ROUTINES")}</Text>
        <Text style={styles.careHeroTitle}>{t("Care schedule")}</Text>
        <Text style={styles.bodyText}>{t("Keep completed activities in your log and future plans in your reminders.")}</Text>
        <View style={styles.careStats}>
          <View style={styles.careStat}><Text style={styles.careStatValue}>{careLogs.length}</Text><Text style={styles.careStatLabel}>{t("Activities logged")}</Text></View>
          <View style={styles.careStat}><Text style={styles.careStatValue}>{reminders.filter((reminder) => !reminder.completed).length}</Text><Text style={styles.careStatLabel}>{t("Tasks to do")}</Text></View>
        </View>
      </View>
      <View style={styles.careFormCard}>
        <View style={styles.careFormHeading}>
          <View style={styles.careFormIcon}><Ionicons name="checkmark-done-outline" size={23} color={palette.green} /></View>
          <View style={styles.careFormHeadingCopy}><Text style={styles.eyebrow}>{t("ALREADY DONE")}</Text><Text style={styles.careFormTitle}>{t("Log completed care")}</Text><Text style={styles.careFormSubtitle}>{t("Record an activity you have already done. This does not schedule a reminder.")}</Text></View>
        </View>
        <Field label={t("Completed activity")} value={kind} onChangeText={setKind} />
        {plants.length ? (
          <View style={styles.carePlantPicker}>
            <SelectDropdown
              label={t("Plant")}
              value={selectedPlant}
              placeholder={t("All plants")}
              accessibilityLabel={t("Plant for completed care")}
              options={[
                { label: t("All plants"), value: "" },
                ...plants.map((plant) => ({ label: plant.name, value: plant.id })),
              ]}
              onChange={setSelectedPlant}
            />
          </View>
        ) : null}
        <Field label={t("Notes")} value={note} onChangeText={setNote} multiline />
        <PrimaryButton label={busy ? t("Saving...") : t("Record activity")} disabled={busy} onPress={() => void createCareLog()} />
      </View>
      <View style={styles.careFormCard}>
        <View style={styles.careFormHeading}>
          <View style={[styles.careFormIcon, styles.careReminderIcon]}><Ionicons name="calendar-outline" size={22} color="#7042a6" /></View>
          <View style={styles.careFormHeadingCopy}><Text style={styles.eyebrow}>{t("PLAN AHEAD")}</Text><Text style={styles.careFormTitle}>{t("Schedule future care")}</Text><Text style={styles.careFormSubtitle}>{t("Choose a task and a future time. It appears in Upcoming tasks until completed.")}</Text></View>
        </View>
        <Field label={t("Planned task")} value={reminderKind ?? t("Watering")} onChangeText={setReminderKind} />
        {plants.length ? (
          <View style={styles.carePlantPicker}>
            <SelectDropdown
              label={t("Plant")}
              value={reminderPlant}
              placeholder={t("All plants")}
              accessibilityLabel={t("Plant for scheduled care")}
              options={[
                { label: t("All plants"), value: "" },
                ...plants.map((plant) => ({ label: plant.name, value: plant.id })),
              ]}
              onChange={setReminderPlant}
            />
          </View>
        ) : null}
        <Field label={t("Reminder date and time (ISO 8601)")} value={dueAt} onChangeText={setDueAt} />
        <Text style={styles.careInputHint}>{t("Example: 2026-12-17T09:00:00.000Z")}</Text>
        <Field label={t("Notes (optional)")} value={reminderNote} onChangeText={setReminderNote} multiline />
        <PrimaryButton label={busy ? t("Saving...") : t("Schedule reminder")} disabled={busy} onPress={() => void createReminder()} />
      </View>
      {error ? <Text style={styles.errorText}>{errorText(error)}</Text> : null}
      <View style={styles.careSectionHeading}><View><Text style={styles.eyebrow}>{t("COMPLETED")}</Text><Text style={styles.careSectionTitle}>{t("Activity log")}</Text></View><Text style={styles.careCount}>{careLogs.length}</Text></View>
      {careLogs.length ? careLogs.map((log) => (
        <View key={log.id} style={styles.careLogCard}>
          <View style={styles.careLogIcon}><Text style={styles.careLogLeaf}>🌱</Text></View>
          <View style={styles.careLogContent}>
            <View style={styles.careLogHeading}>
              <Text style={styles.cardTitle}>{t(log.kind)}</Text>
              <Text style={styles.careLogDate}>{new Date(log.occurred_at).toLocaleDateString(locale())}</Text>
            </View>
            <Text style={styles.careLogNote}>{log.note || t("No notes")}</Text>
            <Text style={styles.careLogTime}>{new Date(log.occurred_at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}</Text>
            <SecondaryButton label={t("Delete log")} onPress={() => {
              void apiRequest(`/api/v1/care-logs/${encodeURIComponent(log.id)}`, token, { method: "DELETE" })
                .then(onChanged)
                .catch((reason: unknown) => setError(errorMessage(reason)));
            }} />
          </View>
        </View>
      )) : <EmptyState text={t("No care activities yet.")} />}
      <View style={styles.careSectionHeading}><View><Text style={styles.eyebrow}>{t("SCHEDULED")}</Text><Text style={styles.careSectionTitle}>{t("Upcoming tasks")}</Text></View><Text style={styles.careCount}>{reminders.filter((reminder) => !reminder.completed).length}</Text></View>
      {reminders.length ? reminders.map((reminder) => (
        <View key={reminder.id} style={[styles.careReminderCard, reminder.completed && styles.careReminderCompleted]}>
          <View style={styles.careReminderCardIcon}><Ionicons name="calendar-outline" size={20} color="#7042a6" /></View>
          <View style={styles.careReminderCardContent}>
            <View style={styles.careLogHeading}>
              <Text style={styles.cardTitle}>{t(reminder.kind)}</Text>
              <Text style={[styles.careReminderBadge, reminder.completed && styles.careReminderBadgeDone]}>{reminder.completed ? t("Completed") : t("To do")}</Text>
            </View>
            <Text style={styles.careLogTime}>{new Date(reminder.due_at).toLocaleString(locale())}</Text>
            {reminder.note ? <Text style={styles.careLogNote}>{reminder.note}</Text> : null}
            <View style={styles.careReminderActions}>
              <SecondaryButton
                label={reminder.completed ? t("Mark as incomplete") : t("Mark as complete")}
                onPress={() => {
                  void apiRequest(`/api/v1/reminders/${encodeURIComponent(reminder.id)}/complete`, token, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ completed: !reminder.completed }),
                  })
                    .then(onChanged)
                    .catch((reason: unknown) => setError(errorMessage(reason)));
                }}
              />
              <SecondaryButton label={t("Delete")} onPress={() => {
                void apiRequest(`/api/v1/reminders/${encodeURIComponent(reminder.id)}`, token, { method: "DELETE" })
                  .then(onChanged)
                  .catch((reason: unknown) => setError(errorMessage(reason)));
              }} />
            </View>
          </View>
        </View>
      )) : <EmptyState text={t("No reminders yet.")} />}
    </View>
  );
}

function NotificationsScreen({
  token,
  notifications,
  onChanged,
}: {
  token: string;
  notifications: NotificationItem[];
  onChanged: () => void;
}) {
  const [error, setError] = useState("");
  return (
    <View>
      <Text style={styles.screenTitle}>{t("Notifications")}</Text>
      {error ? <Text style={styles.errorText}>{errorText(error)}</Text> : null}
      {notifications.map((item) => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.cardTitle}>{t(item.title || t("Plant care reminder"))}</Text>
          <Text style={styles.bodyText}>{t(item.message || item.body || "")}</Text>
          <Text style={styles.hint}>
            {item.created_at ? new Date(item.created_at).toLocaleString(locale()) : ""}
          </Text>
          {!item.is_read ? (
            <SecondaryButton
              label={t("Mark as read")}
              onPress={() => {
                void apiRequest(
                  `/api/v1/notifications/${encodeURIComponent(item.id)}/read`,
                  token,
                  { method: "POST" },
                )
                  .then(onChanged)
                  .catch((reason: unknown) => setError(errorMessage(reason)));
              }}
            />
          ) : (
            <Text style={styles.hint}>{t("Read")}</Text>
          )}
        </View>
      ))}
      {!notifications.length ? <EmptyState text={t("You don't have any notifications.")} /> : null}
    </View>
  );
}

function AdminScreen({ token }: { token: string }) {
  const [users, setUsers] = useState<
    Array<{ id: string; name: string; email: string; role: string; is_active: boolean }>
  >([]);
  const [scans, setScans] = useState<Array<{ id: string }>>([]);
  const [models, setModels] = useState<Array<{ id: string; name: string; version: string }>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; action: string }>>([]);
  const [error, setError] = useState("");

  async function loadAdmin() {
    setError("");
    const results = await Promise.allSettled([
      apiRequest<typeof users>("/api/v1/admin/users", token),
      apiRequest<typeof scans>("/api/v1/admin/scans", token),
      apiRequest<typeof models>("/api/v1/admin/models", token),
      apiRequest<typeof auditLogs>("/api/v1/admin/audit-logs", token),
    ]);

    if (results[0].status === "fulfilled") setUsers(results[0].value);
    if (results[1].status === "fulfilled") setScans(results[1].value);
    if (results[2].status === "fulfilled") setModels(results[2].value);
    if (results[3].status === "fulfilled") setAuditLogs(results[3].value);
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failed) setError(errorMessage(failed.reason));
  }

  useEffect(() => {
    void loadAdmin();
  }, [token]);

  return (
    <View>
      <Text style={styles.screenTitle}>{t("Administration")}</Text>
      <SecondaryButton label={t("Refresh data")} onPress={() => void loadAdmin()} />
      {error ? <Text style={styles.errorText}>{errorText(error)}</Text> : null}
      <View style={styles.statGrid}>
        <StatCard label={t("Users")} value={users.length} />
        <StatCard label={t("Diagnoses")} value={scans.length} />
        <StatCard label={t("Model versions")} value={models.length} />
        <StatCard label={t("Audit events")} value={auditLogs.length} />
      </View>
      <SectionTitle title={t("Account management")} />
      {users.map((account) => (
        <View key={account.id} style={styles.card}>
          <Text style={styles.cardTitle}>{account.name}</Text>
          <Text style={styles.bodyText}>{account.email}</Text>
          <Text style={styles.hint}>
            {t(account.role)} · {account.is_active ? t("Active") : t("Locked")}
          </Text>
          {account.role !== "ADMIN" ? (
            <SecondaryButton
              label={account.is_active ? t("Lock account") : t("Unlock account")}
              onPress={() => {
                void apiRequest(
                  `/api/v1/admin/users/${encodeURIComponent(account.id)}/lock`,
                  token,
                  { method: "POST" },
                )
                  .then(loadAdmin)
                  .catch((reason: unknown) => setError(errorMessage(reason)));
              }}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function Guidance({item: raw}: {item: ApiDiagnosis}) {
  const item = guidance(raw);
  return <>{[["Symptoms", item.symptoms], ["Possible cause", item.cause],
    ["Care guidance", item.recommendation], ["Prevention", item.prevention], ["Your notes", item.note]]
    .map(([label, value]) => value ? <View key={label}><Text style={styles.sectionTitle}>{t(label)}</Text>
      <Text style={styles.bodyText}>{label === "Your notes" ? value : t(value)}</Text></View> : null)}</>;
}

type PhotoKind = "thumb" | "original" | "plantCardPhoto" | "plantPhotoPreview";

async function fetchPhoto(path: string, token: string, signal: AbortSignal): Promise<string> {
  const headers = new Headers();
  headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(apiUrl(path), { headers, signal });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(body?.detail || t("Photo unavailable"), response.status);
  }
  const blob = await response.blob();
  try {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === "string"
        ? resolve(reader.result) : reject(new Error("Invalid photo"));
      reader.onerror = () => reject(new Error("Cannot read photo"));
      reader.readAsDataURL(blob);
    });
  } finally {
    (blob as Blob & {close?: () => void}).close?.();
  }
}

function SavedPhoto({id, token, kind = "original"}: {id: string; token: string; kind?: PhotoKind}) {
  const plant = kind === "plantCardPhoto" || kind === "plantPhotoPreview";
  const small = kind === "thumb" || kind === "plantCardPhoto";
  const path = `/api/v1/${plant ? "my-plants" : "diagnoses"}/${encodeURIComponent(id)}/image?inline=true${kind === "thumb" ? "&thumbnail=true" : ""}`;
  const [uri, setUri] = useState("");
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setUri("");
    setError("");
    fetchPhoto(path, token, controller.signal).then(data => {
      if (!controller.signal.aborted) setUri(data);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      const message = reason instanceof ApiError && reason.status === 401
        ? "Photo access denied. Sign in again."
        : "Photo unavailable.";
      setError(message);
      if (__DEV__ && reason instanceof ApiError) console.warn("Photo request", reason.status, reason.message);
    });
    return () => controller.abort();
  }, [path, token, attempt]);
  return <View style={[styles[kind], {overflow:"hidden", alignItems:"center", justifyContent:"center"}]}>
    {error ? <Pressable accessibilityRole="button" accessibilityLabel={errorText(error) + " " + t("Retry")}
        onPress={() => retry(n => n + 1)} hitSlop={6}>
      {small ? <Ionicons name="refresh-outline" size={22} color={palette.green} /> :
        <Text style={styles.bodyText}>{errorText(error)} {t("Tap to retry.")}</Text>}
    </Pressable> : uri ?
      <Image accessibilityLabel={plant ? t("Plant photo") : t("Saved leaf photo")} source={{uri}}
        style={StyleSheet.absoluteFill} resizeMode={small ? "cover" : "contain"}
        onError={() => setError("Photo unavailable.")} />
      : <ActivityIndicator color={palette.green} />}
  </View>;
}

function DiagnosisCard({item, token}: {item: HistoryItem; token?: string}) {
  const confidence = item.prediction?.confidence ?? item.confidence;
  return <View style={[styles.card, styles.savedRow]}>
    {token && <SavedPhoto kind="thumb" id={item.id} token={token} />}
    <View style={{flex:1}}>
      <Text style={styles.cardTitle}>{diseaseText(item.disease) || diagnosisStatus(item.status)}</Text>
      <Text style={styles.bodyText}>{t(item.plant?.name) || t("No linked plant")} · {diagnosisStatus(item.status)}</Text>
      <Text style={styles.hint}>{item.created_at ? new Date(item.created_at).toLocaleString(locale()) : ""}
        {confidence != null ? ` · ${Math.round(confidence * 100)}%` : ""}</Text>
    </View>
    <Ionicons name="chevron-forward" color={palette.muted} size={17} />
  </View>;
}

function Field({
  label,
  value,
  onChangeText,
  secureTextEntry,
  passwordVisible = false,
  onTogglePassword,
  keyboardType,
  autoCapitalize = "sentences",
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  passwordVisible?: boolean;
  onTogglePassword?: () => void;
  keyboardType?: "default" | "email-address";
  autoCapitalize?: "none" | "sentences" | "words";
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={secureTextEntry ? styles.passwordInputWrap : undefined}>
        <TextInput
          accessibilityLabel={label}
          style={[
            styles.input,
            multiline && styles.multilineInput,
            secureTextEntry && styles.passwordInput,
          ]}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry && !passwordVisible}
          keyboardType={keyboardType ?? "default"}
          autoCapitalize={autoCapitalize}
          multiline={multiline}
          textAlignVertical={multiline ? "top" : "center"}
          placeholder={label}
          placeholderTextColor={palette.muted}
        />
        {secureTextEntry && onTogglePassword ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? t("Hide password") : t("Show password")}
            accessibilityState={{ selected: passwordVisible }}
            onPress={onTogglePassword}
            style={styles.passwordToggle}
          >
            <View style={[styles.passwordLeaf, !passwordVisible && styles.passwordLeafHidden]}>
              <View style={styles.passwordLeafVein} />
            </View>
            {!passwordVisible ? <View style={styles.passwordLeafSlash} /> : null}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function PrimaryButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.primaryButton, disabled && styles.buttonDisabled]}
    >
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.secondaryButton}>
      <Text style={styles.secondaryButtonText}>{label}</Text>
    </Pressable>
  );
}

type SelectOption = { label: string; value: string };

function SelectDropdown({
  label,
  value,
  placeholder,
  accessibilityLabel,
  options,
  onChange,
}: {
  label?: string;
  value: string;
  placeholder: string;
  accessibilityLabel: string;
  options: SelectOption[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selectedLabel = options.find((option) => option.value === value)?.label;

  return (
    <View style={styles.dropdown}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        style={[styles.dropdownTrigger, open && styles.dropdownTriggerOpen]}
      >
        <Text
          numberOfLines={1}
          style={[styles.dropdownValue, !selectedLabel && styles.dropdownPlaceholder]}
        >
          {selectedLabel || placeholder}
        </Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={18}
          color={palette.green}
        />
      </Pressable>
      {open ? (
        <View style={styles.dropdownOptions}>
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {options.map((option) => {
              const selected = option.value === value;
              return (
                <Pressable
                  key={option.value || "__empty"}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  style={[styles.dropdownOption, selected && styles.dropdownOptionSelected]}
                >
                  <Text
                    style={[
                      styles.dropdownOptionText,
                      selected && styles.dropdownOptionTextSelected,
                    ]}
                  >
                    {option.label}
                  </Text>
                  {selected ? (
                    <Ionicons name="checkmark" size={18} color={palette.green} />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <Text style={styles.sectionTitle}>{title}</Text>;
}

function StatCard({ label, value }: { label: string; value?: number }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statValue}>{value ?? "—"}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.bodyText}>{text}</Text>
    </View>
  );
}

function LoadingScreen({ label }: { label: string }) {
  return (
    <SafeAreaView style={[styles.safeArea, styles.loadingScreen]}>
      <ActivityIndicator size="large" color={palette.green} />
      <Text style={styles.bodyText}>{label}</Text>
    </SafeAreaView>
  );
}

function tabTitle(tab: Tab) {
  return tabs.find((item) => item.key === tab)?.label ?? t("Smart Plant Care");
}

function diagnosisStatus(status?: string) {
  const labels: Record<string, string> = {
    diagnosed: "Disease detected",
    disease_detected: "Disease detected",
    healthy: "Healthy",
    uncertain: "Uncertain",
    unsupported_crop: "Unsupported crop",
    unknown_disease: "Unknown disease",
    poor_image_quality: "Poor image quality",
  };
  return status ? t(labels[status] ?? status) : t("No diagnosis");
}

function errorMessage(reason: unknown) {
  if (reason instanceof ApiError) return reason.message;
  if (reason instanceof Error) return reason.message;
  return "An error occurred. Please try again.";
}

const palette = {
  green: "#23654f",
  greenDark: "#14532d",
  greenLight: "#e4f2eb",
  background: "#f5f8f6",
  surface: "#ffffff",
  text: "#17251b",
  muted: "#64746a",
  border: "#dce7dc",
  danger: "#b42318",
};

const styles = StyleSheet.create({
  dropdown: { marginBottom: 12 },
  dropdownTrigger: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 13,
    backgroundColor: palette.surface,
  },
  dropdownTriggerOpen: {
    borderColor: palette.green,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
  },
  dropdownValue: { flex: 1, color: palette.text, fontSize: 14, fontWeight: "600" },
  dropdownPlaceholder: { color: palette.muted, fontWeight: "500" },
  dropdownOptions: {
    maxHeight: 230,
    marginTop: 4,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    backgroundColor: palette.surface,
  },
  dropdownOption: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#edf2ed",
  },
  dropdownOptionSelected: { backgroundColor: "#f0f8f1" },
  dropdownOptionText: { flex: 1, color: palette.text, fontSize: 13 },
  dropdownOptionTextSelected: { color: palette.green, fontWeight: "800" },
  thumb: { width:60, height:60, backgroundColor:palette.background, borderRadius:12, overflow:"hidden", alignItems:"center", justifyContent:"center" },
  original: { width:"100%", height:246, backgroundColor:palette.background, borderRadius:14, marginBottom:14, overflow:"hidden", alignItems:"center", justifyContent:"center" },
  savedRow: {flexDirection:"row", alignItems:"center", gap:12},
  safeArea: { flex: 1, backgroundColor: palette.background },
  loadingScreen: { alignItems: "center", justifyContent: "center", padding: 24 },
  languageSwitch: {flexDirection:"row", backgroundColor:palette.greenLight, padding:3,borderRadius:12, marginRight:4},
  languageButton: {minWidth:38,minHeight:36, borderRadius:10,alignItems:"center",justifyContent:"center"},
  appHeader: {
    minHeight: 72,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  notificationHeaderWrap: { marginLeft: "auto", marginRight: 4 },
  notificationHeaderButton: {
    position: "relative",
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    backgroundColor: "#effaf2",
  },
  notificationHeaderButtonSelected: { backgroundColor: "#e4f2eb" },
  notificationCount: {
    position: "absolute",
    top: -4,
    right: -5,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: palette.surface,
    borderRadius: 99,
    backgroundColor: "#e34b4b",
  },
  notificationCountText: { color: "#ffffff", fontSize: 10, fontWeight: "800" },
  notificationsOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 66,
    zIndex: 12,
  },
  notificationPopover: {
    position: "absolute",
    top: 78,
    left: 12,
    right: 12,
    maxHeight: "78%",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#e3ece5",
    borderRadius: 18,
    backgroundColor: palette.surface,
    shadowColor: "#14321e",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 10,
  },
  notificationPopoverHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 12,
  },
  notificationPopoverTitle: { color: "#173b2a", fontSize: 19, fontWeight: "800" },
  notificationPopoverCount: { color: "#15803d", fontSize: 12, fontWeight: "800" },
  notificationFeedback: {
    padding: 20,
    color: palette.muted,
    fontSize: 13,
    textAlign: "center",
  },
  notificationFeedbackError: {
    paddingHorizontal: 18,
    paddingBottom: 8,
    color: palette.danger,
    fontSize: 12,
  },
  notificationList: { maxHeight: 300, paddingHorizontal: 8 },
  notificationPreview: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 12,
  },
  notificationPreviewUnread: { backgroundColor: "#f2faf4" },
  notificationPreviewIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
    borderRadius: 18,
    backgroundColor: "#e4f5e9",
  },
  notificationPreviewCopy: { flex: 1, minWidth: 0 },
  notificationPreviewTitle: { color: "#334155", fontSize: 13, fontWeight: "800" },
  notificationPreviewMessage: { color: "#64748b", fontSize: 12, marginTop: 3 },
  notificationPreviewDate: { color: "#94a3b8", fontSize: 10, marginTop: 3 },
  notificationUnreadDot: {
    width: 8,
    height: 8,
    marginLeft: 8,
    borderRadius: 4,
    backgroundColor: "#16803c",
  },
  notificationAllButton: {
    marginHorizontal: 10,
    marginTop: 4,
    marginBottom: 10,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#f3f8f4",
    alignItems: "center",
  },
  notificationAllButtonText: { color: "#23654f", fontSize: 13, fontWeight: "800" },
  brand: {
    color: palette.green,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.3,
  },
  headerTitle: { color: palette.text, fontSize: 19, fontWeight: "700", marginTop: 4 },
  refreshButton: { padding: 10 },
  refreshText: { color: palette.green, fontWeight: "700" },
  content: { flex: 1 },
  contentContainer: { padding: 20, paddingBottom: 32 },
  tabBar: {
    height: 66,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 6,
    backgroundColor: palette.surface,
    borderTopColor: palette.border,
    borderTopWidth: 1,
  },
  menuOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 66,
    zIndex: 10,
    backgroundColor: "rgba(22, 38, 28, 0.12)",
  },
  moreMenu: {
    position: "absolute",
    right: 12,
    bottom: 12,
    width: "82%",
    maxWidth: 320,
    padding: 14,
    borderRadius: 18,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    shadowColor: "#183524",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 8,
  },
  moreMenuTitle: {
    color: palette.text,
    fontSize: 17,
    fontWeight: "800",
    marginBottom: 8,
  },
  moreMenuList: { maxHeight: 420 },
  moreMenuItem: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 11,
    borderRadius: 12,
  },
  moreMenuItemSelected: { backgroundColor: "#e8f4eb" },
  moreMenuItemText: {
    color: palette.text,
    fontSize: 14,
    fontWeight: "600",
    marginLeft: 12,
  },
  moreMenuItemTextSelected: { color: palette.green, fontWeight: "800" },
  tabItem: {
    flex: 1,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 2,
    borderRadius: 26,
  },
  tabItemSelected: { backgroundColor: "#e8f4eb" },
  bannerError: { backgroundColor: "#fff1f0", padding: 12 },
  bannerErrorText: { color: palette.danger, fontSize: 13 },
  authContainer: { flex: 1, justifyContent: "center" },
  authContent: { padding: 24, justifyContent: "center", flexGrow: 1 },
  authMark: { fontSize: 46, marginBottom: 10 },
  authTitle: { color: palette.text, fontWeight: "800", fontSize: 30, marginTop: 12 },
  authSwitch: { paddingVertical: 18, alignItems: "center" },
  linkText: { color: palette.green, fontWeight: "700" },
  eyebrow: {
    color: palette.green,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.1,
    marginBottom: 6,
  },
  screenTitle: { color: palette.text, fontSize: 26, fontWeight: "800", marginBottom: 8 },
  bodyText: { color: palette.muted, fontSize: 14, lineHeight: 21, marginBottom: 12 },
  hint: { color: palette.muted, fontSize: 12, marginTop: 3, marginBottom: 8 },
  field: { marginBottom: 14 },
  fieldLabel: { color: palette.text, fontSize: 13, fontWeight: "700", marginBottom: 7 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    backgroundColor: palette.surface,
    color: palette.text,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  passwordInputWrap: { position: "relative", justifyContent: "center" },
  passwordInput: { paddingRight: 54 },
  passwordToggle: {
    position: "absolute",
    right: 7,
    top: 5,
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  passwordLeaf: {
    width: 18,
    height: 12,
    borderTopLeftRadius: 12,
    borderBottomRightRadius: 12,
    backgroundColor: "#16803c",
    transform: [{ rotate: "-38deg" }],
  },
  passwordLeafHidden: { backgroundColor: "#9aa5a0" },
  passwordLeafVein: {
    position: "absolute",
    left: 3,
    right: 3,
    top: 5,
    height: 1,
    backgroundColor: "#ffffff",
    transform: [{ rotate: "-12deg" }],
  },
  passwordLeafSlash: {
    position: "absolute",
    width: 25,
    height: 2,
    borderRadius: 1,
    backgroundColor: "#87918c",
    transform: [{ rotate: "-48deg" }],
  },
  multilineInput: { minHeight: 90, paddingTop: 12 },
  primaryButton: {
    backgroundColor: palette.green,
    minHeight: 48,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    marginVertical: 8,
  },
  primaryButtonText: { color: "#ffffff", fontWeight: "800", fontSize: 15 },
  buttonDisabled: { opacity: 0.55 },
  secondaryButton: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: palette.green,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    marginVertical: 5,
  },
  secondaryButtonText: { color: palette.green, fontWeight: "700" },
  statGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 18 },
  statCard: {
    width: "48%",
    minHeight: 95,
    padding: 14,
    marginRight: "2%",
    marginBottom: 10,
    borderRadius: 14,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  statValue: { color: palette.green, fontSize: 24, fontWeight: "800" },
  statLabel: { color: palette.muted, fontSize: 12, marginTop: 5 },
  sectionTitle: {
    color: palette.text,
    fontSize: 16,
    fontWeight: "800",
    marginTop: 18,
    marginBottom: 10,
  },
  card: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 15,
    padding: 16,
    marginTop: 10,
  },
  plantsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 8,
  },
  addPlantButton: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: palette.green,
  },
  addPlantButtonText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  plantCard: { gap: 12, borderRadius: 18, padding: 17 },
  plantCardHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  plantCardPhoto: {
    width: 58,
    height: 58,
    borderRadius: 14,
    backgroundColor: palette.greenLight,
  },
  plantCardIcon: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: palette.greenLight,
  },
  plantCardDetails: { flex: 1, minWidth: 0 },
  plantCardSpecies: { color: palette.green, fontSize: 12, fontWeight: "700" },
  plantCardMeta: {
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  plantCardMetaLabel: { color: palette.muted, fontSize: 11, fontWeight: "700" },
  plantCardMetaValue: { color: palette.text, fontSize: 13, lineHeight: 19, marginTop: 3 },
  plantHealthSummary: {
    gap: 9,
    padding: 12,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 14,
    backgroundColor: "#f8fbf8",
  },
  plantHealthHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  diagnosePlantButton: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 99,
    backgroundColor: palette.greenLight,
  },
  diagnosePlantButtonText: { color: palette.green, fontSize: 11, fontWeight: "800" },
  plantDiagnosisInfo: { gap: 4 },
  plantDiagnosisName: { color: palette.text, fontSize: 14, fontWeight: "800" },
  plantDiagnosisMeta: { color: palette.muted, fontSize: 11, lineHeight: 16 },
  plantHistoryLink: { alignSelf: "flex-start", marginTop: 2 },
  plantHistoryLinkText: { color: palette.green, fontSize: 12, fontWeight: "800" },
  plantActions: { flexDirection: "row", gap: 8 },
  plantModalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(20, 35, 25, 0.48)",
  },
  plantModalKeyboard: { justifyContent: "flex-end", flex: 1 },
  plantModal: {
    maxHeight: "92%",
    paddingTop: 18,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: palette.surface,
  },
  plantModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  plantModalTitle: { color: palette.text, fontSize: 19, fontWeight: "800" },
  plantModalContent: { padding: 20, paddingBottom: 32 },
  plantPhotoPreview: {
    width: "100%",
    aspectRatio: 16 / 10,
    borderRadius: 14,
    backgroundColor: "#edf5ef",
    marginBottom: 10,
  },
  plantPhotoPlaceholder: { alignItems: "center", justifyContent: "center", gap: 8 },
  plantPhotoPlaceholderText: { color: palette.muted, fontSize: 12 },
  plantModalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  librarySummary: { flexDirection: "row", gap: 10, marginVertical: 10 },
  librarySummaryCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 11,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 14,
    backgroundColor: palette.surface,
  },
  librarySummaryIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: palette.greenLight,
  },
  librarySpeciesIcon: { backgroundColor: "#f0e9ff" },
  librarySummaryValue: { color: palette.greenDark, fontSize: 18, fontWeight: "800" },
  librarySummaryLabel: { color: palette.muted, fontSize: 10, marginTop: 2 },
  diseaseCard: { gap: 9, padding: 14, borderRadius: 17 },
  diseaseSample: {
    width: "100%",
    aspectRatio: 16 / 10,
    borderRadius: 12,
    backgroundColor: "#edf5ef",
  },
  diseaseSamplePlaceholder: { alignItems: "center", justifyContent: "center", gap: 8 },
  diseaseSamplePlaceholderText: { color: palette.muted, fontSize: 12 },
  diseasePlantLabel: {
    color: palette.green,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  diseaseTitle: { color: palette.text, fontSize: 17, fontWeight: "800" },
  diseaseSymptoms: { color: palette.muted, fontSize: 13, lineHeight: 19 },
  diseaseGuidanceToggle: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 2,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  diseaseGuidanceToggleText: { color: palette.greenDark, fontSize: 13, fontWeight: "800" },
  diseaseGuidance: { gap: 10, paddingTop: 4 },
  diseaseGuidanceRow: { gap: 3 },
  diseaseGuidanceLabel: { color: palette.text, fontSize: 12, fontWeight: "800" },
  diseaseGuidanceText: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  profileScreen: { gap: 12 },
  profileHero: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    backgroundColor: "#eff8f0",
  },
  profileAvatar: {
    width: 50,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: palette.greenLight,
  },
  profileAvatarText: { color: palette.green, fontSize: 20, fontWeight: "800" },
  profileHeroCopy: { flex: 1, minWidth: 120 },
  profileHeroName: { color: palette.text, fontSize: 17, fontWeight: "800" },
  profileHeroEmail: { color: palette.muted, fontSize: 12, marginTop: 3 },
  profileRoleBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: palette.surface,
  },
  profileRoleText: { color: palette.green, fontSize: 10, fontWeight: "800" },
  profilePanel: { padding: 16, borderRadius: 18 },
  profileSectionHeading: { flexDirection: "row", alignItems: "center", gap: 11, marginBottom: 14 },
  profileSectionIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: palette.greenLight,
  },
  profileSectionCopy: { flex: 1 },
  profileSectionSubtitle: { color: palette.muted, fontSize: 11, lineHeight: 16, marginTop: 2 },
  profileEmailField: {
    minHeight: 48,
    marginTop: -7,
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    backgroundColor: "#f3f6f3",
    color: palette.muted,
    fontSize: 14,
  },
  profilePasswordHeading: {
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  profileKeyIcon: { backgroundColor: "#f0e9ff" },
  historyFilter: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: palette.greenLight,
  },
  historyFilterText: { color: palette.green, fontSize: 11, fontWeight: "700" },
  careHero: {
    backgroundColor: "#eff8f0",
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
  },
  careHeroIcon: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 21,
    backgroundColor: palette.greenLight,
    marginBottom: 12,
  },
  careHeroEmoji: { fontSize: 22 },
  careHeroTitle: { color: palette.text, fontSize: 23, fontWeight: "800", marginBottom: 6 },
  careStats: { flexDirection: "row", gap: 9, marginTop: 4 },
  careStat: {
    flex: 1,
    padding: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  careStatValue: { color: palette.green, fontSize: 20, fontWeight: "800" },
  careStatLabel: { color: palette.muted, fontSize: 11, marginTop: 3 },
  careFormCard: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 17,
    padding: 16,
    marginBottom: 14,
  },
  careFormHeading: { flexDirection: "row", alignItems: "center", marginBottom: 18 },
  careFormIcon: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: palette.greenLight,
    marginRight: 12,
  },
  careReminderIcon: { backgroundColor: "#f0e9ff" },
  careFormHeadingCopy: { flex: 1 },
  careFormTitle: { color: palette.text, fontSize: 17, fontWeight: "800" },
  careFormSubtitle: { color: palette.muted, fontSize: 12, marginTop: 3 },
  carePlantPicker: { marginBottom: 10 },
  careInputHint: { color: palette.muted, fontSize: 11, marginTop: -8, marginBottom: 10 },
  careSectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
    marginBottom: 3,
  },
  careSectionTitle: { color: palette.text, fontSize: 19, fontWeight: "800" },
  careCount: {
    minWidth: 30,
    height: 30,
    overflow: "hidden",
    textAlign: "center",
    textAlignVertical: "center",
    borderRadius: 15,
    backgroundColor: palette.greenLight,
    color: palette.green,
    fontSize: 13,
    fontWeight: "800",
    paddingHorizontal: 8,
  },
  cardTitle: { color: palette.text, fontSize: 16, fontWeight: "800", marginBottom: 5 },
  careLogCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 16,
    padding: 14,
    marginTop: 10,
  },
  careLogIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
    borderRadius: 13,
    backgroundColor: palette.greenLight,
  },
  careLogLeaf: { fontSize: 19 },
  careLogContent: { flex: 1, minWidth: 0 },
  careLogHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  careLogDate: { color: palette.muted, fontSize: 11 },
  careLogNote: { color: palette.muted, fontSize: 13, lineHeight: 19, marginBottom: 4 },
  careLogTime: { color: palette.green, fontSize: 11, fontWeight: "700", marginBottom: 6 },
  careReminderCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 16,
    padding: 14,
    marginTop: 10,
  },
  careReminderCompleted: { opacity: 0.72 },
  careReminderCardIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
    borderRadius: 12,
    backgroundColor: "#f0e9ff",
  },
  careReminderCardEmoji: { color: "#7042a6", fontSize: 20, fontWeight: "700" },
  careReminderCardContent: { flex: 1, minWidth: 0 },
  careReminderBadge: {
    overflow: "hidden",
    borderRadius: 10,
    backgroundColor: "#fff4df",
    color: "#9a6700",
    fontSize: 10,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  careReminderBadgeDone: { backgroundColor: "#edf2ee", color: palette.muted },
  careReminderActions: { flexDirection: "row", flexWrap: "wrap", marginTop: 3 },
  listText: { color: palette.text, fontSize: 13, marginTop: 7 },
  emptyState: {
    backgroundColor: palette.surface,
    padding: 20,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.border,
    marginVertical: 10,
  },
  row: { flexDirection: "row", justifyContent: "space-between", marginVertical: 8 },
  preview: {
    height: 240,
    width: "100%",
    borderRadius: 15,
    backgroundColor: palette.greenLight,
    marginVertical: 10,
  },
  errorText: {
    color: palette.danger,
    backgroundColor: "#fff1f0",
    padding: 10,
    borderRadius: 9,
    marginVertical: 8,
    fontSize: 13,
  },
  successText: { color: palette.green, fontSize: 13, marginVertical: 8 },
  resultCard: {
    borderWidth: 1,
    borderColor: palette.green,
    borderRadius: 15,
    padding: 16,
    marginTop: 18,
    backgroundColor: palette.surface,
  },
  resultTitle: { color: palette.text, fontSize: 20, fontWeight: "800", marginBottom: 8 },
  disclaimer: { color: palette.muted, fontSize: 11, lineHeight: 17, marginTop: 14 },
  diagnosisModalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(20, 35, 25, 0.48)",
  },
  diagnosisModal: {
    maxHeight: "86%",
    backgroundColor: palette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 20,
  },
  diagnosisModalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  diagnosisModalHeadingCopy: { flex: 1, paddingRight: 12 },
  diagnosisModalTitle: { color: palette.text, fontSize: 21, fontWeight: "800", marginTop: 4 },
  diagnosisModalClose: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 19,
    backgroundColor: palette.greenLight,
  },
  diagnosisModalContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 30 },
  diagnosisConfidence: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 14,
    marginTop: 8,
    borderRadius: 12,
    backgroundColor: "#eff8f0",
  },
  diagnosisConfidenceLabel: { color: palette.text, fontWeight: "700" },
  diagnosisConfidenceValue: { color: palette.green, fontSize: 18, fontWeight: "800" },
  diagnosisPredictionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  diagnosisPredictionName: { flex: 1, color: palette.text, fontSize: 13 },
  diagnosisPredictionConfidence: { color: palette.green, fontWeight: "800" },
});
