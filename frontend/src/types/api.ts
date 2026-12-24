export type User = {
  id: string;
  email: string;
  name: string;
  role: "USER" | "ADMIN";
  is_active: boolean;
};

export type PlantSpecies = { id: string; plant_id: string; name: string; name_en: string };
export type CanonicalClass = {
  class_index: number;
  model_label: string;
  canonical_class_id: string;
  plant_id: string;
  disease_id: string;
  mapping_status: string;
};

export type Plant = {
  id: string;
  name: string;
  species: string;
  variety?: string;
  started_at?: string;
  location?: string;
  notes?: string;
  image_path?: string | null;
  status: string;
};

export type Diagnosis = {
  id: string;
  status: string;
  canonical_class_id?: string | null;
  tracked_plant_id?: string | null;
  plant_id?: string | null;
  disease_id?: string | null;
  registry_version?: string;
  message?: string;
  expected_species?: string | null;
  model_top_species?: string | null;
  species_mismatch?: boolean;
  confidence: number;
  model: { name: string; version: string };
  plant: { name: string; name_vi: string; plant_id?: string | null };
  disease: { code: string; name: string; name_vi: string; canonical_class_id?: string | null; plant_id?: string | null; disease_id?: string | null };
  prediction: {
    status: string;
    confidence: number;
    top_predictions: Array<{ class: string; canonical_class_id?: string; plant_id?: string; disease_id?: string; confidence: number }>;
  } | null;
  symptoms?: string;
  cause?: string;
  prevention?: string;
  note?: string | null;
  recommendation: string;
  health_assessment?: {
    status: string;
    risk: "none" | "low" | "medium" | "high" | "unassessed";
    confidence: number;
    scope: string;
  };
  explainability?: { available: boolean; heatmap?: string; method?: string };
  created_at?: string;
};

export type Dashboard = {
  total_plants: number;
  total_predictions: number;
  healthy_plants: number;
  diseased_plants: number;
  recent_diagnoses: Diagnosis[];
  class_distribution: Record<string, number>;
};
