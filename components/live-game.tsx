"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { OutcomeImage } from "@/components/market-image";
import { formatClock, formatWhen } from "@/lib/markets/format";
import { hasScore } from "@/lib/markets/live-model";
import { poll } from "@/lib/markets/poll";
import {
  VENUE_LABELS,
  type LiveBody,
  type LiveDrive,
  type LiveGame,
  type LivePlay,
  type LiveScore,
  type LiveTeam,
  type Platform,
  type Sport,
} from "@/lib/markets/types";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

// A game in play refreshes every few seconds. One not started, or over,
// changes rarely.
const POLL_MS = { live: 5_000, break: 10_000, pre: 30_000, final: 60_000, off: 60_000 } as const;

// The game behind an event, polled while the page is open. It starts from the
// server's first render, and asks at once when that render had none.
export function useLiveGame(platform: Platform, eventId: string, initial: LiveGame | null, enabled: boolean) {
  const [game, setGame] = useState(initial);
  const [at, setAt] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const url = `/api/markets/${platform}/${encodeURIComponent(eventId)}/live`;
  const ms = POLL_MS[game?.phase ?? "live"];
  const askNow = useRef(initial == null);

  useEffect(() => {
    if (!enabled) return;
    // A refresh that finds no game keeps the last one: feeds drop out briefly.
    const take = (body: LiveBody) => {
      setGame((current) => body.game ?? current);
      setAt(body.fetchedAt);
    };
    let stopped = false;
    if (askNow.current) {
      askNow.current = false;
      fetch(url, { cache: "no-store" })
        .then((response) => (response.ok ? (response.json() as Promise<LiveBody>) : null))
        .then((body) => body && !stopped && take(body))
        .catch(() => {});
    }
    const stop = poll<LiveBody>(url, ms, take, setStale);
    return () => {
      stopped = true;
      stop();
    };
  }, [url, ms, enabled]);

  return { game, at, stale };
}

