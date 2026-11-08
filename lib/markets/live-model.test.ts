import { describe, expect, it } from "vitest";
import {
  kalshiGame,
  kalshiScore,
  padPeriods,
  parseKalshiLive,
  parseKalshiMilestone,
  parseTennisScore,
  periodLabel,
  polymarketGame,
  polymarketGameRef,
  polymarketScore,
  splitTitle,
  withKalshiTeams,
  type KalshiGameInfo,
} from "./live-model";
import { parseKalshiSearch, parsePolymarketEvent } from "./model";

// Trimmed from live Kalshi and Polymarket US payloads (Nov 8, 2026).

const HOU = "96edbad3-1be5-4528-a3ed-c6e0c28c5fa0";
const LAC = "611e3786-3bfe-4919-bbd5-bc70fc13d827";
const PHI = "0554528d-586b-461f-827b-801cf93e8a8e";
const CHI = "65f0250b-455d-43d7-b7dc-7d321bdf9abc";

const teams = new Map<string, Record<string, unknown>>([
  [
    HOU,
    {
      id: HOU,
      name: "Houston",
      details: {
        abbreviation: "HOU",
        team_name: "HOU Texans",
        image_url: "https://assets.kalshi.com/structured_targets/NFL_HOU.webp",
        season_standings: [{ year: 2026, season_type: "REG", wins: 2, losses: 5, ties: 0 }],
      },
    },
  ],
  [
    LAC,
    {
      id: LAC,
      name: "Los Angeles C",
      details: {
        abbreviation: "LAC",
        team_name: "LA Chargers",
        season_standings: [{ year: 2026, season_type: "REG", wins: 0, losses: 7, ties: 0 }],
      },
    },
  ],
  [
    PHI,
    {
      id: PHI,
      name: "PHI 76ers",
      details: {
        abbreviation: "PHI",
        team_name: "PHI 76ers",
        // Newest season first, then last season's.
        season_standings: [
          { year: 2026, wins: 8, losses: 2 },
          { year: 2025, wins: 45, losses: 37 },
        ],
      },
    },
  ],
  [CHI, { id: CHI, name: "CHI Bulls", details: { abbreviation: "CHI", team_name: "CHI Bulls" } }],
]);

function nflInfo(): KalshiGameInfo {
  const milestone = parseKalshiMilestone({
    milestone: {
      id: "3542cd4e-63d5-4fc8-b127-598558fa8bd8",
      type: "football_game",
      title: "HOU Texans at LA Chargers",
      start_date: "2026-11-08T21:05:00Z",
      details: { away_team_id: HOU, home_team_id: LAC, league: "NFL" },
    },
  });
  return withKalshiTeams(milestone!, teams);
}

function nbaInfo(): KalshiGameInfo {
  const milestone = parseKalshiMilestone({
    milestone: {
      type: "basketball_game",
      title: "PHI 76ers at CHI Bulls",
      details: { away_team_id: PHI, home_team_id: CHI, league: "NBA" },
    },
  });
  return withKalshiTeams(milestone!, teams);
}

const nflLive = {
  live_data: {
    type: "football_game",
    milestone_id: "3542cd4e-63d5-4fc8-b127-598558fa8bd8",
    details: {
      away_points: 10,
      home_points: 3,
      quarter: 2,
      clock: "12:19",
      status: "inprogress",
      widget_status: "live",
      away_timeouts_remaining: 3,
      home_timeouts_remaining: 2,
      situation: { down: 1, yfd: 10, yardline: 38, possession_team_id: LAC, side_team_id: HOU, goal_to_go: false },
      last_play: { description: "J.Herbert pass complete to the right to O.Gadsden for 7 yards to the HOU 38." },
    },
  },
};

