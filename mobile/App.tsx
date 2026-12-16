import * as ImagePicker from "expo-image-picker";
import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import {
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
  diagnoseImage,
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
  | "qa"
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
  { key: "qa", label: "Help", icon: "chatbubble-ellipses-outline", activeIcon: "chatbubble-ellipses" },
  { key: "diseases", label: "Diseases", icon: "medkit-outline", activeIcon: "medkit" },
  { key: "profile", label: "Profile", icon: "person-outline", activeIcon: "person" },
];
const primaryTabKeys = new Set<Tab>(["plants", "history", "home", "care"]);
const primaryTabs = tabs.filter((item) => primaryTabKeys.has(item.key));

export default function App() {
  const [token, setToken] = useState("");
  const [user, setUser] = useState<ApiUser | null>(null);
  const [tab, setTab] = useState<Tab>("home");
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
      ? [...tabs, { key: "admin" as const, label: "Admin", icon: "shield-checkmark-outline", activeIcon: "shield-checkmark" } satisfies TabItem]
      : tabs;
  const unreadNotificationCount = notifications.filter((item) => !item.is_read).length;

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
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

  useEffect(() => {
    if (token) void loadWorkspace(token);
  }, [token]);

  async function loadWorkspace(sessionToken: string) {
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
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        setToken("");
        setUser(null);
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
    return <LoadingScreen label="Checking your session..." />;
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
        <View>
          <Text style={styles.brand}>SMART PLANT CARE</Text>
          <Text style={styles.headerTitle}>{tabTitle(tab)}</Text>
        </View>
        <View style={styles.notificationHeaderWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Notifications"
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
          style={styles.refreshButton}
        >
          <Text style={styles.refreshText}>Refresh</Text>
        </Pressable>
      </View>
      {error ? (
        <Pressable style={styles.bannerError} onPress={() => setError("")}>
          <Text style={styles.bannerErrorText}>{error}</Text>
        </Pressable>
      ) : null}
      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
      >
        {tab === "home" && (
          <HomeScreen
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
            onSaved={() => void loadWorkspace(token)}
          />
        )}
        {tab === "history" && <HistoryScreen token={token} history={history} loading={loading} />}
        {tab === "plants" && (
          <PlantsScreen
            token={token}
            plants={plants}
            species={species}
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
        {tab === "qa" && <QuestionScreen />}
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
            accessibilityLabel="Close notifications"
            style={StyleSheet.absoluteFill}
            onPress={() => setNotificationsOpen(false)}
          />
          <View style={styles.notificationPopover}>
            <View style={styles.notificationPopoverHeading}>
              <Text style={styles.notificationPopoverTitle}>Notifications</Text>
              <Text style={styles.notificationPopoverCount}>
                {unreadNotificationCount
                  ? `${unreadNotificationCount} new`
                  : "You're all caught up"}
              </Text>
            </View>
            {notificationError ? (
              <Text style={styles.notificationFeedbackError}>{notificationError}</Text>
            ) : null}
            {notificationsLoading ? (
              <Text style={styles.notificationFeedback}>Loading notifications...</Text>
            ) : notifications.length ? (
              <ScrollView
                style={styles.notificationList}
                showsVerticalScrollIndicator={false}
              >
                {notifications.slice(0, 6).map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title || "Plant care reminder"}${item.is_read ? "" : ", unread"}`}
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
                        {item.title || "Plant care reminder"}
                      </Text>
                      <Text numberOfLines={1} style={styles.notificationPreviewMessage}>
                        {item.message || item.body || ""}
                      </Text>
                      <Text style={styles.notificationPreviewDate}>
                        {item.created_at
                          ? new Date(item.created_at).toLocaleString("en-US")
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
                  ? "Unable to load notifications."
                  : "You don't have any notifications yet."}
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
              <Text style={styles.notificationAllButtonText}>View all notifications</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {menuOpen ? (
        <View style={styles.menuOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            style={StyleSheet.absoluteFill}
            onPress={() => setMenuOpen(false)}
          />
          <View style={styles.moreMenu}>
            <Text style={styles.moreMenuTitle}>More</Text>
            <ScrollView
              style={styles.moreMenuList}
              showsVerticalScrollIndicator={false}
            >
              {visibleTabs.filter((item) => !primaryTabKeys.has(item.key)).map((item) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected: tab === item.key }}
                  onPress={() => {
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
                    {item.label}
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
            accessibilityLabel={item.label}
            accessibilityHint={`Open ${item.label}`}
            accessibilityState={{ selected: tab === item.key }}
            onPress={() => {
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
          accessibilityLabel="More options"
          accessibilityHint="Open additional pages"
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
          <Text style={styles.authMark}>🌱</Text>
          <Text style={styles.brand}>SMART PLANT CARE AI</Text>
          <Text style={styles.authTitle}>
            {register ? "Create your account" : "Smart plant care"}
          </Text>
          <Text style={styles.bodyText}>
            Log in to track your plants and analyze leaf photos with AI.
          </Text>
          {register ? (
            <Field
              label="Full name"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
            />
          ) : null}
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            passwordVisible={passwordVisible}
            onTogglePassword={() => setPasswordVisible((visible) => !visible)}
          />
          {register ? (
            <Text style={styles.hint}>Use at least 8 characters.</Text>
          ) : null}
          {localError || error ? (
            <Text style={styles.errorText}>{localError || error}</Text>
          ) : null}
          <PrimaryButton
            label={busy ? "Please wait..." : register ? "Create account" : "Log in"}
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
              {register ? "Already have an account? Log in" : "New here? Create an account"}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function HomeScreen({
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
  onDiagnose: () => void;
}) {
  return (
    <View>
      <Text style={styles.eyebrow}>WELCOME</Text>
      <Text style={styles.screenTitle}>{user.name}</Text>
      <Text style={styles.bodyText}>
        Monitor plant health and keep a record of every check.
      </Text>
      <PrimaryButton label="Take a photo to diagnose" onPress={onDiagnose} />
      {loading ? <ActivityIndicator color={palette.green} /> : null}
      <View style={styles.statGrid}>
        <StatCard label="Plants tracked" value={dashboard?.total_plants} />
        <StatCard label="Diagnoses" value={dashboard?.total_predictions} />
        <StatCard label="Healthy" value={dashboard?.healthy_plants} />
        <StatCard label="Possible disease" value={dashboard?.diseased_plants} />
      </View>
      <SectionTitle title="Recent diagnoses" />
      {history.slice(0, 3).map((item) => (
        <DiagnosisCard key={item.id} item={item} />
      ))}
      {!history.length && !loading ? (
        <EmptyState text="No diagnoses yet. Take your first leaf photo to get started." />
      ) : null}
    </View>
  );
}

function DiagnosisScreen({
  token,
  plants,
  species,
  onSaved,
}: {
  token: string;
  plants: ApiPlant[];
  species: ApiPlantSpecies[];
  onSaved: () => void;
}) {
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [selectedSpecies, setSelectedSpecies] = useState("");
  const [selectedPlant, setSelectedPlant] = useState("");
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
      <Text style={styles.eyebrow}>AI DISEASE DETECTION</Text>
      <Text style={styles.screenTitle}>Leaf analysis</Text>
      <Text style={styles.bodyText}>
        Take a clear photo of the affected area. JPG, PNG, or WEBP files up to 10 MB are supported.
      </Text>
      <View style={styles.row}>
        <SecondaryButton label="Open camera" onPress={() => void choosePhoto(true)} />
        <SecondaryButton label="Choose photo" onPress={() => void choosePhoto(false)} />
      </View>
      {photo ? (
        <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="cover" />
      ) : (
        <EmptyState text="No leaf photo selected." />
      )}
      <SectionTitle title="Expected plant species (optional)" />
      <View style={styles.choiceList}>
        <Choice
          label="Let AI identify it"
          selected={!selectedSpecies}
          onPress={() => setSelectedSpecies("")}
        />
        {species.map((item) => (
          <Choice
            key={item.id}
            label={item.name}
            selected={selectedSpecies === item.id}
            onPress={() => setSelectedSpecies(item.id)}
          />
        ))}
      </View>
      {plants.length ? (
        <>
          <SectionTitle title="Link to a tracked plant (optional)" />
          <View style={styles.choiceList}>
            <Choice
              label="Don't link a plant"
              selected={!selectedPlant}
              onPress={() => setSelectedPlant("")}
            />
            {plants.map((plant) => (
              <Choice
                key={plant.id}
                label={`${plant.name} · ${plant.species}`}
                selected={selectedPlant === plant.id}
                onPress={() => {
                  setSelectedPlant(plant.id);
                  setSelectedSpecies(plant.species);
                }}
              />
            ))}
          </View>
        </>
      ) : null}
      <Field
        label="Notes (optional)"
        value={note}
        onChangeText={setNote}
        multiline
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <PrimaryButton
        label={busy ? "Analyzing..." : "Analyze with AI"}
        onPress={() => void submit()}
        disabled={!photo || busy}
      />
      {result ? <DiagnosisResult result={result} /> : null}
      <Text style={styles.disclaimer}>
        AI results are for guidance only. Blurry photos or unsupported plants may
        not produce a diagnosis.
      </Text>
    </View>
  );
}

function DiagnosisResult({ result }: { result: ApiDiagnosis }) {
  const confidence = result.prediction?.confidence ?? result.confidence;
  return (
    <View style={styles.resultCard}>
      <Text style={styles.eyebrow}>RESULT</Text>
      <Text style={styles.resultTitle}>
        {result.disease?.name || result.disease?.name_vi || diagnosisStatus(result.status)}
      </Text>
      <Text style={styles.bodyText}>
        Status: {diagnosisStatus(result.status)} · Confidence{" "}
        {Math.round((confidence ?? 0) * 100)}%
      </Text>
      {result.message ? <Text style={styles.bodyText}>{result.message}</Text> : null}
      {result.prediction?.top_predictions?.map((prediction, index) => (
        <Text key={`${prediction.class}-${index}`} style={styles.listText}>
          {index + 1}. {prediction.class} —{" "}
          {Math.round(prediction.confidence * 100)}%
        </Text>
      ))}
      {result.recommendation ? (
        <>
          <SectionTitle title="Recommendations" />
          <Text style={styles.bodyText}>{result.recommendation}</Text>
        </>
      ) : null}
    </View>
  );
}

function HistoryScreen({
  token,
  history,
  loading,
}: {
  token: string;
  history: HistoryItem[];
  loading: boolean;
}) {
  const [selected, setSelected] = useState<HistoryItem | null>(null);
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

  return (
    <View>
      <Text style={styles.screenTitle}>Diagnosis history</Text>
      <Text style={styles.hint}>Tap a result to review its saved prediction and care guidance.</Text>
      {loading ? <ActivityIndicator color={palette.green} /> : null}
      {history.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`View saved diagnosis for ${item.plant?.name || item.plant?.name_vi || "plant"}`}
          onPress={() => setSelected(item)}
        >
          <DiagnosisCard item={item} />
        </Pressable>
      ))}
      {!history.length && !loading ? (
        <EmptyState text="Your diagnoses will appear here." />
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
                <Text style={styles.eyebrow}>SAVED DIAGNOSIS</Text>
                <Text style={styles.diagnosisModalTitle}>
                  {detail?.disease?.name || detail?.disease?.name_vi || (detail ? diagnosisStatus(detail.status) : "Diagnosis details")}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close diagnosis details"
                onPress={() => setSelected(null)}
                style={styles.diagnosisModalClose}
              >
                <Ionicons name="close" size={22} color={palette.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.diagnosisModalContent}>
              {detailLoading ? <ActivityIndicator color={palette.green} /> : null}
              {detailError ? <Text style={styles.errorText}>{detailError}</Text> : null}
              {detail ? (
                <>
                  <Text style={styles.bodyText}>
                    {detail.plant?.name || detail.plant?.name_vi || "No linked plant"}
                    {" · "}
                    {diagnosisStatus(detail.status)}
                  </Text>
                  <Text style={styles.hint}>
                    {detail.created_at ? new Date(detail.created_at).toLocaleString("en-US") : ""}
                  </Text>
                  <View style={styles.diagnosisConfidence}>
                    <Text style={styles.diagnosisConfidenceLabel}>Confidence</Text>
                    <Text style={styles.diagnosisConfidenceValue}>
                      {Math.round((detail.prediction?.confidence ?? detail.confidence ?? 0) * 100)}%
                    </Text>
                  </View>
                  {detail.prediction?.top_predictions?.length ? (
                    <>
                      <Text style={styles.sectionTitle}>Other possible results</Text>
                      {detail.prediction.top_predictions.map((prediction, index) => (
                        <View key={`${prediction.class}-${index}`} style={styles.diagnosisPredictionRow}>
                          <Text style={styles.diagnosisPredictionName}>
                            {prediction.class.replaceAll("_", " ")}
                          </Text>
                          <Text style={styles.diagnosisPredictionConfidence}>
                            {Math.round(prediction.confidence * 100)}%
                          </Text>
                        </View>
                      ))}
                    </>
                  ) : null}
                  {detail.recommendation ? (
                    <>
                      <Text style={styles.sectionTitle}>Care guidance</Text>
                      <Text style={styles.bodyText}>{detail.recommendation}</Text>
                    </>
                  ) : null}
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
  onChanged,
}: {
  token: string;
  plants: ApiPlant[];
  species: ApiPlantSpecies[];
  onChanged: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [selectedSpecies, setSelectedSpecies] = useState("");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function createPlant() {
    if (!name.trim() || !selectedSpecies) {
      setError("Enter a plant name and choose a species.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await apiRequest<ApiPlant>("/api/v1/my-plants", token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          species: selectedSpecies,
          location: location.trim() || null,
        }),
      });
      setName("");
      setLocation("");
      setSelectedSpecies("");
      setAdding(false);
      onChanged();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function deletePlant(plant: ApiPlant) {
    Alert.alert("Delete plant?", `Are you sure you want to delete "${plant.name}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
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
      <Text style={styles.screenTitle}>My plants</Text>
      <PrimaryButton
        label={adding ? "Close form" : "Add plant"}
        onPress={() => setAdding(!adding)}
      />
      {adding ? (
        <View style={styles.card}>
          <Field label="Plant name" value={name} onChangeText={setName} />
          <Field label="Location (optional)" value={location} onChangeText={setLocation} />
          <SectionTitle title="Choose a species" />
          <View style={styles.choiceList}>
            {species.map((item) => (
              <Choice
                key={item.id}
                label={item.name}
                selected={selectedSpecies === item.id}
                onPress={() => setSelectedSpecies(item.id)}
              />
            ))}
          </View>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <PrimaryButton
            label={busy ? "Saving..." : "Save plant"}
            disabled={busy}
            onPress={() => void createPlant()}
          />
        </View>
      ) : null}
      {plants.map((plant) => (
        <View key={plant.id} style={styles.card}>
          <Text style={styles.cardTitle}>{plant.name}</Text>
          <Text style={styles.bodyText}>{plant.species}</Text>
          {plant.location ? <Text style={styles.hint}>{plant.location}</Text> : null}
          <SecondaryButton label="Delete plant" onPress={() => deletePlant(plant)} />
        </View>
      ))}
      {!plants.length && !adding ? <EmptyState text="You aren't tracking any plants yet." /> : null}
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
  const filtered = diseases.filter((disease) =>
    `${disease.name_vi ?? ""} ${disease.name ?? ""} ${disease.plant?.name ?? ""}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <View>
      <Text style={styles.screenTitle}>Disease library</Text>
      <Field label="Search diseases or plants" value={search} onChangeText={setSearch} />
      {loading ? <ActivityIndicator color={palette.green} /> : null}
      {filtered.map((disease) => (
        <View key={disease.id ?? disease.code ?? disease.name} style={styles.card}>
          <Text style={styles.cardTitle}>
            {disease.name || disease.name_vi || disease.code}
          </Text>
          {disease.plant?.name ? (
            <Text style={styles.eyebrow}>{disease.plant.name}</Text>
          ) : null}
          {disease.symptoms ? (
            <Text style={styles.bodyText}>Symptoms: {disease.symptoms}</Text>
          ) : null}
          {disease.recommendation ? (
            <Text style={styles.bodyText}>Recommendations: {disease.recommendation}</Text>
          ) : null}
        </View>
      ))}
      {!filtered.length && !loading ? (
        <EmptyState text="No matching diseases found." />
      ) : null}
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
      setMessage("Profile updated.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>ACCOUNT</Text>
      <Field label="Full name" value={name} onChangeText={setName} />
      <Text style={styles.bodyText}>{user.email}</Text>
      <Text style={styles.hint}>Role: {user.role}</Text>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {message ? <Text style={styles.successText}>{message}</Text> : null}
      <PrimaryButton
        label={busy ? "Saving..." : "Save profile"}
        disabled={busy || !name.trim()}
        onPress={() => void saveProfile()}
      />
      <SectionTitle title="Change password" />
      <Field
        label="Current password"
        value={currentPassword}
        onChangeText={setCurrentPassword}
        secureTextEntry
      />
      <Field
        label="New password (at least 8 characters)"
        value={newPassword}
        onChangeText={setNewPassword}
        secureTextEntry
      />
      <PrimaryButton
        label="Update password"
        disabled={!currentPassword || newPassword.length < 8}
        onPress={() => {
          void apiRequest("/api/v1/auth/password", token, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              current_password: currentPassword,
              new_password: newPassword,
            }),
          })
            .then(() => {
              setCurrentPassword("");
              setNewPassword("");
              setMessage("Password updated.");
              setError("");
            })
            .catch((reason: unknown) => setError(errorMessage(reason)));
        }}
      />
      <PrimaryButton label="Log out" onPress={() => void onLogout()} />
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
  const [reminderKind, setReminderKind] = useState("Watering");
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
    if (!reminderKind.trim() || Number.isNaN(Date.parse(dueAt))) {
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
          kind: reminderKind.trim(),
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
        <Text style={styles.eyebrow}>HEALTHY PLANTS START WITH GOOD ROUTINES</Text>
        <Text style={styles.careHeroTitle}>Care schedule</Text>
        <Text style={styles.bodyText}>Keep completed activities in your log and future plans in your reminders.</Text>
        <View style={styles.careStats}>
          <View style={styles.careStat}><Text style={styles.careStatValue}>{careLogs.length}</Text><Text style={styles.careStatLabel}>Activities logged</Text></View>
          <View style={styles.careStat}><Text style={styles.careStatValue}>{reminders.filter((reminder) => !reminder.completed).length}</Text><Text style={styles.careStatLabel}>Tasks to do</Text></View>
        </View>
      </View>
      <View style={styles.careFormCard}>
        <View style={styles.careFormHeading}>
          <View style={styles.careFormIcon}><Ionicons name="checkmark-done-outline" size={23} color={palette.green} /></View>
          <View style={styles.careFormHeadingCopy}><Text style={styles.eyebrow}>ALREADY DONE</Text><Text style={styles.careFormTitle}>Log completed care</Text><Text style={styles.careFormSubtitle}>Record an activity you have already done. This does not schedule a reminder.</Text></View>
        </View>
        <Field label="Completed activity" value={kind} onChangeText={setKind} />
        {plants.length ? (
          <View style={styles.carePlantPicker}>
            <Text style={styles.fieldLabel}>Plant</Text>
            <View style={styles.choiceList}>
              <Choice label="All plants" selected={!selectedPlant} onPress={() => setSelectedPlant("")} />
              {plants.map((plant) => <Choice key={plant.id} label={plant.name} selected={selectedPlant === plant.id} onPress={() => setSelectedPlant(plant.id)} />)}
            </View>
          </View>
        ) : null}
        <Field label="Notes" value={note} onChangeText={setNote} multiline />
        <PrimaryButton label={busy ? "Saving..." : "Record activity"} disabled={busy} onPress={() => void createCareLog()} />
      </View>
      <View style={styles.careFormCard}>
        <View style={styles.careFormHeading}>
          <View style={[styles.careFormIcon, styles.careReminderIcon]}><Ionicons name="calendar-outline" size={22} color="#7042a6" /></View>
          <View style={styles.careFormHeadingCopy}><Text style={styles.eyebrow}>PLAN AHEAD</Text><Text style={styles.careFormTitle}>Schedule future care</Text><Text style={styles.careFormSubtitle}>Choose a task and a future time. It appears in Upcoming tasks until completed.</Text></View>
        </View>
        <Field label="Planned task" value={reminderKind} onChangeText={setReminderKind} />
        {plants.length ? (
          <View style={styles.carePlantPicker}>
            <Text style={styles.fieldLabel}>Plant</Text>
            <View style={styles.choiceList}>
              <Choice label="All plants" selected={!reminderPlant} onPress={() => setReminderPlant("")} />
              {plants.map((plant) => <Choice key={plant.id} label={plant.name} selected={reminderPlant === plant.id} onPress={() => setReminderPlant(plant.id)} />)}
            </View>
          </View>
        ) : null}
        <Field label="Reminder date and time (ISO 8601)" value={dueAt} onChangeText={setDueAt} />
        <Text style={styles.careInputHint}>Example: 2026-12-17T09:00:00.000Z</Text>
        <Field label="Notes (optional)" value={reminderNote} onChangeText={setReminderNote} multiline />
        <PrimaryButton label={busy ? "Saving..." : "Schedule reminder"} disabled={busy} onPress={() => void createReminder()} />
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <View style={styles.careSectionHeading}><View><Text style={styles.eyebrow}>COMPLETED</Text><Text style={styles.careSectionTitle}>Activity log</Text></View><Text style={styles.careCount}>{careLogs.length}</Text></View>
      {careLogs.length ? careLogs.map((log) => (
        <View key={log.id} style={styles.careLogCard}>
          <View style={styles.careLogIcon}><Text style={styles.careLogLeaf}>🌱</Text></View>
          <View style={styles.careLogContent}>
            <View style={styles.careLogHeading}>
              <Text style={styles.cardTitle}>{log.kind}</Text>
              <Text style={styles.careLogDate}>{new Date(log.occurred_at).toLocaleDateString("en-US")}</Text>
            </View>
            <Text style={styles.careLogNote}>{log.note || "No notes"}</Text>
            <Text style={styles.careLogTime}>{new Date(log.occurred_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</Text>
            <SecondaryButton label="Delete log" onPress={() => {
              void apiRequest(`/api/v1/care-logs/${encodeURIComponent(log.id)}`, token, { method: "DELETE" })
                .then(onChanged)
                .catch((reason: unknown) => setError(errorMessage(reason)));
            }} />
          </View>
        </View>
      )) : <EmptyState text="No care activities yet." />}
      <View style={styles.careSectionHeading}><View><Text style={styles.eyebrow}>SCHEDULED</Text><Text style={styles.careSectionTitle}>Upcoming tasks</Text></View><Text style={styles.careCount}>{reminders.filter((reminder) => !reminder.completed).length}</Text></View>
      {reminders.length ? reminders.map((reminder) => (
        <View key={reminder.id} style={[styles.careReminderCard, reminder.completed && styles.careReminderCompleted]}>
          <View style={styles.careReminderCardIcon}><Ionicons name="calendar-outline" size={20} color="#7042a6" /></View>
          <View style={styles.careReminderCardContent}>
            <View style={styles.careLogHeading}>
              <Text style={styles.cardTitle}>{reminder.kind}</Text>
              <Text style={[styles.careReminderBadge, reminder.completed && styles.careReminderBadgeDone]}>{reminder.completed ? "Completed" : "To do"}</Text>
            </View>
            <Text style={styles.careLogTime}>{new Date(reminder.due_at).toLocaleString("en-US")}</Text>
            {reminder.note ? <Text style={styles.careLogNote}>{reminder.note}</Text> : null}
            <View style={styles.careReminderActions}>
              <SecondaryButton
                label={reminder.completed ? "Mark as incomplete" : "Mark as complete"}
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
              <SecondaryButton label="Delete" onPress={() => {
                void apiRequest(`/api/v1/reminders/${encodeURIComponent(reminder.id)}`, token, { method: "DELETE" })
                  .then(onChanged)
                  .catch((reason: unknown) => setError(errorMessage(reason)));
              }} />
            </View>
          </View>
        </View>
      )) : <EmptyState text="No reminders yet." />}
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
      <Text style={styles.screenTitle}>Notifications</Text>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {notifications.map((item) => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.cardTitle}>{item.title || "Plant care reminder"}</Text>
          <Text style={styles.bodyText}>{item.message || item.body || ""}</Text>
          <Text style={styles.hint}>
            {item.created_at ? new Date(item.created_at).toLocaleString("en-US") : ""}
          </Text>
          {!item.is_read ? (
            <SecondaryButton
              label="Mark as read"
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
            <Text style={styles.hint}>Read</Text>
          )}
        </View>
      ))}
      {!notifications.length ? <EmptyState text="You don't have any notifications." /> : null}
    </View>
  );
}

function QuestionScreen() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask() {
    if (!question.trim()) return;
    setBusy(true);
    setError("");
    setAnswer("");
    try {
      const response = await apiRequest<{ answer: string }>("/api/v1/qa", "", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: question.trim() }),
      });
      setAnswer(response.answer);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <Text style={styles.screenTitle}>Plant care Q&A</Text>
      <Text style={styles.bodyText}>
        Ask a question in English to get plant care suggestions.
      </Text>
      <Field
        label="Your question"
        value={question}
        onChangeText={setQuestion}
        multiline
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <PrimaryButton
        label={busy ? "Finding an answer..." : "Ask question"}
        disabled={busy || !question.trim()}
        onPress={() => void ask()}
      />
      {answer ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Answer</Text>
          <Text style={styles.bodyText}>{answer}</Text>
        </View>
      ) : null}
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
      <Text style={styles.screenTitle}>Administration</Text>
      <SecondaryButton label="Refresh data" onPress={() => void loadAdmin()} />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <View style={styles.statGrid}>
        <StatCard label="Users" value={users.length} />
        <StatCard label="Diagnoses" value={scans.length} />
        <StatCard label="Model versions" value={models.length} />
        <StatCard label="Audit events" value={auditLogs.length} />
      </View>
      <SectionTitle title="Account management" />
      {users.map((account) => (
        <View key={account.id} style={styles.card}>
          <Text style={styles.cardTitle}>{account.name}</Text>
          <Text style={styles.bodyText}>{account.email}</Text>
          <Text style={styles.hint}>
            {account.role} · {account.is_active ? "Active" : "Locked"}
          </Text>
          {account.role !== "ADMIN" ? (
            <SecondaryButton
              label={account.is_active ? "Lock account" : "Unlock account"}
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

function DiagnosisCard({ item }: { item: HistoryItem }) {
  const confidence = item.prediction?.confidence ?? item.confidence;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>
        {item.disease?.name || item.disease?.name_vi || diagnosisStatus(item.status)}
      </Text>
      <Text style={styles.bodyText}>
        {item.plant?.name || item.plant?.name_vi || "No linked plant"}
        {" · "}
        {diagnosisStatus(item.status)}
      </Text>
      <Text style={styles.hint}>
        {item.created_at ? new Date(item.created_at).toLocaleString("en-US") : ""}
        {confidence != null ? ` · ${Math.round(confidence * 100)}%` : ""}
      </Text>
      {item.recommendation ? (
        <Text style={styles.bodyText}>{item.recommendation}</Text>
      ) : null}
    </View>
  );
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
            accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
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

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
        {label}
      </Text>
    </Pressable>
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
  return tabs.find((item) => item.key === tab)?.label ?? "Smart Plant Care";
}

function diagnosisStatus(status?: string) {
  const labels: Record<string, string> = {
    diagnosed: "Disease detected",
    disease_detected: "Disease detected",
    healthy: "Healthy",
    uncertain: "Uncertain",
    unsupported_crop: "Unsupported plant",
    unknown_disease: "Unknown disease",
    poor_image_quality: "Poor image quality",
  };
  return status ? labels[status] ?? status : "No diagnosis";
}

function errorMessage(reason: unknown) {
  if (reason instanceof ApiError) return reason.message;
  if (reason instanceof Error) return reason.message;
  return "An error occurred. Please try again.";
}

const palette = {
  green: "#166534",
  greenDark: "#14532d",
  greenLight: "#dcfce7",
  background: "#f4f8f3",
  surface: "#ffffff",
  text: "#17251b",
  muted: "#64746a",
  border: "#dce7dc",
  danger: "#b42318",
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.background },
  loadingScreen: { alignItems: "center", justifyContent: "center", padding: 24 },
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
  notificationHeaderButtonSelected: { backgroundColor: "#dcfce7" },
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
  notificationAllButtonText: { color: "#166534", fontSize: 13, fontWeight: "800" },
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
  choiceList: { flexDirection: "row", flexWrap: "wrap", marginBottom: 8 },
  choice: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: palette.surface,
    marginRight: 7,
    marginBottom: 7,
  },
  choiceSelected: { backgroundColor: palette.greenLight, borderColor: palette.green },
  choiceText: { color: palette.muted, fontSize: 12, fontWeight: "600" },
  choiceTextSelected: { color: palette.greenDark },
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