// "● Q2 4:12", "Halftime", "Final", in the phase's color.
function Phase({ score, className = "" }: { score: LiveScore; className?: string }) {
  const { phase } = score;
  const tone = phase === "live" ? "text-bid" : phase === "off" ? "text-ask" : "text-muted";
  const text =
    phase === "pre"
      ? score.start
        ? `${formatWhen(score.start)} ET`
        : "Not started"
      : score.status || (phase === "live" ? "Live" : phase === "final" ? "Final" : "Paused");
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap ${tone} ${className}`}>
      {phase === "live" && <span aria-hidden className="size-1.5 rounded-full bg-bid motion-safe:animate-pulse" />}
      {phase === "live" && <span className="sr-only">Live, </span>}
      <span className="num">{text}</span>
    </span>
  );
}

// The side ahead, or null when level or not scored yet.
function leader(teams: [LiveTeam, LiveTeam]) {
  const [first, second] = teams.map((team) => team.score);
  if (first == null || second == null || first === second) return null;
  return first > second ? 0 : 1;
}

const shortName = (team: LiveTeam) => team.short ?? team.name;

// For the markets board: "● Q2 4:12  HOU 10–3 LAC".
export function ScoreLine({ score, className = "" }: { score: LiveScore; className?: string }) {
  if (!hasScore(score)) return null;
  const [first, second] = score.teams;
  const ahead = leader(score.teams);
  // A final fades the loser; a game in play shows both sides plainly.
  const faded = (side: 0 | 1) => score.phase === "final" && ahead != null && ahead !== side;

  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <Phase score={score} />
      {/* Inline text, so a narrow row cuts it with an ellipsis. */}
      <span className="num min-w-0 truncate text-ink">
        <span className={faded(0) ? "text-muted" : ""}>
          {shortName(first)} {first.score ?? "–"}
        </span>
        <span aria-hidden className="text-muted">
          {" – "}
        </span>
        <span className="sr-only">, </span>
        <span className={faded(1) ? "text-muted" : ""}>
          {second.score ?? "–"} {shortName(second)}
        </span>
      </span>
    </span>
  );
}

function holds(sport: Sport) {
  return sport === "tennis" || sport === "table-tennis" || sport === "volleyball" ? "Serving" : "Has possession";
}

// The event page's scorebug: each side at its edge, the clock and score between.
export function Scoreboard({ game, stale }: { game: LiveScore; stale: boolean }) {
  const ahead = leader(game.teams);
  const scored = hasScore(game);
  const faded = (side: 0 | 1) => game.phase === "final" && ahead != null && ahead !== side;
  const label = game.teams.map((team) => `${team.name}${scored && team.score != null ? ` ${team.score}` : ""}`).join(", ");

  return (
    <section aria-label={`Scoreboard: ${label}`} className="rounded-xl border border-line bg-paper px-3 py-5 sm:px-6">
      <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 sm:gap-x-4">
        {game.teams.map((team, index) => {
          const side = index as 0 | 1;
          return (
            <div key={side} className={`flex min-w-0 flex-col items-center gap-1.5 text-center ${side === 1 ? "order-3" : ""}`}>
              <OutcomeImage picture={team.logo} label={shortName(team)} className="size-12 rounded-xl sm:size-14" />
              <p className="flex max-w-full items-center gap-1.5">
                <span className={`truncate font-semibold ${faded(side) ? "text-muted" : "text-ink"}`}>{shortName(team)}</span>
                {game.possession === side && (
                  <span title={holds(game.sport)} className="inline-flex">
                    <span aria-hidden className="size-1.5 rounded-full bg-accent" />
                    <span className="sr-only">{holds(game.sport)}</span>
                  </span>
                )}
              </p>
              {team.record && <p className="num -mt-1 text-xs text-muted">{team.record}</p>}
            </div>
          );
        })}

        <div className="order-2 flex min-w-0 flex-col items-center gap-1 px-1">
          <Phase score={game} className="text-xs sm:text-sm" />
          {scored ? (
            <p className="num flex items-baseline gap-2 text-4xl leading-tight font-medium sm:gap-3 sm:text-5xl">
              {game.teams.map((team, index) => (
                <span key={index} className={`flex items-baseline gap-2 sm:gap-3 ${faded(index as 0 | 1) ? "text-muted" : "text-ink"}`}>
                  {index === 1 && (
                    <span aria-hidden className="text-2xl text-line sm:text-3xl">
                      –
                    </span>
                  )}
                  {team.score ?? "–"}
                </span>
              ))}
            </p>
          ) : (
            <p className="py-1 text-2xl text-muted sm:text-3xl">vs</p>
          )}
          {(game.situation || game.teams.some((team) => team.note)) && (
            <p className="num max-w-full truncate text-xs text-muted">
              {game.situation ?? game.teams.map((team) => team.note ?? "").join(" · ")}
            </p>
          )}
        </div>
      </div>
      {(game.delayed || stale) && (
        <p className="mt-3 text-center text-xs text-muted">
          {game.delayed ? "The venue's feed is running behind." : "Score refresh failed, retrying."}
        </p>
      )}
    </section>
  );
}

type TabKey = "plays" | "stats";

// Play-by-play and stats, as the venue publishes them.
export function GameCenter({ game, platform, at }: { game: LiveGame; platform: Platform; at: string | null }) {
  const lineScore = game.phase !== "pre" && game.periods.some((period) => period.scores.some((value) => value != null));
  const tabs = (
    [
      ["plays", "Play-by-Play", game.plays.length > 0],
      ["stats", "Stats", lineScore || game.stats.length > 0 || game.players.length > 0],
    ] as const
  ).filter(([, , shown]) => shown);
  const [tab, setTab] = useState<TabKey>("plays");
  if (tabs.length === 0) return null;
  const active = tabs.some(([key]) => key === tab) ? tab : tabs[0][0];

  return (
    <section aria-labelledby="game-heading">
      <h2 id="game-heading" className="sr-only">
        Game
      </h2>
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-line">
        <div role="tablist" aria-label="Game" className="flex gap-6">
          {tabs.map(([key, label]) => (
            <Tab key={key} selected={active === key} onClick={() => setTab(key)}>
              {label}
            </Tab>
          ))}
        </div>
        <p className="min-w-0 truncate pb-3 text-xs text-muted">
          {VENUE_LABELS[platform]}
          {at && <span className="num"> · {formatClock(at)}</span>}
        </p>
      </header>

      <div role="tabpanel" aria-label={tabs.find(([key]) => key === active)?.[1]}>
        {active === "plays" ? <PlayByPlay game={game} /> : <Stats game={game} lineScore={lineScore} />}
      </div>
    </section>
  );
}

function Tab({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={`-mb-px shrink-0 border-b-2 pb-3 text-base whitespace-nowrap ${ring} ${
        selected ? "border-ink font-medium text-ink" : "border-transparent text-muted hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function TeamLogo({ team, className }: { team: LiveTeam; className: string }) {
  return <OutcomeImage picture={team.logo} label={shortName(team)} className={className} />;
}

// Runs of plays from one drive, newest first. Plays outside a drive (and every
// play outside football) stand alone.
function byDrive(game: LiveGame) {
  const drives = new Map(game.drives.map((drive) => [drive.id, drive]));
  const runs: { key: string; drive: LiveDrive | null; plays: LivePlay[] }[] = [];
  for (const play of game.plays) {
    const drive = play.drive ? (drives.get(play.drive) ?? null) : null;
    const last = runs.at(-1);
    if (last && last.drive && drive && last.drive.id === drive.id) last.plays.push(play);
    else if (last && !last.drive && !drive) last.plays.push(play);
    else runs.push({ key: drive ? `drive-${drive.id}-${runs.length}` : `plays-${play.id}`, drive, plays: [play] });
  }
  return runs;
}

function PlayByPlay({ game }: { game: LiveGame }) {
  const runs = useMemo(() => byDrive(game), [game]);
  const live = game.phase === "live" || game.phase === "break";
  return (
    <div className="max-h-[34rem] overflow-y-auto">
      {runs.map((run, index) =>
        run.drive ? (
          <Drive
            key={run.key}
            drive={run.drive}
            plays={run.plays}
            teams={game.teams}
            // The drive underway opens; the rest stay folded until asked.
            open={index === 0}
            current={index === 0 && live && run.drive.result == null}
          />
        ) : (
          <ol key={run.key} className="divide-y divide-line/60 border-b border-line">
            {run.plays.map((play) => (
              <Play key={play.id} play={play} teams={game.teams} tagged />
            ))}
          </ol>
        ),
      )}
    </div>
  );
}

function Drive({
  drive,
  plays,
  teams,
  open,
  current,
}: {
  drive: LiveDrive;
  plays: LivePlay[];
  teams: [LiveTeam, LiveTeam];
  open: boolean;
  current: boolean;
}) {
  const team = drive.team == null ? null : teams[drive.team];
  return (
    <details open={open} className="group border-b border-line">
      <summary className={`flex cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden ${ring}`}>
        {team ? <TeamLogo team={team} className="size-7 rounded-md" /> : <span className="size-7" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-ink">
            {drive.result ?? (current ? "Current drive" : "Drive")}
          </span>
          <span className="num block truncate text-xs text-muted">
            {[team && shortName(team), drive.summary].filter(Boolean).join(" · ")}
          </span>
        </span>
        {drive.score && (
          <span className="num shrink-0 text-sm text-ink">
            {drive.score[0]}–{drive.score[1]}
          </span>
        )}
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <ol className="divide-y divide-line/50 pb-2 pl-10">
        {plays.map((play) => (
          <Play key={play.id} play={play} teams={teams} />
        ))}
      </ol>
    </details>
  );
}

// One play. Outside a drive it is tagged with its team's logo.
function Play({ play, teams, tagged = false }: { play: LivePlay; teams: [LiveTeam, LiveTeam]; tagged?: boolean }) {
  const team = play.team == null ? null : teams[play.team];
  return (
    <li className="grid grid-cols-[4.25rem_minmax(0,1fr)_auto] items-start gap-x-3 py-2.5">
      <span className="num pt-px text-xs leading-5 text-muted">
        {[play.period, play.clock].filter(Boolean).join(" ")}
      </span>
      <span className="flex min-w-0 gap-2.5">
        {tagged && (team ? <TeamLogo team={team} className="mt-0.5 size-4 rounded-sm" /> : <span className="size-4 shrink-0" />)}
        <span className="min-w-0 text-sm leading-5">
          {play.title ? (
            <>
              <span className={`block ${play.scoring ? "font-semibold" : "font-medium"} text-ink`}>{play.title}</span>
              {play.text && <span className="block text-muted">{play.text}</span>}
            </>
          ) : (
            <span className={play.scoring ? "font-semibold text-ink" : "text-ink"}>{play.text}</span>
          )}
        </span>
      </span>
      <span className="num pt-px text-xs leading-5 font-medium text-ink">
        {play.scoring && play.score ? `${play.score[0]}–${play.score[1]}` : ""}
      </span>
    </li>
  );
}

function Stats({ game, lineScore }: { game: LiveGame; lineScore: boolean }) {
  return (
    <div className="space-y-8 pt-5">
      {lineScore && <LineScore game={game} />}
      {game.stats.length > 0 && <TeamStats game={game} />}
      {game.players.length > 0 && <Players game={game} />}
    </div>
  );
}

function LineScore({ game }: { game: LiveGame }) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Score by period</caption>
      <thead>
        <tr className="border-b border-line text-xs text-muted">
          <th scope="col" className="py-2 text-left font-normal">
            <span className="sr-only">Team</span>
          </th>
          {game.periods.map((period) => (
            <th key={period.label} scope="col" className="num w-10 py-2 text-center font-normal">
              {period.label}
            </th>
          ))}
          <th scope="col" className="num w-12 py-2 text-right font-normal">
            T
          </th>
        </tr>
      </thead>
      <tbody>
        {game.teams.map((team, index) => (
          <tr key={index} className="border-b border-line/60">
            <th scope="row" className="py-2 text-left font-normal">
              <span className="flex items-center gap-2">
                <TeamLogo team={team} className="size-5 rounded-sm" />
                <span className="font-medium text-ink">{shortName(team)}</span>
              </span>
            </th>
            {game.periods.map((period) => (
              <td key={period.label} className="num py-2 text-center text-muted">
                {period.scores[index] ?? ""}
              </td>
            ))}
            <td className="num py-2 text-right font-semibold text-ink">{team.score ?? "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TeamStats({ game }: { game: LiveGame }) {
  const [first, second] = game.teams;
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Team stats</caption>
      <thead>
        <tr className="border-b border-line text-xs">
          <th scope="col" className="py-2 text-left font-medium text-ink">
            <span className="flex items-center gap-2">
              <TeamLogo team={first} className="size-5 rounded-sm" />
              {shortName(first)}
            </span>
          </th>
          <th scope="col" className="py-2 text-center font-normal text-muted">
            Team stats
          </th>
          <th scope="col" className="py-2 text-right font-medium text-ink">
            <span className="flex items-center justify-end gap-2">
              {shortName(second)}
              <TeamLogo team={second} className="size-5 rounded-sm" />
            </span>
          </th>
        </tr>
      </thead>
      <tbody>
        {game.stats.map((stat) => (
          <tr key={stat.label} className="border-b border-line/60">
            <td className="num py-2 text-left text-ink">{stat.values[0]}</td>
            <th scope="row" className="py-2 text-center font-normal text-muted">
              {stat.label}
            </th>
            <td className="num py-2 text-right text-ink">{stat.values[1]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Players({ game }: { game: LiveGame }) {
  const groups = game.players;
  const [key, setKey] = useState(groups[0].key);
  const group = groups.find((entry) => entry.key === key) ?? groups[0];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-sm font-medium text-ink">Players</h3>
        {groups.length > 1 && (
          <div
            role="group"
            aria-label="Box score"
            className="flex h-8 max-w-full items-center gap-0.5 overflow-x-auto rounded-md border border-line bg-paper p-0.5 [scrollbar-width:none]"
          >
            {groups.map((entry) => (
              <button
                key={entry.key}
                type="button"
                aria-pressed={entry.key === group.key}
                onClick={() => setKey(entry.key)}
                className={`flex h-full shrink-0 items-center rounded px-2.5 text-sm whitespace-nowrap ${ring} ${
                  entry.key === group.key ? "bg-ink font-medium text-canvas" : "text-muted hover:text-ink"
                }`}
              >
                {entry.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[26rem] text-sm">
          <caption className="sr-only">{group.label}</caption>
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className="py-2 text-left font-normal">
                Player
              </th>
              {group.columns.map((column) => (
                <th key={column} scope="col" className="num py-2 pl-3 text-right font-normal">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {group.rows.map((row) => (
              <tr key={row.id} className="border-b border-line/60">
                <th scope="row" className="py-2 pr-2 text-left font-normal">
                  <span className="flex min-w-0 items-center gap-2">
                    {row.team != null && <TeamLogo team={game.teams[row.team]} className="size-4 rounded-sm" />}
                    <span className="truncate text-ink">{row.name}</span>
                    {row.position && <span className="shrink-0 text-xs text-muted">{row.position}</span>}
                  </span>
                </th>
                {row.values.map((value, index) => (
                  <td key={group.columns[index] ?? index} className="num py-2 pl-3 text-right text-ink">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
