import type {
  GameRef,
  LiveDrive,
  LiveGame,
  LivePeriod,
  LivePhase,
  LivePlay,
  LivePlayerGroup,
  LivePlayerRow,
  LiveScore,
  LiveStat,
  LiveTeam,
  Picture,
  Sport,
} from "./types";

// Each venue's live game data, normalized into one shape. Pure, so live.ts
// fetches and these parse.

type Rec = Record<string, unknown>;
type Pair<T> = [T, T];
type TeamInfo = Omit<LiveTeam, "score" | "note">;

// The most plays a game sends. A basketball game logs about 500.
const MAX_PLAYS = 150;

// ---------------------------------------------------------------------------
// Kalshi
// ---------------------------------------------------------------------------

// Which of a live data payload's fields belong to a side: home_points,
// competitor1_overall_score.
type KalshiKey = "home" | "away" | "competitor1" | "competitor2";
type KalshiSideRef = { key: KalshiKey; targetId: string | null; fallback: string };

export type KalshiMilestone = {
  sport: Sport;
  league: string | null;
  start: string | null;
  sides: Pair<KalshiSideRef>;
};

export type KalshiGameInfo = Omit<KalshiMilestone, "sides"> & {
  sides: Pair<KalshiSideRef & { team: TeamInfo }>;
};

export type KalshiLive = { type: string; details: Rec };

const KALSHI_SPORTS: [RegExp, Sport][] = [
  [/^football/, "football"],
  [/^basketball/, "basketball"],
  [/^hockey/, "hockey"],
  [/^soccer/, "soccer"],
  [/^baseball/, "baseball"],
  [/^table_tennis/, "table-tennis"],
  [/^tennis/, "tennis"],
  [/^esports/, "esports"],
  [/^rugby/, "rugby"],
  [/^cricket/, "cricket"],
  [/^volleyball/, "volleyball"],
];

// Two-sided games only. Races, golf and elections have no scoreboard here.
export function kalshiSport(type: string | null): Sport | null {
  if (!type) return null;
  return KALSHI_SPORTS.find(([pattern]) => pattern.test(type))?.[1] ?? null;
}

// Null for a milestone that is not a two-sided game.
export function parseKalshiMilestone(payload: unknown): KalshiMilestone | null {
  const root = asRecord(payload);
  const milestone = asRecord(root?.milestone) ?? root;
  const sport = kalshiSport(str(milestone?.type));
  const names = splitTitle(str(milestone?.title));
  if (!milestone || !sport || !names) return null;
  const details = asRecord(milestone.details) ?? {};
  const [first, second, visitorsFirst] = names;
  const home = str(details.home_team_id) ?? str(details.home_competitor_id);
  const away = str(details.away_team_id) ?? str(details.away_competitor_id);
  const individual = sport === "tennis" || sport === "table-tennis" || (!home && !away && !!details.first_competitor_id);

  let sides: Pair<KalshiSideRef>;
  if (individual) {
    sides = [
      { key: "competitor1", targetId: str(details.first_competitor_id), fallback: first },
      { key: "competitor2", targetId: str(details.second_competitor_id), fallback: second },
    ];
  } else {
    const homeSide: KalshiSideRef = { key: "home", targetId: home, fallback: visitorsFirst ? second : first };
    const awaySide: KalshiSideRef = { key: "away", targetId: away, fallback: visitorsFirst ? first : second };
    sides = visitorsFirst ? [awaySide, homeSide] : [homeSide, awaySide];
  }
  return {
    sport,
    league: str(details.league) ?? str(details.tour) ?? str(details.game),
    start: str(milestone.start_date),
    sides,
  };
}

// The structured target ids a milestone's sides refer to.
export function milestoneTargetIds(milestone: KalshiMilestone) {
  return milestone.sides.flatMap((side) => (side.targetId ? [side.targetId] : []));
}

// Names, logos and records from Kalshi's structured targets, by id.
export function withKalshiTeams(milestone: KalshiMilestone, targets: Map<string, Rec>): KalshiGameInfo {
  const [first, second] = milestone.sides.map((side) => ({
    ...side,
    team: kalshiTeam(side.targetId, side.targetId ? targets.get(side.targetId) : undefined, side.fallback),
  }));
  return { ...milestone, sides: [first, second] };
}

function kalshiTeam(id: string | null, target: Rec | undefined, fallback: string): TeamInfo {
  const details = asRecord(target?.details) ?? {};
  return {
    id,
    // Its name is cut short ("Los Angeles C"). team_name is what Kalshi shows.
    name: str(details.team_name) ?? str(target?.name) ?? fallback,
    short: str(details.abbreviation)?.toUpperCase() ?? null,
    logo: picture(details.image_url),
    record: kalshiRecord(details.season_standings),
  };
}