// Periods newest first, drives newest first, plays newest first.
const nflPbp = {
  pbp: {
    periods: [
      {
        period_number: 2,
        period_type: "quarter",
        events: [
          {
            type: "football_drive",
            drive_id: "d4",
            end_reason: "",
            play_count: 3,
            gain: 18,
            possession: LAC,
            away_points: 10,
            home_points: 3,
            plays: [
              {
                play_id: "p40",
                sequence: 40,
                clock: "12:19",
                description: "J.Herbert pass complete to O.Gadsden for 7 yards.",
                play_type: "pass",
                possession: LAC,
                away_points: 10,
                home_points: 3,
              },
            ],
          },
        ],
      },
      {
        period_number: 1,
        period_type: "quarter",
        events: [
          {
            type: "football_drive",
            drive_id: "d3",
            end_reason: "Field Goal",
            play_count: 8,
            gain: 26,
            possession: HOU,
            away_points: 10,
            home_points: 3,
            plays: [
              {
                play_id: "p32",
                sequence: 32,
                clock: "3:16",
                description: "K.Fairbairn 56 yard field goal attempt is GOOD.",
                play_type: "field_goal",
                possession: HOU,
                away_points: 10,
                home_points: 3,
              },
            ],
          },
          {
            type: "football_drive",
            drive_id: "d2",
            end_reason: "Field Goal",
            play_count: 9,
            gain: 34,
            possession: LAC,
            away_points: 7,
            home_points: 3,
            plays: [
              {
                play_id: "p22",
                sequence: 22,
                clock: "6:19",
                description: "C.Dicker 52 yard field goal attempt is GOOD.",
                play_type: "field_goal",
                possession: LAC,
                away_points: 7,
                home_points: 3,
              },
              {
                play_id: "p20",
                sequence: 20,
                clock: "6:40",
                description: "C.Dicker 60 yard field goal attempt is NO GOOD.",
                play_type: "field_goal",
                possession: LAC,
                away_points: 7,
                home_points: 0,
              },
            ],
          },
          {
            type: "football_drive",
            drive_id: "d1",
            end_reason: "Touchdown",
            play_count: 1,
            gain: 73,
            possession: HOU,
            away_points: 7,
            home_points: 0,
            plays: [
              {
                play_id: "p12",
                sequence: 12,
                clock: "10:16",
                description: "K.Fairbairn extra point is GOOD.",
                play_type: "extra_point",
                possession: HOU,
                away_points: 7,
                home_points: 0,
              },
              {
                play_id: "p11",
                sequence: 11,
                clock: "10:21",
                description: "C.Stroud pass complete to X.Hutchinson for 17 yards. TOUCHDOWN.",
                play_type: "pass",
                possession: HOU,
                away_points: 6,
                home_points: 0,
              },
            ],
          },
        ],
      },
    ],
  },
};

describe("titles and periods", () => {
  it("reads who is home from how the venue titles the game", () => {
    expect(splitTitle("HOU Texans at LA Chargers")).toEqual(["HOU Texans", "LA Chargers", true]);
    expect(splitTitle("Fiorentina vs Juventus")).toEqual(["Fiorentina", "Juventus", false]);
    expect(splitTitle("HOU Texans vs. LA Chargers")).toEqual(["HOU Texans", "LA Chargers", false]);
    expect(splitTitle("Who will win the Super Bowl?")).toBeNull();
  });

  it("names periods by sport", () => {
    expect(periodLabel("football", 2)).toBe("Q2");
    expect(periodLabel("football", 5)).toBe("OT");
    expect(periodLabel("basketball", 2, "half")).toBe("H2");
    expect(periodLabel("basketball", 6, "quarter")).toBe("2OT");
    expect(periodLabel("hockey", 4)).toBe("OT");
    expect(periodLabel("hockey", 5)).toBe("SO");
    expect(periodLabel("soccer", 2)).toBe("2H");
  });

  it("keeps regulation's shape in the line score", () => {
    expect(padPeriods("hockey", [{ label: "P1", scores: [1, 0] }]).map((period) => period.label)).toEqual([
      "P1",
      "P2",
      "P3",
    ]);
    expect(padPeriods("football", [])).toEqual([]);
  });
});

