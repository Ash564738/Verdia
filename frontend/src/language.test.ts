import {describe,it,expect} from "vitest";
import {setLanguage,t,predictionName,matches,guidance,diseaseText,errorText,locale} from "./language";
import data from "./languages.json";

describe("Verdia language selection", () => {
  it("maps every class and raw training label in both languages", () => {
    const pairs = Object.entries(data.labels).filter(([raw])=>raw.includes("___"));
    expect(pairs).toHaveLength(38);
    for(const [raw,key] of pairs) {
      const id = key as keyof typeof data.vi;
      const d = {canonical_class_id:key, name:data.en[id].name};
      setLanguage("vi");
      expect(predictionName(raw)).toBe(data.vi[id].plant+" · "+data.vi[id].name);
      expect(diseaseText(d)).toBe(data.vi[id].name);
      expect(t(data.en[id].plant)).toBe(data.vi[id].plant);
      setLanguage("en");
      expect(predictionName(raw)).toBe(data.en[id].plant+" · "+data.en[id].name);
      expect(diseaseText(d)).toBe(data.en[id].name);
    }
  });
  it("searches in either language without accents", () => {
    const d={canonical_class_id:"tomato__late_blight"};
    for (const q of ["ca chua","cà chua","moc suong","Late blight"]) expect(matches(q,["Late Blight"],d)).toBe(true);
    expect(matches("ghe tao",[],d)).toBe(false);
  });
  it("keeps source data, notes and inconclusive results intact", () => {
    const d={status:"diagnosed",disease:{canonical_class_id:"apple__apple_scab"},note:"My garden",recommendation:"Original"};
    setLanguage("vi");
    expect(locale()).toBe("vi-VN");
    expect(guidance(d).recommendation).toBe(data.vi.apple__apple_scab.treatment);
    expect(guidance(d).note).toBe("My garden");
    expect(guidance({...d,status:"uncertain"}).recommendation).toBe("Original");
    expect(errorText("Invalid email or password")).toContain("mật khẩu");
    setLanguage("en");
    expect(guidance(d).recommendation).toBe("Original");
    expect(locale()).toBe("en-US");
  });
});