// The latest season's record. Kalshi keeps past seasons beside it.
function kalshiRecord(value: unknown) {
  const latest = records(value).reduce<Rec | null>(
    (best, season) => (best == null || (num(season.year) ?? 0) > (num(best.year) ?? 0) ? season : best),
    null,
  );
  const wins = num(latest?.wins);
  const losses = num(latest?.losses);
  if (wins == null || losses == null) return null;
  const ties = num(latest?.ties) ?? 0;
  return ties > 0 ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`;
}

// Live data for a milestone: { live_data: { type, details } }, or one entry
// of a batch.
export function parseKalshiLive(payload: unknown): KalshiLive | null {
  const root = asRecord(payload);
  const live = asRecord(root?.live_data) ?? root;
  const type = str(live?.type);
  const details = asRecord(live?.details);
  return type && details ? { type, details } : null;
}

// Null when the payload is for another kind of game, or names no sides.
export function kalshiScore(info: KalshiGameInfo, live: KalshiLive): LiveScore | null {
  const { sport } = info;
  if (kalshiSport(live.type) !== sport) return null;
  const d = live.details;
  const phase = kalshiPhase(d);
  const [first, second] = info.sides.map((side) => ({
    ...side.team,
    // Table tennis milestones name players only in the live data.
    name: (!side.targetId && str(d[`${side.key}_name`])) || side.team.name,
    score: kalshiSideScore(sport, d, side.key),
    note: sport === "cricket" ? cricketNote(d, side.key) : null,
  }));
  const teams: Pair<LiveTeam> = [first, second];

  return {
    sport,
    league: info.league,
    phase,
    status: kalshiStatus(sport, d, phase),
    start: info.start,
    teams,
    possession: phase === "live" ? kalshiPossession(info, d) : null,
    points: phase === "live" && sport === "tennis" ? kalshiPoints(info, d) : null,
    situation: phase === "live" ? kalshiSituation(info, d, teams) : null,
    periods: padPeriods(sport, kalshiPeriods(info, d)),
    lastPlay: str(asRecord(d.last_play)?.description) ?? str(d.last_play),
    delayed: d.live_data_delayed === true,
  };
}

// The scoreboard, plays, and box score. `pbp` is Kalshi's game_stats payload;
// `targets` names the players its player stats refer to.
export function kalshiGame(
  info: KalshiGameInfo,
  live: KalshiLive,
  pbp: unknown,
  targets: Map<string, Rec>,
): LiveGame | null {
  const score = kalshiScore(info, live);
  if (!score) return null;
  const { plays, drives } = kalshiPlays(info, pbp);
  const players = kalshiPlayerRows(info, live.details, targets);
  // Kalshi sends quarter scores only for some sports. The plays hold the rest.
  const periods = score.periods.some((period) => period.scores.some((value) => value != null))
    ? score.periods
    : padPeriods(info.sport, periodsFromPlays(plays));

  return {
    ...score,
    periods,
    lastPlay: score.lastPlay ?? plays[0]?.text ?? null,
    plays: plays.slice(0, MAX_PLAYS),
    drives: shownDrives(drives, plays.slice(0, MAX_PLAYS)),
    stats: kalshiStats(info, live.details, plays, players),
    players: kalshiPlayerGroups(info, players),
  };
}

// Whether the game has started, before its teams are known.
export function kalshiLivePhase(live: KalshiLive): LivePhase {
  return kalshiPhase(live.details);
}

function kalshiPhase(d: Rec): LivePhase {
  const tokens = [d.status, d.widget_status, d.match_status].map((value) => (str(value) ?? "").toLowerCase());
  const has = (pattern: RegExp) => tokens.some((token) => pattern.test(token));
  if (has(/postpon|cancel|abandon|walkover/)) return "off";
  if (has(/^(closed|complete|completed|ended|final|finished|full.?time)$/)) return "final";
  // Not "tiebreak", which is play.
  if (has(/half.?time|intermission|^break$|^pause|suspend|interrupt|delay/)) return "break";
  if (has(/^(live|inprogress|in_progress|in.?play|started|overtime)$|half$|period|quarter/)) return "live";
  return "pre";
}

function kalshiSideScore(sport: Sport, d: Rec, key: KalshiKey) {
  if (key === "competitor1" || key === "competitor2") return num(d[`${key}_overall_score`]);
  if (sport === "cricket") return num(d[`${key}_total_runs`]) ?? num(d[`${key}_score`]);
  // A two-legged tie's aggregate is kept apart from this game's score.
  const firstIsHome = d.competitor1_is_home !== false;
  const competitor = (key === "home") === firstIsHome ? "competitor1" : "competitor2";
  return (
    num(d[`${key}_same_game_score`]) ??
    num(d[`${key}_points`]) ??
    num(d[`${key}_score`]) ??
    num(d[`${competitor}_overall_score`])
  );
}

function cricketNote(d: Rec, key: KalshiKey) {
  const wickets = num(d[`${key}_wickets`]);
  const overs = str(d[`${key}_overs`]) ?? num(d[`${key}_overs`])?.toString();
  if (wickets == null) return null;
  return overs ? `${wickets} wkts · ${overs} ov` : `${wickets} wkts`;
}

function kalshiStatus(sport: Sport, d: Rec, phase: LivePhase): string {
  const kind = str(d.period_type);
  const number = num(d.quarter) ?? num(d.period);
  const label = number != null && number > 0 ? periodLabel(sport, number, kind) : null;

  if (phase === "pre") return "";
  if (phase === "off") return titleCase(str(d.status) ?? "Postponed");
  if (phase === "final") {
    if (sport === "soccer" && d.show_penalties === true) return "Final/PEN";
    return label && isExtra(sport, number!, kind) ? `Final/${label}` : "Final";
  }
  if (phase === "break") {
    const status = (str(d.status) ?? "").toLowerCase();
    if (/half.?time/.test(status) || str(d.half) === "HT") return "Halftime";
    return label ? `End ${label}` : "Break";
  }

  if (sport === "soccer") {
    // "2nd - 87'"
    const text = str(d.status_text);
    return text ? text.replace(/\s+-\s+/, " · ") : "Live";
  }
  if (sport === "tennis") return `Set ${(num(d.completed_rounds) ?? 0) + 1}`;
  if (sport === "table-tennis") return `Game ${Math.max(1, asArray(d.period_scores).length)}`;
  if (sport === "esports") {
    const played = Object.keys(asRecord(d.home_periods) ?? {}).length;
    return played > 0 ? `${titleCase(str(d.period_unit) ?? "game")} ${played}` : "Live";
  }
  if (!label) return "Live";
  const clock = str(d.clock) ?? str(d.period_remaining_time);
  if (!clock) return label;
  return /^0?0:00$/.test(clock) ? `End ${label}` : `${label} ${trimClock(clock)}`;
}

function kalshiPossession(info: KalshiGameInfo, d: Rec): 0 | 1 | null {
  const holder =
    str(asRecord(d.situation)?.possession_team_id) ?? str(d.possession) ?? str(d.server) ?? str(d.batting);
  if (!holder) return null;
  const index = info.sides.findIndex((side) => side.targetId === holder || side.key === holder);
  return index === 0 || index === 1 ? index : null;
}

// The game in play: 0, 15, 30, 40, and AD for the side Kalshi names in
// `advantage`. A tiebreak counts points plainly.
function kalshiPoints(info: KalshiGameInfo, d: Rec): [string, string] | null {
  const values = info.sides.map((side) => d[`${side.key}_current_round_score`]);
  if (values.every((value) => value == null || value === "")) return null;
  const ahead = str(d.advantage);
  const [first, second] = info.sides.map((side, index) => {
    if (ahead && (ahead === side.targetId || ahead === side.key)) return "AD";
    const value = values[index];
    if (value === 50 || (typeof value === "string" && /^a(d|dv)?$/i.test(value.trim()))) return "AD";
    return num(value)?.toString() ?? "0";
  });
  return [first, second];
}

// Football's down and distance, and calls under review.
function kalshiSituation(info: KalshiGameInfo, d: Rec, teams: Pair<LiveTeam>): string | null {
  if (d.is_under_review === true) return "Under review";
  if (d.pending_try === true) return "Try";
  const situation = asRecord(d.situation);
  const down = num(situation?.down);
  if (!situation || down == null || down < 1 || down > 4) return null;
  const distance = situation.goal_to_go === true ? "Goal" : num(situation.yfd);
  const side = info.sides.findIndex((entry) => entry.targetId === str(situation.side_team_id));
  return downAndDistance(down, distance, num(situation.yardline), side >= 0 ? teams[side].short : null);
}

// Halves, sets and maps where Kalshi sends them. Quarters come from the plays.
function kalshiPeriods(info: KalshiGameInfo, d: Rec): LivePeriod[] {
  const [first, second] = info.sides;
  const rows = records(d.period_scores);
  if (rows.length > 0) {
    return rows.map((row, index) => ({
      label: periodLabel(info.sport, num(row.number) ?? index + 1),
      scores: [num(row[`${first.key}_score`]), num(row[`${second.key}_score`])],
    }));
  }

  const rounds = [asArray(d[`${first.key}_round_scores`]), asArray(d[`${second.key}_round_scores`])];
  const sets = Math.max(rounds[0].length, rounds[1].length);
  if (sets > 0) {
    return Array.from({ length: sets }, (_, index): LivePeriod => {
      const [mine, theirs] = [asRecord(rounds[0][index]), asRecord(rounds[1][index])];
      const tiebreak: [number | null, number | null] = [num(mine?.tiebreak_score), num(theirs?.tiebreak_score)];
      return {
        label: String(index + 1),
        scores: [num(mine?.score), num(theirs?.score)],
        ...(tiebreak[0] != null || tiebreak[1] != null ? { tiebreak } : {}),
      };
    });
  }

  // Esports: { period_1: 13, period_2: 10 }
  const maps = [asRecord(d[`${first.key}_periods`]), asRecord(d[`${second.key}_periods`])];
  const numbers = [...new Set([...Object.keys(maps[0] ?? {}), ...Object.keys(maps[1] ?? {})])]
    .map((key) => Number(key.replace(/^period_/, "")))
    .filter(Number.isFinite)
    .sort((left, right) => left - right);
  return numbers.map((number) => ({
    label: String(number),
    scores: [num(maps[0]?.[`period_${number}`]), num(maps[1]?.[`period_${number}`])],
  }));
}

// Plays, newest first. Football groups them into drives.
function kalshiPlays(info: KalshiGameInfo, pbp: unknown): { plays: LivePlay[]; drives: LiveDrive[] } {
  const { sport, sides } = info;
  const periods = records(asRecord(asRecord(pbp)?.pbp)?.periods);
  const sideOf = (value: unknown): 0 | 1 | null => {
    const id = str(value);
    if (!id) return null;
    const index = sides.findIndex((side) => side.targetId === id || side.key === id);
    return index === 0 || index === 1 ? index : null;
  };

  const ordered: (LivePlay & { order: number })[] = [];
  const drives = new Map<string, LiveDrive>();
  for (const period of periods) {
    const number = num(period.period_number) ?? 0;
    const label = number > 0 ? periodLabel(sport, number, str(period.period_type)) : null;
    // A football event is a drive holding its plays.
    const events = records(period.events).flatMap((event, driveIndex): { event: Rec; drive: string | null }[] => {
      const plays = records(event.plays);
      if (plays.length === 0) return [{ event, drive: null }];
      const id = str(event.drive_id) ?? `${number}-${driveIndex}`;
      const first = num(event[`${sides[0].key}_points`]);
      const second = num(event[`${sides[1].key}_points`]);
      drives.set(id, {
        id,
        team: sideOf(event.possession),
        result: str(event.end_reason),
        summary: driveSummary(num(event.play_count), num(event.gain), null),
        score: first != null && second != null ? [first, second] : null,
      });
      return plays.map((play) => ({ event: play, drive: id }));
    });

    events.forEach(({ event, drive }, index) => {
      const text = str(event.description) ?? str(event.source_description);
      if (!text) return;
      const minute = num(event.match_time);
      const stoppage = num(event.stoppage_time) ?? 0;
      const clock = str(event.clock);
      const firstPoints = num(event[`${sides[0].key}_points`]);
      const secondPoints = num(event[`${sides[1].key}_points`]);
      const type = str(event.event_type) ?? str(event.play_type);
      ordered.push({
        id: str(event.play_id) ?? str(event.id) ?? `${number}-${index}`,
        period: label,
        clock: minute != null ? `${minute}${stoppage > 0 ? `+${stoppage}` : ""}'` : clock && trimClock(clock),
        title: type ? kalshiPlayTitle(sport, type) : null,
        text,
        // Basketball credits the team that made the play; its possession has
        // already flipped after a basket. Football's play belongs to the offense.
        team: sideOf(sport === "basketball" ? event.attribution : (event.possession ?? event.competitor)),
        score: firstPoints != null && secondPoints != null ? [firstPoints, secondPoints] : null,
        // Soccer's events carry no score, so its goals are known by their type.
        scoring: type != null && /made$|^score_change$|^goal$|^own_goal$|^penalty_goal$/.test(type),
        // Periods and plays both arrive newest first. A play's sequence orders
        // the whole game; soccer events have only the minute.
        order: num(event.sequence) ?? number * 100_000 + (minute ?? 0) * 100 + stoppage,
        drive,
      });
    });
  }

  ordered.sort((left, right) => right.order - left.order);
  // Football's play types do not say whether a kick was good, so a rise in the
  // score marks its scoring plays, and the points say what kind. Elsewhere the
  // feed can skip a play, which would credit the next one with its points.
  if (sport === "football") {
    let before: [number, number] = [0, 0];
    for (let index = ordered.length - 1; index >= 0; index -= 1) {
      const play = ordered[index];
      if (!play.score) continue;
      const gained = play.score[0] - before[0] + (play.score[1] - before[1]);
      if (gained > 0) {
        play.scoring = true;
        play.title = FOOTBALL_POINTS[gained] ?? play.title;
      }
      before = play.score;
    }
  }
  return { plays: ordered.map(({ order: _order, ...play }) => play), drives: [...drives.values()] };
}