describe("kalshi games", () => {
  it("lists the visitors first and names teams from structured targets", () => {
    const info = nflInfo();
    expect(info.sides.map((side) => [side.key, side.team.short, side.team.name, side.team.record])).toEqual([
      ["away", "HOU", "HOU Texans", "2-5"],
      ["home", "LAC", "LA Chargers", "0-7"],
    ]);
    expect(nbaInfo().sides[0].team.record).toBe("8-2");
  });

  it("puts the home side first in a soccer title, and players in tennis", () => {
    const soccer = parseKalshiMilestone({
      type: "soccer_tournament_multi_leg",
      title: "Fiorentina vs Juventus",
      details: { home_team_id: "fio", away_team_id: "juv" },
    });
    expect(soccer?.sides.map((side) => [side.key, side.fallback])).toEqual([
      ["home", "Fiorentina"],
      ["away", "Juventus"],
    ]);
    const tennis = parseKalshiMilestone({
      type: "tennis_tournament_singles",
      title: "Stefan Kozlov vs Aidan Mayo",
      details: { first_competitor_id: "koz", second_competitor_id: "mayo", tour: "ATP Challenger" },
    });
    expect(tennis?.sides.map((side) => side.key)).toEqual(["competitor1", "competitor2"]);
    expect(tennis?.league).toBe("ATP Challenger");
    expect(parseKalshiMilestone({ type: "political_race", title: "Wyoming at large" })).toBeNull();
  });

  it("reads the score, clock, possession and down and distance", () => {
    const score = kalshiScore(nflInfo(), parseKalshiLive(nflLive)!)!;
    expect(score.phase).toBe("live");
    expect(score.status).toBe("Q2 12:19");
    expect(score.teams.map((team) => team.score)).toEqual([10, 3]);
    expect(score.possession).toBe(1);
    expect(score.situation).toBe("1st & 10 · HOU 38");
    expect(score.lastPlay).toMatch(/^J\.Herbert/);
  });

  it("names breaks, quarter ends and finals", () => {
    const status = (details: Record<string, unknown>) =>
      kalshiScore(nflInfo(), { type: "football_game", details: { away_points: 0, home_points: 0, ...details } })!;
    expect(status({ status: "halftime", widget_status: "live", quarter: 2 }).status).toBe("Halftime");
    expect(status({ status: "halftime", widget_status: "live", quarter: 2 }).phase).toBe("break");
    expect(status({ status: "inprogress", quarter: 1, clock: "00:00" }).status).toBe("End Q1");
    expect(status({ status: "closed", widget_status: "finished", quarter: 4 }).status).toBe("Final");
    expect(status({ status: "closed", widget_status: "finished", quarter: 5 }).status).toBe("Final/OT");
    expect(status({ status: "scheduled" }).phase).toBe("pre");
    expect(status({ status: "postponed" }).phase).toBe("off");
    // A live game's possession is not shown once it is over.
    expect(status({ status: "closed", situation: { possession_team_id: LAC } }).possession).toBeNull();
  });

  it("orders plays newest first, names scoring plays, and builds the line score", () => {
    const game = kalshiGame(nflInfo(), parseKalshiLive(nflLive)!, nflPbp, new Map())!;
    expect(game.plays.map((play) => play.id)).toEqual(["p40", "p32", "p22", "p20", "p12", "p11"]);
    expect(game.plays.filter((play) => play.scoring).map((play) => play.title)).toEqual([
      "Field goal",
      "Field goal",
      "Extra point",
      "Touchdown",
    ]);
    // A missed kick is not a score.
    expect(game.plays.find((play) => play.id === "p20")?.scoring).toBe(false);
    expect(game.plays[0]).toMatchObject({ period: "Q2", clock: "12:19", team: 1, score: [10, 3] });
    expect(game.periods).toEqual([
      { label: "Q1", scores: [10, 3] },
      { label: "Q2", scores: [0, 0] },
      { label: "Q3", scores: [null, null] },
      { label: "Q4", scores: [null, null] },
    ]);
    expect(game.stats).toEqual([{ label: "Timeouts left", values: ["3", "2"] }]);
  });

  it("groups football plays into drives, newest first", () => {
    const game = kalshiGame(nflInfo(), parseKalshiLive(nflLive)!, nflPbp, new Map())!;
    expect(game.plays.map((play) => play.drive)).toEqual(["d4", "d3", "d2", "d2", "d1", "d1"]);
    expect(game.drives).toEqual([
      // The drive underway has no result yet.
      { id: "d4", team: 1, result: null, summary: "3 plays · 18 yds", score: [10, 3] },
      { id: "d3", team: 0, result: "Field Goal", summary: "8 plays · 26 yds", score: [10, 3] },
      { id: "d2", team: 1, result: "Field Goal", summary: "9 plays · 34 yds", score: [7, 3] },
      { id: "d1", team: 0, result: "Touchdown", summary: "1 play · 73 yds", score: [7, 0] },
    ]);
  });

  it("credits basketball plays to the team that made them, and only made shots score", () => {
    const players = new Map<string, Record<string, unknown>>([
      ["maxey", { name: "Tyrese Maxey", details: { team_id: PHI, position: "G" } }],
      ["buzelis", { name: "Matas Buzelis", details: { team_id: CHI, position: "F" } }],
      ["bench", { name: "Bench Player", details: { team_id: CHI } }],
    ]);
    const live = {
      type: "basketball_game",
      details: {
        away_points: 71,
        home_points: 68,
        period: 3,
        period_type: "quarter",
        period_remaining_time: "10:09",
        possession: "away",
        status: "inprogress",
        widget_status: "live",
        player_stats: {
          maxey: { minutes: 26.4, points: 21, rebounds: 3, assists: 5, field_goals_made: 8, field_goals_attempted: 15, starter: true },
          buzelis: { minutes: 24, points: 14, rebounds: 6, assists: 1, field_goals_made: 5, field_goals_attempted: 9, starter: true },
          bench: { minutes: 0, points: 0, starter: false },
        },
      },
    };
    const pbp = {
      pbp: {
        periods: [
          {
            period_number: 3,
            period_type: "quarter",
            events: [
              // The feed skipped PHI's basket between these two.
              { play_id: "b3", sequence: 3, clock: "10:10", description: "CHI misses a two-point shot.", event_type: "twopointmiss", attribution: CHI, possession: CHI, away_points: 71, home_points: 68 },
              { play_id: "b1", sequence: 1, clock: "10:41", description: "M.Buzelis makes a three-point shot.", event_type: "threepointmade", attribution: CHI, possession: PHI, away_points: 68, home_points: 68 },
            ],
          },
        ],
      },
    };
    const game = kalshiGame(nbaInfo(), live, pbp, players)!;
    expect(game.status).toBe("Q3 10:09");
    expect(game.possession).toBe(0);
    expect(game.plays.map((play) => [play.id, play.team, play.scoring, play.title])).toEqual([
      ["b3", 1, false, null],
      ["b1", 1, true, null],
    ]);
    expect(game.players.map((group) => [group.label, group.rows.map((row) => row.name)])).toEqual([
      ["PHI", ["Tyrese Maxey"]],
      ["CHI", ["Matas Buzelis"]],
    ]);
    expect(game.players[0].rows[0].values.slice(0, 5)).toEqual(["26", "21", "3", "5", "8-15"]);
    expect(game.stats[0]).toEqual({ label: "Field goals", values: ["8-15 (53%)", "5-9 (56%)"] });
  });

  it("reads soccer halves, the match minute and goals", () => {
    const info = withKalshiTeams(
      parseKalshiMilestone({
        type: "soccer_tournament_multi_leg",
        title: "Fiorentina vs Juventus",
        details: { home_team_id: "fio", away_team_id: "juv", league: "Serie A" },
      })!,
      new Map(),
    );
    const live = {
      type: "soccer_tournament_multi_leg",
      details: {
        home_same_game_score: 2,
        away_same_game_score: 2,
        // The tie's aggregate is not this game's score.
        home_aggregate_score: 3,
        status: "live",
        match_status: "2nd_half",
        status_text: "2nd - 87'",
        period_scores: [
          { number: 1, home_score: 1, away_score: 1 },
          { number: 2, home_score: 1, away_score: 1 },
        ],
      },
    };
    const pbp = {
      pbp: {
        periods: [
          {
            period_number: 2,
            events: [
              { id: "s2", match_time: 87, stoppage_time: 0, competitor: "home", description: "Fiorentina: Corner", event_type: "corner_kick" },
              { id: "s1", match_time: 54, stoppage_time: 0, competitor: "away", description: "Goal for Juventus", event_type: "score_change" },
            ],
          },
        ],
      },
    };
    const game = kalshiGame(info, live, pbp, new Map())!;
    expect(game.teams.map((team) => [team.name, team.score])).toEqual([
      ["Fiorentina", 2],
      ["Juventus", 2],
    ]);
    expect(game.status).toBe("2nd · 87'");
    expect(game.periods.map((period) => [period.label, period.scores])).toEqual([
      ["1H", [1, 1]],
      ["2H", [1, 1]],
    ]);
    expect(game.plays.map((play) => [play.clock, play.title, play.team, play.scoring])).toEqual([
      ["87'", "Corner", 0, false],
      ["54'", "Goal", 1, true],
    ]);
    expect(game.stats.find((stat) => stat.label === "Corners")?.values).toEqual(["1", "0"]);
  });
});

