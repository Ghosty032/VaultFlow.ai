/**
 * Roadmap types and the prerequisite links between steps.
 */
export interface RoadmapStep {
  step: number;
  concept: string;
  pointer: string;
  summary: string;
  requires?: string[];
  prerequisite_for?: string[];
  estimated_minutes?: number;
  difficulty?: "beginner" | "intermediate" | "advanced";
}

export interface GraphEdge {
  source_concept: string;
  target_concept: string;
}

export interface RoadmapResponse {
  session_id: string;
  graph: { edges: GraphEdge[] } | null;
  roadmap: RoadmapStep[];
}

/** Step `to` builds on step `from`. Both are positions in the step list. */
export interface StepLink {
  from: number;
  to: number;
}

/** Match prerequisites to steps, using each step's own list if there is no graph. */
export function getStepLinks(steps: RoadmapStep[], edges?: GraphEdge[]): StepLink[] {
  const position = new Map(steps.map((s, i) => [s.concept, i]));
  const pairs = edges?.length
    ? edges.map((e) => [e.source_concept, e.target_concept])
    : steps.flatMap((s) => (s.requires ?? []).map((r) => [r, s.concept]));

  return pairs.flatMap(([source, target]) => {
    const from = position.get(source);
    const to = position.get(target);
    return from === undefined || to === undefined || from === to ? [] : [{ from, to }];
  });
}

/** Name a roadmap after where it starts and where it ends up. */
export function getRoadmapTitle(steps: RoadmapStep[]): string {
  const first = steps[0]?.concept;
  const last = steps[steps.length - 1]?.concept;
  if (!first) return "Untitled roadmap";
  return first === last ? first : `${first} to ${last}`;
}

export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return [hours && `${hours} h`, minutes && `${minutes} min`].filter(Boolean).join(" ") || "0 min";
}