// The drives the shown plays belong to, newest first.
function shownDrives(drives: LiveDrive[], plays: LivePlay[]): LiveDrive[] {
  const order = [...new Set(plays.flatMap((play) => (play.drive ? [play.drive] : [])))];
  return order.flatMap((id) => drives.find((drive) => drive.id === id) ?? []);
}

// "8 plays · 73 yds · 4:44"
function driveSummary(plays: number | null, yards: number | null, time: string | null) {
  const parts = [
    plays == null ? null : `${plays} play${plays === 1 ? "" : "s"}`,
    yards == null ? null : `${yards < 0 ? "−" : ""}${Math.abs(yards)} yd${Math.abs(yards) === 1 ? "" : "s"}`,
    time,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

const FOOTBALL_POINTS: Record<number, string> = { 1: "Extra point", 2: "Two points", 3: "Field goal", 6: "Touchdown" };

const PLAY_TITLES: Record<string, string> = {
  score_change: "Goal",
  corner_kick: "Corner",
  yellow_card: "Yellow card",
  red_card: "Red card",
  yellow_red_card: "Second yellow",
  substitution_in: "Sub on",
  substitution_out: "Sub off",
  penalty_awarded: "Penalty",
  pass: "Pass",
  rush: "Run",
  field_goal: "Field goal",
  extra_point: "Extra point",
  two_point_conversion: "Two-point try",
};

function kalshiPlayTitle(sport: Sport, type: string) {
  // Basketball's descriptions already say what happened.
  if (sport === "basketball") return null;
  return PLAY_TITLES[type] ?? titleCase(type.replace(/_/g, " "));
}

type KalshiPlayer = { id: string; name: string; team: 0 | 1 | null; position: string | null; line: Rec };

function kalshiPlayerRows(info: KalshiGameInfo, d: Rec, targets: Map<string, Rec>): KalshiPlayer[] {
  return Object.entries(asRecord(d.player_stats) ?? {}).flatMap(([id, value]) => {
    const line = asRecord(value);
    const target = targets.get(id);
    const name = str(target?.name);
    if (!line || !name) return [];
    const teamId = str(asRecord(target?.details)?.team_id);
    const index = info.sides.findIndex((side) => side.targetId === teamId);
    return [{ id, name, team: index === 0 || index === 1 ? index : null, position: str(asRecord(target?.details)?.position), line }];
  });
}

function kalshiPlayerGroups(info: KalshiGameInfo, players: KalshiPlayer[]): LivePlayerGroup[] {
  const value = (player: KalshiPlayer, key: string) => num(player.line[key]) ?? 0;
  const row = (player: KalshiPlayer, values: (string | number)[]): LivePlayerRow => ({
    id: player.id,
    name: player.name,
    team: player.team,
    position: player.position,
    values: values.map(String),
  });
  const byYards = (key: string) => (left: KalshiPlayer, right: KalshiPlayer) => value(right, key) - value(left, key);

  if (info.sport === "football") {
    const groups: LivePlayerGroup[] = [
      {
        key: "passing",
        label: "Passing",
        columns: ["C/ATT", "YDS", "TD", "INT"],
        rows: players
          .filter((player) => value(player, "passing_attempts") > 0)
          .sort(byYards("passing_yards"))
          .map((player) =>
            row(player, [
              `${value(player, "passing_completions")}/${value(player, "passing_attempts")}`,
              value(player, "passing_yards"),
              value(player, "passing_touchdowns"),
              value(player, "passing_interceptions"),
            ]),
          ),
      },
      {
        key: "rushing",
        label: "Rushing",
        columns: ["CAR", "YDS", "TD", "LNG"],
        rows: players
          .filter((player) => value(player, "rushing_attempts") > 0)
          .sort(byYards("rushing_yards"))
          .map((player) =>
            row(player, [
              value(player, "rushing_attempts"),
              value(player, "rushing_yards"),
              value(player, "rushing_touchdowns"),
              value(player, "longest_rush"),
            ]),
          ),
      },
      {
        key: "receiving",
        label: "Receiving",
        columns: ["REC", "TGT", "YDS", "TD", "LNG"],
        rows: players
          .filter((player) => value(player, "targets") > 0 || value(player, "receptions") > 0)
          .sort(byYards("receiving_yards"))
          .map((player) =>
            row(player, [
              value(player, "receptions"),
              value(player, "targets"),
              value(player, "receiving_yards"),
              value(player, "receiving_touchdowns"),
              value(player, "longest_reception"),
            ]),
          ),
      },
    ];
    return groups.filter((group) => group.rows.length > 0);
  }

  if (info.sport === "basketball") {
    return info.sides.flatMap((side, team): LivePlayerGroup[] => {
      const rows = players
        .filter((player) => player.team === team && (value(player, "minutes") > 0 || player.line.starter === true))
        // Starters first, then by points.
        .sort(
          (left, right) =>
            Number(right.line.starter === true) - Number(left.line.starter === true) ||
            value(right, "points") - value(left, "points"),
        )
        .map((player) =>
          row(player, [
            Math.round(value(player, "minutes")),
            value(player, "points"),
            value(player, "rebounds"),
            value(player, "assists"),
            `${value(player, "field_goals_made")}-${value(player, "field_goals_attempted")}`,
            `${value(player, "three_points_made")}-${value(player, "three_points_attempted")}`,
            value(player, "steals"),
            value(player, "blocks"),
            value(player, "turnovers"),
          ]),
        );
      return rows.length > 0
        ? [
            {
              key: `team-${team}`,
              label: side.team.short ?? side.team.name,
              columns: ["MIN", "PTS", "REB", "AST", "FG", "3PT", "STL", "BLK", "TO"],
              rows,
            },
          ]
        : [];
    });
  }
  return [];
}

function kalshiStats(info: KalshiGameInfo, d: Rec, plays: LivePlay[], players: KalshiPlayer[]): LiveStat[] {
  const [first, second] = info.sides;
  const pair = (read: (key: KalshiKey, team: 0 | 1) => string | null): LiveStat["values"] | null => {
    const values: [string | null, string | null] = [read(first.key, 0), read(second.key, 1)];
    return values[0] == null && values[1] == null ? null : [values[0] ?? "—", values[1] ?? "—"];
  };
  const rows: LiveStat[] = [];
  const add = (label: string, values: LiveStat["values"] | null) => values && rows.push({ label, values });

  if (info.sport === "football") {
    add("Timeouts left", pair((key) => num(d[`${key}_timeouts_remaining`])?.toString() ?? null));
  }

  if (info.sport === "basketball") {
    const sum = (team: 0 | 1, key: string) =>
      players.filter((player) => player.team === team).reduce((total, player) => total + (num(player.line[key]) ?? 0), 0);
    if (players.some((player) => player.team != null)) {
      const shots = (made: string, attempted: string) =>
        pair((_, team) => {
          const hit = sum(team, made);
          const tried = sum(team, attempted);
          return tried > 0 ? `${hit}-${tried} (${Math.round((hit / tried) * 100)}%)` : `${hit}-${tried}`;
        });
      add("Field goals", shots("field_goals_made", "field_goals_attempted"));
      add("Three pointers", shots("three_points_made", "three_points_attempted"));
      for (const [label, key] of [
        ["Rebounds", "rebounds"],
        ["Assists", "assists"],
        ["Steals", "steals"],
        ["Blocks", "blocks"],
        ["Turnovers", "turnovers"],
      ] as const) {
        add(label, pair((_, team) => String(sum(team, key))));
      }
    }
  }

  if (info.sport === "tennis") {
    const line = (key: KalshiKey) => asRecord(d[`${key}_statistics`]);
    const stat = (name: string) => pair((key) => num(line(key)?.[name])?.toString() ?? null);
    add("Aces", stat("aces"));
    add("Double faults", stat("double_faults"));
    add(
      "Break points won",
      pair((key) => {
        const won = num(line(key)?.breakpoints_won);
        const total = num(line(key)?.total_breakpoints);
        return won == null ? null : total != null ? `${won}/${total}` : String(won);
      }),
    );
    add("Service games won", stat("service_games_won"));
    add("Total points won", stat("points_won"));
  }

  if (info.sport === "soccer" && plays.length > 0) {
    const count = (title: string) =>
      pair((_, team) => String(plays.filter((play) => play.team === team && play.title === title).length));
    add("Corners", count("Corner"));
    add("Yellow cards", count("Yellow card"));
    add("Red cards", count("Red card"));
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Polymarket US
// ---------------------------------------------------------------------------

const POLY_SPORTS: [RegExp, Sport][] = [
  [/football/, "football"],
  [/basketball/, "basketball"],
  [/hockey/, "hockey"],
  [/soccer/, "soccer"],
  [/baseball/, "baseball"],
  [/table.?tennis/, "table-tennis"],
  [/tennis/, "tennis"],
  [/cricket/, "cricket"],
  [/ufc|mma|boxing/, "combat"],
  [/cs2|counter|valorant|league.?of.?legends|lol|dota|esport/, "esports"],
];

// A Polymarket US event is a game when it names two teams or carries a game
// state. Null for everything else.
export function polymarketGameRef(event: Rec, eventId: string): GameRef | null {
  const state = asRecord(event.eventState);
  if (asArray(event.teams).length !== 2 && !str(state?.type)) return null;
  const features = asRecord(event.featureAvailability);
  return {
    id: eventId,
    timeline: features?.timeline === true,
    stats: features?.stats === true,
    score: polymarketScore(event),
  };
}

// The score in an event payload's eventState. Events list their teams in
// display order, and the score ("10-3") follows the same order.
export function polymarketScore(event: Rec): LiveScore | null {
  const state = asRecord(event.eventState) ?? {};
  const raw = records(event.teams);
  const names = splitTitle(str(event.title));
  const teamInfo: TeamInfo[] =
    raw.length === 2
      ? raw.map(polymarketTeam)
      : names
        ? names.slice(0, 2).map((name) => ({ id: null, name: String(name), short: null, logo: null, record: null }))
        : [];
  if (teamInfo.length !== 2) return null;

  const sport = sportOf(POLY_SPORTS, str(state.type) ?? str(raw[0]?.league)) ?? "other";
  const scoreText = str(state.score) ?? str(event.score);
  const period = str(state.period) ?? str(event.period);
  const elapsed = str(state.elapsed) ?? str(event.elapsed);
  const live = (state.live ?? event.live) === true;
  const ended = (state.ended ?? event.ended) === true;
  const phase: LivePhase =
    period && /postpon|cancel|^ppd$/i.test(period)
      ? "off"
      : ended
        ? "final"
        : live
          ? period && /^(ht|half|end|break|intermission)/i.test(period)
            ? "break"
            : "live"
          : "pre";
  // Tennis scores every set and the game in play. Its big number is sets won.
  const tennis = sport === "tennis" ? parseTennisScore(scoreText, period, phase === "live" || phase === "break") : null;
  const [scoreA, scoreB] = tennis ? tennis.won : scorePair(scoreText);
  const teams: Pair<LiveTeam> = [
    { ...teamInfo[0], score: phase === "pre" ? null : scoreA, note: null },
    { ...teamInfo[1], score: phase === "pre" ? null : scoreB, note: null },
  ];
  const football = asRecord(state.footballState);
  const drive = asRecord(football?.driveState);
  // Team ids arrive as numbers in some places and text in others.
  const indexOf = (id: unknown) => {
    const wanted = typeof id === "number" ? String(id) : str(id);
    const index = teams.findIndex((team) => team.id != null && team.id === wanted);
    return index === 0 || index === 1 ? index : null;
  };
  const serving = asRecord(state.tennisState)?.servingTeamId;
  const update = asRecord(asRecord(event.metadata)?.latestGameUpdate);

  return {
    sport,
    league: str(raw[0]?.league)?.toUpperCase() ?? str(event.seriesSlug)?.replace(/-\d+$/, "").toUpperCase() ?? null,
    phase,
    status: tennis && phase === "live" ? tennisStatus(period, tennis.sets.length) : polymarketStatus(sport, phase, period, elapsed),
    start: str(event.startTime) ?? str(event.startDate),
    teams,
    possession: phase === "live" ? indexOf(drive?.possessionTeamId ?? serving) : null,
    points: phase === "live" ? (tennis?.points ?? null) : null,
    situation: phase === "live" ? polymarketSituation(state, teams, indexOf) : null,
    periods: tennis ? tennis.sets : padPeriods(sport, polymarketPeriods(state, teams)),
    lastPlay: update ? [str(update.title), str(update.subtitle)].filter(Boolean).join(": ") || null : null,
    delayed: false,
  };
}

// Each period's points, by team id. Polymarket lists the home side first here.
function polymarketPeriods(state: Rec, teams: Pair<LiveTeam>): LivePeriod[] {
  return records(state.periodScores).map((row, index) => {
    const scores = records(row.scores);
    const scoreOf = (team: LiveTeam) => num(scores.find((entry) => str(entry.competitorId) === team.id)?.score);
    return { label: str(row.label) ?? String(index + 1), scores: [scoreOf(teams[0]), scoreOf(teams[1])] };
  });
}

function polymarketTeam(team: Rec): TeamInfo {
  const id = team.id == null ? null : String(team.id);
  return {
    id,
    name: str(team.name) ?? str(team.safeName) ?? str(team.alias) ?? "",
    short: str(team.displayAbbreviation) ?? str(team.abbreviation)?.toUpperCase() ?? null,
    logo: picture(team.logo, team.longIconDark ?? team.shortIconDark),
    record: str(team.record),
  };
}

// Polymarket US writes tennis as each set's games, the set in play last, then
// the game's points after a colon: "6-4, 3-2:15-40". A set won in a tiebreak
// reads "7-6(7-5)". This follows polymarket.us's own reading of it.
export function parseTennisScore(value: string | null, period: string | null, playing: boolean) {
  // "2-1|Decision - Retired" carries how the match ended.
  const text = value?.split("|")[0].trim() ?? "";
  if (!text || period === "NS") return null;
  const [setsPart, pointsPart] = text.split(":");
  const over = !!period && /FT/i.test(period);
  const sets = setsPart
    .split(",")
    .flatMap((part): LivePeriod[] => {
      const tiebreak = part.trim().match(/^(\d+)-(\d+)\((\d+)-(\d+)\)$/);
      if (tiebreak) {
        const [, a, b, c, d] = tiebreak.map(Number);
        return [{ label: "", scores: [a, b], tiebreak: [c, d] }];
      }
      const games = part.trim().match(/^(\d+)-(\d+)$/);
      return games ? [{ label: "", scores: [Number(games[1]), Number(games[2])] }] : [];
    })
    .map((set, index) => ({ ...set, label: String(index + 1) }));
  // A match not started is "0-0".
  const started = !(sets.length === 1 && sets[0].scores[0] === 0 && sets[0].scores[1] === 0 && !pointsPart);
  // In play, the last set is the one being played, unless a tiebreak settled it.
  const current = playing && !over && sets.length > 0 && !sets.at(-1)!.tiebreak;
  const done = current ? sets.slice(0, -1) : sets;
  const won: [number, number] = [
    done.filter((set) => (set.scores[0] ?? 0) > (set.scores[1] ?? 0)).length,
    done.filter((set) => (set.scores[1] ?? 0) > (set.scores[0] ?? 0)).length,
  ];
  const points = pointsPart && !over ? pointsPart.split("-").map((point) => point.trim()) : [];
  return {
    sets: started ? sets : [],
    won,
    points: points.length === 2 && points.every(Boolean) ? (points.map(tennisPoint) as [string, string]) : null,
  };
}

function tennisPoint(point: string) {
  return /^a(d|dv)?$/i.test(point) ? "AD" : point;
}

// "S2" as "Set 2".
function tennisStatus(period: string | null, sets: number) {
  const number = period?.match(/^S(\d+)$/i)?.[1];
  return `Set ${number ?? Math.max(1, sets)}`;
}

function polymarketStatus(sport: Sport, phase: LivePhase, period: string | null, elapsed: string | null) {
  if (phase === "pre") return "";
  if (phase === "off") return "Postponed";
  if (phase === "final") {
    const extra = period?.match(/\b(\d?OT|SO|PEN|AET)\b/i)?.[1];
    return extra ? `Final/${extra.toUpperCase()}` : "Final";
  }
  if (!period) return "Live";
  if (phase === "break") return /^ht$|^half/i.test(period) ? "Halftime" : period;
  // Soccer's period is already the minute ("88'").
  if (/'$/.test(period)) return period;
  if (sport === "soccer" && elapsed && /^\d+$/.test(elapsed)) return `${elapsed}'`;
  return elapsed && !/^0?0:00$/.test(elapsed) ? `${period} ${trimClock(elapsed)}` : period;
}

function polymarketSituation(state: Rec, teams: Pair<LiveTeam>, indexOf: (id: unknown) => 0 | 1 | null) {
  const drive = asRecord(asRecord(state.footballState)?.driveState);
  const down = num(drive?.down);
  if (drive && down != null && down >= 1 && down <= 4) {
    const spot = asRecord(drive.fieldPosition);
    const side = indexOf(spot?.teamId);
    return downAndDistance(down, num(drive.yfd), num(spot?.yard), side == null ? null : teams[side].short);
  }
  const baseball = asRecord(state.baseballState);
  if (baseball) {
    const outs = num(baseball.outs);
    const count = num(baseball.balls) != null && num(baseball.strikes) != null ? `${baseball.balls}-${baseball.strikes}` : null;
    const bases = (["onFirst", "onSecond", "onThird"] as const)
      .filter((base) => baseball[base] === true)
      .map((base) => ({ onFirst: "1st", onSecond: "2nd", onThird: "3rd" })[base]);
    const parts = [
      outs == null ? null : `${outs} out${outs === 1 ? "" : "s"}`,
      count,
      bases.length > 0 ? `On ${bases.join(", ")}` : null,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : null;
  }
  return null;
}

// The scoreboard from the event, with the timeline and box score where
// Polymarket publishes them (NFL games, for now).
export function polymarketGame(score: LiveScore, timeline: unknown, stats: unknown): LiveGame {
  const { plays, drives } = polymarketPlays(score, timeline);
  const box = polymarketBox(score, stats);
  return {
    ...score,
    lastPlay: score.lastPlay ?? (plays[0] ? [plays[0].title, plays[0].text].filter(Boolean).join(": ") : null),
    plays,
    drives: shownDrives(drives, plays),
    stats: box.stats,
    players: box.players,
  };
}

function polymarketPlays(score: LiveScore, payload: unknown): { plays: LivePlay[]; drives: LiveDrive[] } {
  const timeline = asRecord(asRecord(payload)?.timeline);
  if (!timeline) return { plays: [], drives: [] };
  const indexOf = (id: string | null) => {
    const index = score.teams.findIndex((team) => team.id != null && team.id === id);
    return index === 0 || index === 1 ? index : null;
  };
  const home = indexOf(str(asRecord(timeline.home)?.competitorId));
  const away = indexOf(str(asRecord(timeline.away)?.competitorId));

  // Football's groups are its drives. Their scores name the home side first.
  const drives = records(timeline.groups).flatMap((group): LiveDrive[] => {
    const id = str(group.key);
    const football = asRecord(group.football);
    if (!id || !football) return [];
    const homeScore = num(football.homeScore);
    const awayScore = num(football.awayScore);
    return [
      {
        id,
        team: indexOf(str(football.possessionTeamId)),
        result: str(group.title),
        summary: driveSummary(num(football.playCount), num(football.netYards), str(football.timeOfPossessionLabel)),
        score:
          homeScore != null && awayScore != null && home != null
            ? home === 0
              ? [homeScore, awayScore]
              : [awayScore, homeScore]
            : null,
      },
    ];
  });
  const known = new Set(drives.map((drive) => drive.id));

  // Entries arrive oldest first.
  const plays = asArray(timeline.entries).flatMap((item): LivePlay[] => {
    const entry = asRecord(item);
    if (!entry) return [];
    const detail = ["football", "basketball", "hockey", "soccer", "baseball"]
      .map((key) => asRecord(entry[key]))
      .find(Boolean);
    const period = str(detail?.periodLabel);
    const marker = /MARKER/.test(str(entry.displayType) ?? "");
    const title = str(entry.title) ?? (marker && period ? `End of ${period}` : null);
    const text = str(entry.subtitle) ?? "";
    if (!title && !text) return [];
    const side = str(entry.competitor) ?? "";
    return [
      {
        id: str(entry.id) ?? `${period}-${str(entry.time)}`,
        period,
        clock: marker ? null : str(detail?.clockLabel),
        title,
        text,
        team: /HOME/.test(side) ? home : /AWAY/.test(side) ? away : null,
        score: null,
        scoring: entry.showInScoringPlays === true,
        drive: known.has(str(entry.groupKey) ?? "") ? str(entry.groupKey) : null,
      },
    ];
  });
  return { plays: plays.reverse().slice(0, MAX_PLAYS), drives };
}

function polymarketBox(score: LiveScore, payload: unknown): { stats: LiveStat[]; players: LivePlayerGroup[] } {
  const statistics = asRecord(asRecord(payload)?.statistics);
  const competitors = records(asRecord(statistics?.totals)?.competitors);
  const sides = score.teams.map(
    (team) => competitors.find((competitor) => team.id != null && str(competitor.competitorId) === team.id) ?? null,
  );
  if (!sides[0] && !sides[1]) return { stats: [], players: [] };

  const stats: LiveStat[] = [];
  const totals = sides.map((side) => asRecord(side?.football));
  if (totals[0] || totals[1]) {
    const read = (format: (line: Rec) => string | null) => {
      const values = totals.map((line) => (line ? format(line) : null));
      return values[0] == null && values[1] == null ? null : ([values[0] ?? "—", values[1] ?? "—"] as LiveStat["values"]);
    };
    const count = (key: string) => (line: Rec) => num(line[key])?.toString() ?? null;
    const ratio = (made: string, tried: string) => (line: Rec) =>
      num(line[made]) != null && num(line[tried]) != null ? `${num(line[made])}/${num(line[tried])}` : null;
    const pairOf = (first: string, second: string) => (line: Rec) =>
      num(line[first]) != null ? `${num(line[first])}-${num(line[second]) ?? 0}` : null;
    for (const [label, format] of [
      ["Total yards", count("totalYards")],
      ["Passing yards", (line: Rec) => count("passingNetYards")(line) ?? count("passingYards")(line)],
      ["Rushing yards", count("rushingYards")],
      ["First downs", count("firstDowns")],
      ["3rd down", ratio("thirdDownConversions", "thirdDownAttempts")],
      ["4th down", ratio("fourthDownConversions", "fourthDownAttempts")],
      ["Red zone", ratio("redZoneSuccesses", "redZoneAttempts")],
      ["Turnovers", count("turnovers")],
      ["Sacked", pairOf("timesSacked", "sackYardsLost")],
      ["Penalties", pairOf("penalties", "penaltyYards")],
      ["Possession", (line: Rec) => duration(str(line.possessionTime))],
    ] as const) {
      const values = read(format);
      if (values) stats.push({ label, values });
    }
  }

  const players: LivePlayerGroup[] = [];
  const order = asArray(statistics?.playerGroups).flatMap((item) => {
    const group = asRecord(item);
    const key = str(group?.key);
    return key ? [{ key, label: str(group?.label) ?? titleCase(key) }] : [];
  });
  for (const { key, label } of order) {
    const layout = POLY_PLAYER_COLUMNS[key];
    if (!layout) continue;
    const rows = sides.flatMap((side, team) =>
      asArray(side?.players).flatMap((item): (LivePlayerRow & { rank: number })[] => {
        const player = asRecord(item);
        const line = asRecord(player?.football);
        const name = str(player?.name);
        if (!player || !line || !name || str(player.group) !== key) return [];
        return [
          {
            id: `${key}-${str(player.playerId) ?? name}`,
            name,
            team: team === 0 || team === 1 ? team : null,
            position: str(player.position),
            values: layout.values(line),
            rank: num(line[layout.rank]) ?? 0,
          },
        ];
      }),
    );
    rows.sort((left, right) => right.rank - left.rank);
    if (rows.length > 0) players.push({ key, label, columns: layout.columns, rows: rows.map(({ rank: _rank, ...row }) => row) });
  }
  return { stats, players };
}

const POLY_PLAYER_COLUMNS: Record<string, { columns: string[]; rank: string; values: (line: Rec) => string[] }> = {
  passing: {
    columns: ["C/ATT", "YDS", "TD", "INT"],
    rank: "passingYards",
    values: (line) => [
      `${num(line.passingCompletions) ?? 0}/${num(line.passingAttempts) ?? 0}`,
      stat(line.passingYards),
      stat(line.passingTouchdowns),
      stat(line.passingInterceptions),
    ],
  },
  rushing: {
    columns: ["CAR", "YDS", "AVG", "TD"],
    rank: "rushingYards",
    values: (line) => [
      stat(line.rushingAttempts),
      stat(line.rushingYards),
      stat(line.rushingAvgYards, 1),
      stat(line.rushingTouchdowns),
    ],
  },
  receiving: {
    columns: ["REC", "TGT", "YDS", "TD"],
    rank: "receivingYards",
    values: (line) => [
      stat(line.receptions),
      stat(line.receivingTargets),
      stat(line.receivingYards),
      stat(line.receivingTouchdowns),
    ],
  },
  kicking: {
    columns: ["FG", "50+"],
    rank: "fieldGoalsMade",
    values: (line) => [`${num(line.fieldGoalsMade) ?? 0}/${num(line.fieldGoalsAttempted) ?? 0}`, stat(line.fieldGoalsMade50)],
  },
};

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

// Whether there is a score to show: a game underway or over. Pages rendered on
// the server call it, so it lives here rather than beside the components.
export function hasScore(score: LiveScore | null | undefined): score is LiveScore {
  return score != null && score.phase !== "pre" && score.teams.some((team) => team.score != null);
}

export function periodLabel(sport: Sport, number: number, kind?: string | null): string {
  const overtime = (extra: number) => (extra === 1 ? "OT" : `${extra}OT`);
  switch (sport) {
    case "football":
      return number <= 4 ? `Q${number}` : overtime(number - 4);
    case "basketball": {
      const halves = /half/i.test(kind ?? "");
      const regulation = halves ? 2 : 4;
      if (number > regulation) return overtime(number - regulation);
      return halves ? `H${number}` : `Q${number}`;
    }
    case "hockey":
      return number <= 3 ? `P${number}` : number === 5 ? "SO" : overtime(number - 3);
    case "soccer":
      return number === 1 ? "1H" : number === 2 ? "2H" : number <= 4 ? `ET${number - 2}` : "PEN";
    case "rugby":
      return number <= 2 ? `H${number}` : overtime(number - 2);
    default:
      return String(number);
  }
}

// Whether a final period number means the game went past regulation.
function isExtra(sport: Sport, number: number, kind: string | null) {
  if (sport === "football") return number > 4;
  if (sport === "basketball") return number > (/half/i.test(kind ?? "") ? 2 : 4);
  if (sport === "hockey") return number > 3;
  return false;
}

// Each period's points, from the score after its last play. Plays are newest first.
export function periodsFromPlays(plays: LivePlay[]): LivePeriod[] {
  const ends = new Map<string, [number, number]>();
  for (const play of [...plays].reverse()) {
    if (play.period && play.score) ends.set(play.period, play.score);
  }
  let before: [number, number] = [0, 0];
  return [...ends].map(([label, end]) => {
    const scores: [number, number] = [end[0] - before[0], end[1] - before[1]];
    before = end;
    return { label, scores };
  });
}

const REGULATION: Partial<Record<Sport, string[]>> = {
  football: ["Q1", "Q2", "Q3", "Q4"],
  hockey: ["P1", "P2", "P3"],
};

// Adds the regulation periods not yet played, so the line score keeps its shape.
export function padPeriods(sport: Sport, periods: LivePeriod[]): LivePeriod[] {
  const halves = periods.some((period) => /^H\d$/.test(period.label));
  const labels =
    sport === "basketball" ? (halves ? ["H1", "H2"] : ["Q1", "Q2", "Q3", "Q4"]) : (REGULATION[sport] ?? []);
  if (labels.length === 0 || periods.length === 0) return periods;
  const regulation = labels.map(
    (label): LivePeriod => periods.find((period) => period.label === label) ?? { label, scores: [null, null] },
  );
  // Overtimes and shootouts follow regulation.
  return [...regulation, ...periods.filter((period) => !labels.includes(period.label))];
}

function downAndDistance(down: number, distance: number | string | null, yard: number | null, side: string | null) {
  const call = `${ordinal(down)} & ${distance ?? "?"}`;
  if (yard == null) return call;
  const spot = yard === 50 ? "Midfield" : side ? `${side} ${yard}` : `${yard}`;
  return `${call} · ${spot}`;
}

// "HOU Texans at LA Chargers" names the visitors first. "A vs B" names the
// home side first, as soccer and Polymarket US title games.
export function splitTitle(title: string | null): [string, string, boolean] | null {
  if (!title) return null;
  const at = title.split(/\s+(?:at|@)\s+/);
  if (at.length === 2 && at[0] && at[1]) return [at[0].trim(), at[1].trim(), true];
  const versus = title.split(/\s+(?:vs\.?|v\.?)\s+/i);
  if (versus.length === 2 && versus[0] && versus[1]) return [versus[0].trim(), versus[1].trim(), false];
  return null;
}

function sportOf(table: [RegExp, Sport][], value: string | null): Sport | null {
  if (!value) return null;
  const lower = value.toLowerCase();
  return table.find(([pattern]) => pattern.test(lower))?.[1] ?? null;
}

function scorePair(value: string | null): [number | null, number | null] {
  const match = value?.match(/^\s*(\d+)\s*[-–:]\s*(\d+)\s*$/);
  return match ? [Number(match[1]), Number(match[2])] : [null, null];
}

// "00:47" as "0:47".
function trimClock(clock: string) {
  return clock.replace(/^0(\d:)/, "$1");
}

// "394s" as "6:34".
function duration(value: string | null) {
  const seconds = Number(value?.replace(/s$/, ""));
  if (!value || !Number.isFinite(seconds)) return null;
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
}

function ordinal(value: number) {
  const suffix = value % 100 >= 11 && value % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[value % 10] ?? "th");
  return `${value}${suffix}`;
}

function titleCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function stat(value: unknown, digits = 0) {
  const parsed = num(value);
  if (parsed == null) return "0";
  return digits > 0 && !Number.isInteger(parsed) ? parsed.toFixed(digits) : String(Math.round(parsed));
}

// A picture from https addresses only, with its dark version where that differs.
function picture(light: unknown, dark?: unknown): Picture | null {
  const src = imageUrl(light) ?? imageUrl(dark);
  if (!src) return null;
  const alternate = imageUrl(dark);
  return { src, dark: alternate && alternate !== src ? alternate : null };
}

function imageUrl(value: unknown) {
  const text = str(value);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Rec | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Rec;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

// The objects in a list. Anything else in it is dropped.
function records(value: unknown): Rec[] {
  return asArray(value).flatMap((item) => {
    const record = asRecord(item);
    return record ? [record] : [];
  });
}

function str(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function num(value: unknown) {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}
