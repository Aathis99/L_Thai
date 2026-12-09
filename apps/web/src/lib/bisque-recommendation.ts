export interface BisqueRecommendationInput {
  clay?: string | null;
  colorName?: string | null;
  recommendBisque?: boolean | null;
}

export interface BisqueRecommendation {
  recommended: boolean;
  reasons: string[];
}

export function evaluateBisqueRecommendation({
  clay,
  colorName,
  recommendBisque,
}: BisqueRecommendationInput): BisqueRecommendation {
  const reasons: string[] = [];
  const normalizedClay = clay?.trim() ?? "";
  if (normalizedClay === "แดง" || normalizedClay === "ดินแดง") {
    reasons.push("ดินแดง");
  }
  if (colorName && colorName.includes("เคลือบใส")) {
    reasons.push("สีเคลือบใส");
  }
  if (recommendBisque) {
    reasons.push("แบบกระเบื้องแนะนำให้เผาบรีส");
  }
  return {
    recommended: reasons.length > 0,
    reasons,
  };
}
