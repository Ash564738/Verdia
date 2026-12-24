import type { ImagePickerAsset } from "expo-image-picker";
import { File } from "expo-file-system";

const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL?.trim() || "http://localhost:8000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type ApiUser = {
  id: string;
  email: string;
  name: string;
  role: "USER" | "ADMIN";
  is_active?: boolean;
};

export type ApiPlantSpecies = {
  id: string;
  plant_id?: string;
  name: string;
  name_en?: string;
};

export type ApiPlant = {
  id: string;
  name: string;
  species: string;
  location?: string | null;
  notes?: string | null;
  image_path?: string | null;
};

export type ApiDisease = {
  id?: string;
  code?: string;
  canonical_class_id?: string | null;
  name?: string;
  name_vi?: string;
  plant?: string;
  image_url?: string;
  pathogen?: string;
  symptoms?: string;
  conditions?: string;
  treatment?: string;
  prevention?: string;
};

export type ApiDiagnosis = {
  id: string;
  diagnosis_id?: string;
  tracked_plant_id?: string | null;
  status: string;
  confidence?: number;
  created_at?: string;
  message?: string;
  symptoms?: string;
  cause?: string;
  prevention?: string;
  note?: string | null;
  recommendation?: string;
  plant?: { name?: string; name_vi?: string };
  disease?: {
    code?: string;
    name?: string;
    name_vi?: string;
    canonical_class_id?: string | null;
  };
  prediction?: {
    confidence: number;
    top_predictions: Array<{ class: string; confidence: number; canonical_class_id?: string | null }>;
  } | null;
};

type RequestOptions = RequestInit;

export async function apiRequest<T>(
  path: string,
  token = "",
  options: RequestOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch (error) {
    const reason = error instanceof Error ? `: ${error.message}` : "";
    if (reason.includes("Unsupported FormDataPart implementation")) {
      throw new Error(
        "Unable to prepare the image for upload. Choose it again from your library or take a new photo.",
      );
    }
    throw new Error(
      `Could not connect to the API at ${API_BASE_URL}${reason}. Check the API address and your network connection.`,
    );
  }

  const text = await response.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }
  if (!response.ok) {
    const payload = data as { detail?: unknown; message?: unknown };
    const detail = payload.detail ?? payload.message;
    const message =
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail.map((item) => item.msg ?? String(item)).join(", ")
          : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export function apiUrl(path: string) {
  return `${API_BASE_URL}${path}`;
}

export function uploadPlantImage(
  token: string,
  plantId: string,
  image: ImagePickerAsset,
) {
  const form = new FormData();
  const extension = image.mimeType?.split("/")[1] || "jpg";
  const imageName = image.fileName || `plant-${Date.now()}.${extension}`;
  form.append("file", new File(image.uri), imageName);
  return apiRequest(
    `/api/v1/my-plants/${encodeURIComponent(plantId)}/image`,
    token,
    { method: "POST", body: form },
  );
}

export function diagnoseImage(
  token: string,
  image: ImagePickerAsset,
  options: { expectedSpecies?: string; plantId?: string; note?: string },
) {
  const form = new FormData();
  const imageName = image.fileName || `leaf-${Date.now()}.jpg`;
  const imageFile = new File(image.uri);
  form.append("file", imageFile, imageName);
  if (options.expectedSpecies) {
    form.append("expected_species", options.expectedSpecies);
  }
  if (options.note) form.append("note", options.note);
  const query = options.plantId
    ? `?plant_id=${encodeURIComponent(options.plantId)}`
    : "";
  return apiRequest<ApiDiagnosis>(
    `/api/v1/diagnoses${query}`,
    token,
    { method: "POST", body: form },
  );
}
