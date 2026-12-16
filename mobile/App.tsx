import * as ImagePicker from "expo-image-picker";
import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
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
const tabs: Array<{ key: Tab; label: string }> = [
  { key: "home", label: "Tổng quan" },
  { key: "diagnose", label: "Chẩn đoán" },
  { key: "history", label: "Lịch sử" },
  { key: "plants", label: "Cây của tôi" },
  { key: "care", label: "Chăm sóc" },
  { key: "notifications", label: "Thông báo" },
  { key: "qa", label: "Hỏi đáp" },
  { key: "diseases", label: "Bệnh cây" },
  { key: "profile", label: "Tài khoản" },
];

export default function App() {
  const [token, setToken] = useState("");
  const [user, setUser] = useState<ApiUser | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [booting, setBooting] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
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
      ? [...tabs, { key: "admin" as const, label: "Quản trị" }]
      : tabs;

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
    if (results[7].status === "fulfilled") setNotifications(results[7].value);
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failed) {
      if (failed.reason instanceof ApiError && failed.reason.status === 401) {
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        setToken("");
        setUser(null);
        setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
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
    setError("");
  }

  if (booting) {
    return <LoadingScreen label="Đang kiểm tra phiên đăng nhập..." />;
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
        <Pressable
          accessibilityRole="button"
          onPress={() => void loadWorkspace(token)}
          style={styles.refreshButton}
        >
          <Text style={styles.refreshText}>Làm mới</Text>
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
        {tab === "history" && <HistoryScreen history={history} loading={loading} />}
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
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabBarContent}
      >
        {visibleTabs.map((item) => (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === item.key }}
            onPress={() => {
              setTab(item.key);
              setError("");
            }}
            style={[styles.tabItem, tab === item.key && styles.tabItemSelected]}
          >
            <Text
              style={[
                styles.tabText,
                tab === item.key && styles.tabTextSelected,
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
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
            {register ? "Tạo tài khoản" : "Chăm cây thông minh"}
          </Text>
          <Text style={styles.bodyText}>
            Đăng nhập để theo dõi cây và phân tích ảnh lá bằng AI.
          </Text>
          {register ? (
            <Field
              label="Họ và tên"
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
            label="Mật khẩu"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />
          {register ? (
            <Text style={styles.hint}>Mật khẩu cần ít nhất 8 ký tự.</Text>
          ) : null}
          {localError || error ? (
            <Text style={styles.errorText}>{localError || error}</Text>
          ) : null}
          <PrimaryButton
            label={busy ? "Đang xử lý..." : register ? "Đăng ký" : "Đăng nhập"}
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
              {register ? "Đã có tài khoản? Đăng nhập" : "Chưa có tài khoản? Đăng ký"}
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
      <Text style={styles.eyebrow}>XIN CHÀO</Text>
      <Text style={styles.screenTitle}>{user.name}</Text>
      <Text style={styles.bodyText}>
        Theo dõi sức khỏe cây và lưu lại từng lần kiểm tra.
      </Text>
      <PrimaryButton label="Chụp ảnh để chẩn đoán" onPress={onDiagnose} />
      {loading ? <ActivityIndicator color={palette.green} /> : null}
      <View style={styles.statGrid}>
        <StatCard label="Cây đang theo dõi" value={dashboard?.total_plants} />
        <StatCard label="Lượt chẩn đoán" value={dashboard?.total_predictions} />
        <StatCard label="Khỏe mạnh" value={dashboard?.healthy_plants} />
        <StatCard label="Có dấu hiệu bệnh" value={dashboard?.diseased_plants} />
      </View>
      <SectionTitle title="Chẩn đoán gần đây" />
      {history.slice(0, 3).map((item) => (
        <DiagnosisCard key={item.id} item={item} />
      ))}
      {!history.length && !loading ? (
        <EmptyState text="Chưa có chẩn đoán. Hãy chụp ảnh lá đầu tiên." />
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
        setError("Cần cấp quyền camera để chụp ảnh.");
        return;
      }
    } else {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError("Cần cấp quyền thư viện ảnh để chọn ảnh.");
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
        setError("Ảnh phải nhỏ hơn 10 MB.");
        return;
      }
      setPhoto(selected);
      setResult(null);
    }
  }

  async function submit() {
    if (!photo) {
      setError("Hãy chụp hoặc chọn ảnh lá trước.");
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
      <Text style={styles.screenTitle}>Phân tích lá cây</Text>
      <Text style={styles.bodyText}>
        Chụp ảnh rõ vùng lá bị ảnh hưởng. Chỉ hỗ trợ JPG, PNG hoặc WEBP dưới 10 MB.
      </Text>
      <View style={styles.row}>
        <SecondaryButton label="Mở camera" onPress={() => void choosePhoto(true)} />
        <SecondaryButton label="Chọn ảnh" onPress={() => void choosePhoto(false)} />
      </View>
      {photo ? (
        <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="cover" />
      ) : (
        <EmptyState text="Chưa chọn ảnh lá." />
      )}
      <SectionTitle title="Loài cây dự kiến (không bắt buộc)" />
      <View style={styles.choiceList}>
        <Choice
          label="Để AI tự nhận diện"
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
          <SectionTitle title="Gắn với cây đang theo dõi (không bắt buộc)" />
          <View style={styles.choiceList}>
            <Choice
              label="Không gắn cây"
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
        label="Ghi chú (không bắt buộc)"
        value={note}
        onChangeText={setNote}
        multiline
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <PrimaryButton
        label={busy ? "Đang phân tích..." : "Phân tích bằng AI"}
        onPress={() => void submit()}
        disabled={!photo || busy}
      />
      {result ? <DiagnosisResult result={result} /> : null}
      <Text style={styles.disclaimer}>
        Kết quả AI chỉ mang tính tham khảo. Nếu ảnh không rõ hoặc cây ngoài phạm vi
        hỗ trợ, ứng dụng có thể không đưa ra kết luận.
      </Text>
    </View>
  );
}

function DiagnosisResult({ result }: { result: ApiDiagnosis }) {
  const confidence = result.prediction?.confidence ?? result.confidence;
  return (
    <View style={styles.resultCard}>
      <Text style={styles.eyebrow}>KẾT QUẢ</Text>
      <Text style={styles.resultTitle}>
        {result.disease?.name_vi || result.disease?.name || diagnosisStatus(result.status)}
      </Text>
      <Text style={styles.bodyText}>
        Trạng thái: {diagnosisStatus(result.status)} · Độ tin cậy{" "}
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
          <SectionTitle title="Khuyến nghị" />
          <Text style={styles.bodyText}>{result.recommendation}</Text>
        </>
      ) : null}
    </View>
  );
}

function HistoryScreen({
  history,
  loading,
}: {
  history: HistoryItem[];
  loading: boolean;
}) {
  return (
    <View>
      <Text style={styles.screenTitle}>Lịch sử chẩn đoán</Text>
      {loading ? <ActivityIndicator color={palette.green} /> : null}
      {history.map((item) => <DiagnosisCard key={item.id} item={item} />)}
      {!history.length && !loading ? (
        <EmptyState text="Các lần chẩn đoán của bạn sẽ hiển thị ở đây." />
      ) : null}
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
      setError("Nhập tên cây và chọn loài cây.");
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
    Alert.alert("Xóa cây?", `Bạn có chắc muốn xóa "${plant.name}"?`, [
      { text: "Hủy", style: "cancel" },
      {
        text: "Xóa",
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
      <Text style={styles.screenTitle}>Cây của tôi</Text>
      <PrimaryButton
        label={adding ? "Đóng biểu mẫu" : "Thêm cây"}
        onPress={() => setAdding(!adding)}
      />
      {adding ? (
        <View style={styles.card}>
          <Field label="Tên cây" value={name} onChangeText={setName} />
          <Field label="Vị trí (không bắt buộc)" value={location} onChangeText={setLocation} />
          <SectionTitle title="Chọn loài cây" />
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
            label={busy ? "Đang lưu..." : "Lưu cây"}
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
          <SecondaryButton label="Xóa cây" onPress={() => deletePlant(plant)} />
        </View>
      ))}
      {!plants.length && !adding ? <EmptyState text="Bạn chưa theo dõi cây nào." /> : null}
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
      <Text style={styles.screenTitle}>Thư viện bệnh cây</Text>
      <Field label="Tìm bệnh hoặc cây" value={search} onChangeText={setSearch} />
      {loading ? <ActivityIndicator color={palette.green} /> : null}
      {filtered.map((disease) => (
        <View key={disease.id ?? disease.code ?? disease.name} style={styles.card}>
          <Text style={styles.cardTitle}>
            {disease.name_vi || disease.name || disease.code}
          </Text>
          {disease.plant?.name ? (
            <Text style={styles.eyebrow}>{disease.plant.name}</Text>
          ) : null}
          {disease.symptoms ? (
            <Text style={styles.bodyText}>Triệu chứng: {disease.symptoms}</Text>
          ) : null}
          {disease.recommendation ? (
            <Text style={styles.bodyText}>Khuyến nghị: {disease.recommendation}</Text>
          ) : null}
        </View>
      ))}
      {!filtered.length && !loading ? (
        <EmptyState text="Không tìm thấy bệnh phù hợp." />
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
      setMessage("Đã cập nhật hồ sơ.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>TÀI KHOẢN</Text>
      <Field label="Họ và tên" value={name} onChangeText={setName} />
      <Text style={styles.bodyText}>{user.email}</Text>
      <Text style={styles.hint}>Vai trò: {user.role}</Text>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {message ? <Text style={styles.successText}>{message}</Text> : null}
      <PrimaryButton
        label={busy ? "Đang lưu..." : "Lưu hồ sơ"}
        disabled={busy || !name.trim()}
        onPress={() => void saveProfile()}
      />
      <SectionTitle title="Đổi mật khẩu" />
      <Field
        label="Mật khẩu hiện tại"
        value={currentPassword}
        onChangeText={setCurrentPassword}
        secureTextEntry
      />
      <Field
        label="Mật khẩu mới (ít nhất 8 ký tự)"
        value={newPassword}
        onChangeText={setNewPassword}
        secureTextEntry
      />
      <PrimaryButton
        label="Đổi mật khẩu"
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
              setMessage("Đã đổi mật khẩu.");
              setError("");
            })
            .catch((reason: unknown) => setError(errorMessage(reason)));
        }}
      />
      <PrimaryButton label="Đăng xuất" onPress={() => void onLogout()} />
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
  const [reminderKind, setReminderKind] = useState("");
  const [dueAt, setDueAt] = useState(
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function createCareLog() {
    if (!kind.trim()) {
      setError("Nhập loại hoạt động chăm sóc.");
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
      onChanged();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function createReminder() {
    if (!reminderKind.trim() || Number.isNaN(Date.parse(dueAt))) {
      setError("Nhập tên nhắc nhở và thời gian ISO hợp lệ.");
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
          plant_id: selectedPlant || null,
          note: note.trim() || null,
        }),
      });
      setReminderKind("");
      onChanged();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <Text style={styles.screenTitle}>Chăm sóc & nhắc nhở</Text>
      {plants.length ? (
        <>
          <SectionTitle title="Gắn với cây" />
          <View style={styles.choiceList}>
            <Choice label="Không chọn cây" selected={!selectedPlant} onPress={() => setSelectedPlant("")} />
            {plants.map((plant) => (
              <Choice
                key={plant.id}
                label={plant.name}
                selected={selectedPlant === plant.id}
                onPress={() => setSelectedPlant(plant.id)}
              />
            ))}
          </View>
        </>
      ) : null}
      <View style={styles.card}>
        <SectionTitle title="Ghi nhật ký chăm sóc" />
        <Field label="Hoạt động (tưới nước, bón phân...)" value={kind} onChangeText={setKind} />
        <Field label="Ghi chú" value={note} onChangeText={setNote} multiline />
        <PrimaryButton label={busy ? "Đang lưu..." : "Lưu nhật ký"} disabled={busy} onPress={() => void createCareLog()} />
      </View>
      <View style={styles.card}>
        <SectionTitle title="Tạo nhắc nhở" />
        <Field label="Việc cần làm" value={reminderKind} onChangeText={setReminderKind} />
        <Field label="Thời gian (ISO 8601)" value={dueAt} onChangeText={setDueAt} />
        <PrimaryButton label={busy ? "Đang lưu..." : "Tạo nhắc nhở"} disabled={busy} onPress={() => void createReminder()} />
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <SectionTitle title="Nhật ký gần đây" />
      {careLogs.map((log) => (
        <View key={log.id} style={styles.card}>
          <Text style={styles.cardTitle}>{log.kind}</Text>
          <Text style={styles.bodyText}>{log.note || "Không có ghi chú"}</Text>
          <Text style={styles.hint}>{new Date(log.occurred_at).toLocaleString()}</Text>
          <SecondaryButton
            label="Xóa nhật ký"
            onPress={() => {
              void apiRequest(`/api/v1/care-logs/${encodeURIComponent(log.id)}`, token, { method: "DELETE" })
                .then(onChanged)
                .catch((reason: unknown) => setError(errorMessage(reason)));
            }}
          />
        </View>
      ))}
      <SectionTitle title="Nhắc nhở" />
      {reminders.map((reminder) => (
        <View key={reminder.id} style={styles.card}>
          <Text style={styles.cardTitle}>{reminder.kind}</Text>
          <Text style={styles.bodyText}>{new Date(reminder.due_at).toLocaleString()}</Text>
          <Text style={styles.hint}>{reminder.completed ? "Đã hoàn thành" : "Chưa hoàn thành"}</Text>
          <SecondaryButton
            label={reminder.completed ? "Đánh dấu chưa xong" : "Hoàn thành"}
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
          <SecondaryButton
            label="Xóa nhắc nhở"
            onPress={() => {
              void apiRequest(
                `/api/v1/reminders/${encodeURIComponent(reminder.id)}`,
                token,
                { method: "DELETE" },
              )
                .then(onChanged)
                .catch((reason: unknown) => setError(errorMessage(reason)));
            }}
          />
        </View>
      ))}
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
      <Text style={styles.screenTitle}>Thông báo</Text>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {notifications.map((item) => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.cardTitle}>{item.title || "Thông báo chăm sóc cây"}</Text>
          <Text style={styles.bodyText}>{item.message || item.body || ""}</Text>
          <Text style={styles.hint}>
            {item.created_at ? new Date(item.created_at).toLocaleString() : ""}
          </Text>
          {!item.is_read ? (
            <SecondaryButton
              label="Đánh dấu đã đọc"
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
            <Text style={styles.hint}>Đã đọc</Text>
          )}
        </View>
      ))}
      {!notifications.length ? <EmptyState text="Bạn chưa có thông báo." /> : null}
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
      <Text style={styles.screenTitle}>Hỏi đáp chăm sóc cây</Text>
      <Text style={styles.bodyText}>
        Đặt câu hỏi bằng tiếng Anh để nhận gợi ý chăm sóc.
      </Text>
      <Field
        label="Your question"
        value={question}
        onChangeText={setQuestion}
        multiline
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <PrimaryButton
        label={busy ? "Đang tìm câu trả lời..." : "Gửi câu hỏi"}
        disabled={busy || !question.trim()}
        onPress={() => void ask()}
      />
      {answer ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Trả lời</Text>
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
      <Text style={styles.screenTitle}>Quản trị</Text>
      <SecondaryButton label="Tải lại dữ liệu" onPress={() => void loadAdmin()} />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <View style={styles.statGrid}>
        <StatCard label="Người dùng" value={users.length} />
        <StatCard label="Lượt chẩn đoán" value={scans.length} />
        <StatCard label="Phiên bản model" value={models.length} />
        <StatCard label="Sự kiện audit" value={auditLogs.length} />
      </View>
      <SectionTitle title="Quản lý tài khoản" />
      {users.map((account) => (
        <View key={account.id} style={styles.card}>
          <Text style={styles.cardTitle}>{account.name}</Text>
          <Text style={styles.bodyText}>{account.email}</Text>
          <Text style={styles.hint}>
            {account.role} · {account.is_active ? "Đang hoạt động" : "Đã khóa"}
          </Text>
          {account.role !== "ADMIN" ? (
            <SecondaryButton
              label={account.is_active ? "Khóa tài khoản" : "Mở khóa"}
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
        {item.disease?.name_vi || item.disease?.name || diagnosisStatus(item.status)}
      </Text>
      <Text style={styles.bodyText}>
        {item.plant?.name_vi || item.plant?.name || "Chưa gắn cây"}
        {" · "}
        {diagnosisStatus(item.status)}
      </Text>
      <Text style={styles.hint}>
        {item.created_at ? new Date(item.created_at).toLocaleString() : ""}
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
  keyboardType,
  autoCapitalize = "sentences",
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "email-address";
  autoCapitalize?: "none" | "sentences" | "words";
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={[styles.input, multiline && styles.multilineInput]}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType ?? "default"}
        autoCapitalize={autoCapitalize}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        placeholder={label}
        placeholderTextColor={palette.muted}
      />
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
    diagnosed: "Có dấu hiệu bệnh",
    disease_detected: "Có dấu hiệu bệnh",
    healthy: "Khỏe mạnh",
    uncertain: "Chưa đủ tin cậy",
    unsupported_crop: "Ngoài lớp hỗ trợ",
    unknown_disease: "Chưa xác định bệnh",
    poor_image_quality: "Ảnh chưa đạt chất lượng",
  };
  return status ? labels[status] ?? status : "Chưa có kết luận";
}

function errorMessage(reason: unknown) {
  if (reason instanceof ApiError) return reason.message;
  if (reason instanceof Error) return reason.message;
  return "Đã xảy ra lỗi. Vui lòng thử lại.";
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
    maxHeight: 64,
    backgroundColor: palette.surface,
    borderTopColor: palette.border,
    borderTopWidth: 1,
  },
  tabBarContent: { alignItems: "center", paddingHorizontal: 8 },
  tabItem: {
    paddingHorizontal: 13,
    paddingVertical: 12,
    marginHorizontal: 3,
    borderRadius: 18,
  },
  tabItemSelected: { backgroundColor: palette.greenLight },
  tabText: { color: palette.muted, fontSize: 12, fontWeight: "600" },
  tabTextSelected: { color: palette.greenDark },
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
  cardTitle: { color: palette.text, fontSize: 16, fontWeight: "800", marginBottom: 5 },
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
});