const polyTeams = [
  { id: 60, name: "Houston Texans", displayAbbreviation: "HOU", record: "2-5", logo: "https://polymarket-upload.s3.us-east-2.amazonaws.com/hou.png", league: "nfl" },
  { id: 65, name: "Los Angeles Chargers", displayAbbreviation: "LAC", record: "0-7", logo: "https://polymarket-upload.s3.us-east-2.amazonaws.com/lac.png", league: "nfl" },
];

const polyEvent = {
  id: 189205,
  title: "HOU Texans vs. LA Chargers",
  category: "sports",
  startTime: "2026-11-08T21:05:00Z",
  teams: polyTeams,
  featureAvailability: { lineups: true, timeline: true, stats: true },
  eventState: {
    type: "football",
    score: "10-3",
    period: "Q2",
    elapsed: "12:05",
    live: true,
    ended: false,
    footballState: {
      driveState: { down: 1, yfd: 10, possessionTeamId: "65", fieldPosition: { teamId: "60", yard: 38 } },
    },
    // Home side first here, unlike the teams list.
    periodScores: [
      { number: 1, label: "Q1", scores: [{ competitorId: "65", score: 3 }, { competitorId: "60", score: 10 }] },
      { number: 2, label: "Q2", scores: [{ competitorId: "65", score: 0 }, { competitorId: "60", score: 0 }] },
    ],
  },
  markets: [],
};

