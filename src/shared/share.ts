import { pointsPerGame } from "./standings";
import type { FinalPlace } from "./teamNight";
import type { StandingRow } from "./types";

/**
 * The text a finished night shares to WhatsApp, iMessage…: the podium on one
 * line, then everyone's place and points, then the link to the public results
 * page. The link sits inside the text so apps that drop a separate URL keep it.
 */
export function resultsText(d: { name: string; standings: StandingRow[]; beginnerStandings?: StandingRow[]; finalPlaces?: FinalPlace[] | null; perGame?: boolean }, url: string): string {
  // A team night with finals ranks on points a game, and the finals decide the first places.
  const points = (r: StandingRow) => (d.perGame ? `${pointsPerGame(r).toFixed(1)} a game` : `${r.points}`);
  const how = new Map(d.finalPlaces?.map((p) => [p.key, p.how.toLowerCase()]));
  const line = (r: StandingRow) => (how.has(r.playerId) ? `${r.name}, ${how.get(r.playerId)}` : `${r.name} ${points(r)}`);
  const table = (rows: StandingRow[]) => {
    const played = rows.filter((r) => r.played > 0);
    const ranked = played.filter((r) => r.ranked);
    const unranked = played.filter((r) => !r.ranked);
    return [
      ...ranked.map((r, i) => `${i + 1}. ${line(r)}`),
      ...unranked.map((r) => `– ${r.name} ${points(r)} (too few games)`),
    ];
  };
  const podium = d.standings
    .filter((r) => r.played > 0 && r.ranked)
    .slice(0, 3)
    .map((r, i) => `${["🥇", "🥈", "🥉"][i]} ${r.name}${d.finalPlaces ? "" : ` ${points(r)}`}`)
    .join(" · ");
  const beginners = d.beginnerStandings?.some((r) => r.played > 0) ? ["", "🌱 Beginner court", ...table(d.beginnerStandings)] : [];
  const lines = [`🏆 ${d.name} — final results`, ...(podium ? [podium] : []), "", ...table(d.standings), ...beginners, "", `Full results: ${url}`];
  return lines.join("\n");
}
