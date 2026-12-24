import {useSyncExternalStore} from "react";
import data from "./languages.json";

export type Language = "vi" | "en";
let active: Language = "vi";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {listeners.delete(fn)};
};
export const getLanguage = () => active;
export const useLanguage = () => useSyncExternalStore(subscribe, getLanguage, getLanguage);
export function setLanguage(value: Language) {
  active = value;
  listeners.forEach(fn => fn());
}
export const isVi = () => active === "vi";
export const locale = () => isVi() ? "vi-VN" : "en-US";
const words = new Map(Object.entries(data.terms));
const labels = new Map(Object.entries(data.labels));
type Entry = (typeof data.vi)[keyof typeof data.vi];
const entries = new Map<string, Entry>(Object.entries(data.vi));
const names = new Map(Object.entries(data.en));
const readable = (value:string) => value.replace("___"," · ").replace(/_+/g," ").trim();
const normalize = (s:string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/[_\s]+/g," ").trim();
const aliases = new Map<string,string>();
for (const [label,key] of labels) {
  aliases.set(normalize(label),key);
  aliases.set(normalize(key),key);
}
export function predictionName(raw:string, id?:string|null) {
  const key = id || labels.get(raw) || aliases.get(normalize(raw)) || raw;
  const entry = isVi() ? entries.get(key) : names.get(key);
  return entry ? entry.plant+" · "+entry.name : t(readable(raw));
}
export function t(value?:string|null):string {
  if (!value) return "";
  if (!isVi()) return value;
  if (words.has(value)) return words.get(value)!;
  const mismatch = value.match(/^You selected (.+?), but the image looks closer to (.+?)\. Check/);
  if (mismatch) return `Bạn đã chọn ${t(mismatch[1])} nhưng hình ảnh giống ${t(mismatch[2])} hơn. Hãy kiểm tra loài cây và chụp lại ảnh.`;
  if (value.startsWith("Could not connect to the API")) return "Không kết nối được máy chủ. Hãy kiểm tra địa chỉ máy chủ và mạng.";
  if (value.startsWith("Request failed (")) return "Yêu cầu thất bại "+value.slice(15);
  if (value.startsWith("Plant details were saved,")) return "Đã lưu thông tin cây nhưng không tải được ảnh lên.";
  if (labels.has(value) || entries.has(value)) return predictionName(value);
  return value;
}
type Disease = {canonical_class_id?:string|null;name?:string;code?:string;plant?:string};
export function entryVi(d?:Disease|null) {
  if (!d) return undefined;
  return entries.get(d.canonical_class_id || labels.get(d.code || "") || aliases.get(normalize(d.code || "")) || "");
}
export function diseaseText(d?:Disease|null) {
  return isVi() ? entryVi(d)?.name || t(d?.name) : d?.name || "";
}
export function guidance<D extends {disease?:Disease;status:string;symptoms?:string;cause?:string;recommendation?:string;prevention?:string}>(d:D) {
  const v = isVi() && ["healthy","diagnosed","disease_detected"].includes(d.status) && entryVi(d.disease);
  return v ? {...d,symptoms:v.symptoms,cause:v.conditions,recommendation:v.treatment,prevention:v.prevention} : d;
}
export function matches(query:string, fields:Array<string|null|undefined>, d?:Disease) {
  const v = entryVi(d);
  return normalize([...fields,v?.plant,v?.name,v?.pathogen].join(" ")).includes(normalize(query));
}
export function errorText(value?:string|null) {
  const msg = t(value);
  if (!isVi() || msg !== value || !msg || /[À-ỹ]/.test(msg)) return msg;
  if (/field required|string should|invalid input|must be|\[object Object\]/i.test(msg)) return "Thông tin chưa hợp lệ. Hãy kiểm tra các trường vừa nhập.";
  if (/model|checkpoint/i.test(msg)) return "Mô hình chưa sẵn sàng. Vui lòng kiểm tra máy chủ.";
  return "Không thể hoàn tất yêu cầu. Vui lòng thử lại.";
}
export function metric(value:string) {
  return isVi() ? words.get(value) || "Chỉ số ("+value.toUpperCase()+")" : readable(value);
}