describe("polymarket games", () => {
  it("reads the score in the teams' order, with possession and the line score", () => {
    const score = polymarketScore(polyEvent)!;
    expect(score).toMatchObject({ sport: "football", league: "NFL", phase: "live", status: "Q2 12:05", possession: 1 });
    expect(score.teams.map((team) => [team.id, team.short, team.score])).toEqual([
      ["60", "HOU", 10],
      ["65", "LAC", 3],
    ]);
    expect(score.situation).toBe("1st & 10 · HOU 38");
    expect(score.periods.slice(0, 2)).toEqual([
      { label: "Q1", scores: [10, 3] },
      { label: "Q2", scores: [0, 0] },
    ]);
  });

  it("reads the minute, breaks, finals and games not started", () => {
    const state = (eventState: Record<string, unknown>) => polymarketScore({ ...polyEvent, eventState })!;
    const soccer = state({ type: "soccer", score: "1-2", period: "88'", elapsed: "88", live: true });
    expect(soccer.status).toBe("88'");
    expect(state({ type: "basketball", score: "68-61", period: "End Q2", elapsed: "", live: true })).toMatchObject({
      phase: "break",
      status: "End Q2",
    });
    expect(state({ type: "football", score: "24-27", period: "F/OT", ended: true }).status).toBe("Final/OT");
    const pre = polymarketScore({ ...polyEvent, eventState: {} })!;
    expect(pre.phase).toBe("pre");
    expect(pre.teams.map((team) => team.score)).toEqual([null, null]);
  });

  it("is a game only when it names two teams or carries a game state", () => {
    expect(polymarketGameRef({ title: "Fed decision in December?", teams: [] }, "1")).toBeNull();
    expect(polymarketGameRef(polyEvent, "189205")).toMatchObject({ id: "189205", timeline: true, stats: true });
  });

  it("turns the timeline into plays, newest first, and reads the box score", () => {
    const timeline = {
      id: 189205,
      timeline: {
        home: { competitorId: "65" },
        away: { competitorId: "60" },
        groups: [
          { key: "g1", title: "Touchdown", football: { possessionTeamId: "60", playCount: 8, netYards: 73, timeOfPossessionLabel: "4:44", homeScore: 0, awayScore: 7 } },
          { key: "g2", title: "", football: { possessionTeamId: "65", playCount: 1, netYards: -3, timeOfPossessionLabel: "0:40", homeScore: 3, awayScore: 10 } },
        ],
        // Oldest first.
        entries: [
          { id: "t1", groupKey: "g1", competitor: "TEAM_QUALIFIER_AWAY", football: { clockLabel: "10:21", periodLabel: "Q1" }, title: "17 yard TD pass", subtitle: "C.Stroud pass deep middle complete. TOUCHDOWN.", displayType: "TIMELINE_ENTRY_DISPLAY_TYPE_PLAY", showInScoringPlays: true },
          { id: "t2", competitor: "TEAM_QUALIFIER_UNSPECIFIED", football: { clockLabel: "0:00", periodLabel: "Q1" }, title: "", subtitle: "", displayType: "TIMELINE_ENTRY_DISPLAY_TYPE_MARKER" },
          { id: "t3", groupKey: "g2", competitor: "TEAM_QUALIFIER_HOME", football: { clockLabel: "12:56", periodLabel: "Q2" }, title: "−3 yard run", subtitle: "K.Vidal rushed for -3 yards.", displayType: "TIMELINE_ENTRY_DISPLAY_TYPE_PLAY" },
        ],
      },
    };
    const stats = {
      statistics: {
        playerGroups: [
          { key: "passing", label: "Passing" },
          { key: "rushing", label: "Rushing" },
        ],
        totals: {
          competitors: [
            {
              competitorId: "65",
              football: { totalYards: 71, passingNetYards: 46, rushingYards: 25, thirdDownConversions: 3, thirdDownAttempts: 5, possessionTime: "394s" },
              players: [{ playerId: "4448", name: "Justin Herbert", position: "QB", group: "passing", football: { passingCompletions: 5, passingAttempts: 8, passingYards: 46, passingTouchdowns: 0, passingInterceptions: 0 } }],
            },
            {
              competitorId: "60",
              football: { totalYards: 93, passingNetYards: 68, rushingYards: 25, thirdDownConversions: 2, thirdDownAttempts: 4, possessionTime: "506s" },
              players: [{ playerId: "1", name: "C.J. Stroud", position: "QB", group: "passing", football: { passingCompletions: 7, passingAttempts: 10, passingYards: 68, passingTouchdowns: 1, passingInterceptions: 0 } }],
            },
          ],
        },
      },
    };
    const game = polymarketGame(polymarketScore(polyEvent)!, timeline, stats);
    expect(game.plays.map((play) => [play.id, play.title, play.team, play.scoring])).toEqual([
      ["t3", "−3 yard run", 1, false],
      ["t2", "End of Q1", null, false],
      ["t1", "17 yard TD pass", 0, true],
    ]);
    expect(game.lastPlay).toBe("−3 yard run: K.Vidal rushed for -3 yards.");
    // Drive scores come home side first; the game shows the visitors first.
    expect(game.plays.map((play) => play.drive)).toEqual(["g2", null, "g1"]);
    expect(game.drives).toEqual([
      { id: "g2", team: 1, result: null, summary: "1 play · −3 yds · 0:40", score: [10, 3] },
      { id: "g1", team: 0, result: "Touchdown", summary: "8 plays · 73 yds · 4:44", score: [7, 0] },
    ]);
    expect(game.stats.find((stat) => stat.label === "Total yards")?.values).toEqual(["93", "71"]);
    expect(game.stats.find((stat) => stat.label === "3rd down")?.values).toEqual(["2/4", "3/5"]);
    expect(game.stats.find((stat) => stat.label === "Possession")?.values).toEqual(["8:26", "6:34"]);
    // Rushing has no rows, so only passing shows.
    expect(game.players).toEqual([
      {
        key: "passing",
        label: "Passing",
        columns: ["C/ATT", "YDS", "TD", "INT"],
        rows: [
          { id: "passing-1", name: "C.J. Stroud", team: 0, position: "QB", values: ["7/10", "68", "1", "0"] },
          { id: "passing-4448", name: "Justin Herbert", team: 1, position: "QB", values: ["5/8", "46", "0", "0"] },
        ],
      },
    ]);
  });
});

describe("events and their games", () => {
  it("links a Kalshi sports event to its milestone from search", () => {
    const [event] = parseKalshiSearch({
      current_page: [
        {
          event_ticker: "KXNFLGAME-26NOV08HOULAC",
          event_title: "HOU Texans vs LA Chargers",
          category: "Sports",
          milestone_id: "3542cd4e-63d5-4fc8-b127-598558fa8bd8",
          markets: [{ ticker: "KXNFLGAME-26NOV08HOULAC-HOU", yes_subtitle: "HOU Texans", yes_bid_dollars: "0.8000" }],
        },
      ],
    });
    expect(event.game).toEqual({ id: "3542cd4e-63d5-4fc8-b127-598558fa8bd8", timeline: true, stats: true, score: null });
    // Elections have milestones too, but no scoreboard.
    const [election] = parseKalshiSearch({
      current_page: [
        {
          event_ticker: "KXSENATEWY-26",
          event_title: "Wyoming Senate",
          category: "Elections",
          milestone_id: "57b848df-8fd7-5caf-b553-ef0cb46cac6b",
          markets: [{ ticker: "KXSENATEWY-26-R", yes_subtitle: "Republican", yes_bid_dollars: "0.9000" }],
        },
      ],
    });
    expect(election.game).toBeNull();
  });

  it("carries a Polymarket game's score on the event", () => {
    const event = parsePolymarketEvent({
      event: { ...polyEvent, markets: [{ slug: "nfl-hou-lac", title: "HOU Texans", bestBidQuote: { value: "0.8" } }] },
    });
    expect(event?.game?.score?.status).toBe("Q2 12:05");
    expect(event?.game?.score?.teams.map((team) => team.score)).toEqual([10, 3]);
  });
});

describe("tennis", () => {
  const kozlov = "77bcaffd-585e-485c-a691-a17865c98b8c";
  const mayo = "3ae26a20-6fe2-434f-99dd-cc98b75fcaa0";
  const info = () =>
    withKalshiTeams(
      parseKalshiMilestone({
        type: "tennis_tournament_singles",
        title: "Stefan Kozlov vs Aidan Mayo",
        details: { first_competitor_id: kozlov, second_competitor_id: mayo, tour: "ATP Challenger" },
      })!,
      new Map([
        [kozlov, { name: "Stefan Kozlov", details: { abbreviation: "KOZ" } }],
        [mayo, { name: "Aidan Mayo", details: { abbreviation: "MAY" } }],
      ]),
    );
  const live = (details: Record<string, unknown>) => ({
    type: "tennis_tournament_singles",
    details: {
      status: "live",
      widget_status: "live",
      competitor1_id: kozlov,
      competitor2_id: mayo,
      competitor1_overall_score: 1,
      competitor2_overall_score: 0,
      completed_rounds: 1,
      // The set being played is listed too.
      competitor1_round_scores: [
        { outcome: "winner", score: 7, tiebreak_score: 7 },
        { outcome: "ongoing", score: 2 },
      ],
      competitor2_round_scores: [
        { outcome: "loser", score: 6, tiebreak_score: 3 },
        { outcome: "ongoing", score: 3 },
      ],
      competitor1_current_round_score: 15,
      competitor2_current_round_score: 30,
      server: mayo,
      advantage: "",
      ...details,
    },
  });

  it("reads Kalshi's sets, tiebreaks, server and the game's points", () => {
    const score = kalshiScore(info(), live({}))!;
    expect(score.status).toBe("Set 2");
    expect(score.teams.map((team) => [team.short, team.score])).toEqual([
      ["KOZ", 1],
      ["MAY", 0],
    ]);
    expect(score.periods).toEqual([
      { label: "1", scores: [7, 6], tiebreak: [7, 3] },
      { label: "2", scores: [2, 3] },
    ]);
    expect(score.possession).toBe(1);
    expect(score.points).toEqual(["15", "30"]);
  });

  it("shows AD for the player Kalshi names with the advantage", () => {
    const deuce = live({ competitor1_current_round_score: 40, competitor2_current_round_score: 40 });
    expect(kalshiScore(info(), deuce)!.points).toEqual(["40", "40"]);
    const advantage = live({ competitor1_current_round_score: 40, competitor2_current_round_score: 40, advantage: mayo });
    expect(kalshiScore(info(), advantage)!.points).toEqual(["40", "AD"]);
    // No points once the match is over.
    expect(kalshiScore(info(), live({ status: "closed", widget_status: "finished" }))!.points).toBeNull();
  });

  it("reads Polymarket's sets, the set in play and the game's points", () => {
    expect(parseTennisScore("5-4:0-0", "S1", true)).toEqual({
      sets: [{ label: "1", scores: [5, 4] }],
      won: [0, 0],
      points: ["0", "0"],
    });
    expect(parseTennisScore("6-4, 3-2:15-40", "S2", true)?.won).toEqual([1, 0]);
    expect(parseTennisScore("7-6(7-5), 2-1:A-40", "S2", true)).toEqual({
      sets: [
        { label: "1", scores: [7, 6], tiebreak: [7, 5] },
        { label: "2", scores: [2, 1] },
      ],
      won: [1, 0],
      points: ["AD", "40"],
    });
    // Some feeds send every set but no points.
    expect(parseTennisScore("5-7, 6-1, 1-0", "S3", true)).toMatchObject({ won: [1, 1], points: null });
    // Over: every set counts, and the game's points are dropped.
    expect(parseTennisScore("6-4, 6-7(4-7), 6-2:0-0|Decision - Retired", "FT", false)).toMatchObject({
      won: [2, 1],
      points: null,
    });
    expect(parseTennisScore("0-0", "S1", true)).toMatchObject({ sets: [], won: [0, 0], points: null });
  });

  it("builds a Polymarket tennis score with the server", () => {
    const score = polymarketScore({
      id: 229458,
      title: "Coco Gauff vs. Jessica Pegula",
      teams: [
        { id: 3139, name: "Coco Gauff", displayAbbreviation: "Gauff" },
        { id: 3165, name: "Jessica Pegula", displayAbbreviation: "Pegula" },
      ],
      eventState: {
        type: "tennis",
        score: "6-3, 5-4:30-15",
        period: "S2",
        live: true,
        ended: false,
        // A number here, where team ids elsewhere are text.
        tennisState: { tournamentName: "WTA Finals Women Singles", servingTeamId: 3165 },
      },
    })!;
    expect(score).toMatchObject({ sport: "tennis", phase: "live", status: "Set 2", possession: 1, points: ["30", "15"] });
    expect(score.teams.map((team) => team.score)).toEqual([1, 0]);
    expect(score.periods.map((period) => period.scores)).toEqual([
      [6, 3],
      [5, 4],
    ]);
  });
});
