// Calendar days are civil dates, not instants. Use Rome only for the sender's
// "today", then do date arithmetic in UTC so DST cannot shift a day.
const rome = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const days = [["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"], [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
]];
const months = [
  "gen feb mar apr mag giu lug ago set ott nov dic".split(" "),
  "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "),
];
const join = (...parts: (string | undefined)[]) =>
  parts.filter(Boolean).join(" · ");
const line = (s?: string | null, max = 120) =>
  Array.from((s ?? "").replace(/\s+/gu, " ").trim()).slice(0, max).join("");
const clock = (minutes?: number) =>
  minutes == null || !Number.isInteger(minutes) || minutes < 0 || minutes > 1439
    ? ""
    : String(Math.floor(minutes / 60)).padStart(2, "0") + ":" +
      String(minutes % 60).padStart(2, "0");

export function pushDate(day: string, en: boolean, now: Date, relative = true) {
  const today = rome.format(now);
  const event = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(event.getTime())) return day;
  if (relative && today === day) return en ? "Today" : "Oggi";
  if (relative && event.getTime() - Date.parse(today) === 86400000) {
    return en ? "Tomorrow" : "Domani";
  }
  const locale = en ? 1 : 0;
  const year = day.slice(0, 4) === today.slice(0, 4)
    ? ""
    : " " + event.getUTCFullYear();
  return days[locale][event.getUTCDay()] + " " + event.getUTCDate() + " " +
    months[locale][event.getUTCMonth()] + year;
}

type Times = {
  arrival?: number;
  soundcheck?: number;
  concert?: number;
  rehearsal_start?: number;
};
type Entry = {
  id: string;
  project_id: string;
  projects?: { nome?: string };
  start_date: string;
  type: number;
  confirmed?: boolean | null;
  description?: string | null;
  city?: string | null;
  shared_event_details?: Times | null;
};
type Action = "Created" | "Updated" | "Deleted";

export function eventPush(
  entry: Entry,
  action: Action,
  previous?: Pick<Entry, "type" | "confirmed">,
  now = new Date(),
) {
  const day = String(entry.start_date ?? "").split("T")[0];
  const project = line(entry.projects?.nome);
  const live = entry.type === 1, event = live || entry.type === 2;
  const desc = line(entry.description, 200), city = line(entry.city);
  const detail = desc && city ? desc + " (" + city + ")" : desc || city;
  const deleted = action === "Deleted";
  const confirmed = entry.confirmed === true;
  const change = event && action === "Updated" && previous &&
      [1, 2].includes(previous.type) &&
      (previous.confirmed === true) !== confirmed
    ? (confirmed ? "confirmed" : "unconfirmed")
    : "";
  const times = entry.shared_event_details;
  const time = clock(live ? times?.concert : times?.rehearsal_start);
  function copy(en: boolean) {
    const noun = live ? (en ? "show" : "live") : (en ? "rehearsal" : "prova");
    const symbol = live ? "🎸" : "🎵";
    const itTitle = action === "Created"
      ? (live ? "Nuovo live" : "Nuova prova")
      : deleted
      ? (live ? "Live eliminato" : "Prova eliminata")
      : (live ? "Live modificato" : "Prova modificata");
    const enTitle = action === "Created"
      ? "New " + noun
      : (live ? "Show" : "Rehearsal") + (deleted ? " deleted" : " updated");
    const absence = en
      ? {
        Created: "New unavailability",
        Updated: "Unavailability updated",
        Deleted: "Unavailability removed",
      }
      : {
        Created: "Nuova indisponibilità",
        Updated: "Indisponibilità modificata",
        Deleted: "Indisponibilità rimossa",
      };
    const heading = !event
      ? absence[action]
      : change === "confirmed"
      ? "✅ " + (en
        ? (live ? "Show confirmed" : "Rehearsal confirmed")
        : (live ? "Live confermato" : "Prova confermata"))
      : change === "unconfirmed"
      ? "❓ " +
        (en
          ? (live ? "Show to be confirmed" : "Rehearsal to be confirmed")
          : (live ? "Live da confermare" : "Prova da confermare"))
      : (deleted ? "❌" : symbol) + " " + (en ? enTitle : itTitle);
    const date = pushDate(day, en, now);
    const relative = relativeDay(day, now);
    const when = date +
      (event && time
        ? (en ? " at " : relative ? " alle " : ", ore ") + time
        : "");
    const status = !event || deleted || change || entry.confirmed == null
      ? ""
      : confirmed
      ? (en ? "Confirmed" : live ? "Confermato" : "Confermata")
      : (en ? "To be confirmed" : "Da confermare");
    const venue = event ? [desc, city].filter(Boolean).join(", ") : "";
    return {
      displayTitle: join(heading, project),
      displayBody: status && venue
        ? join(when, status) + "\n" + venue
        : join(when, status, venue),
    };
  }
  const query = new URLSearchParams({ project: entry.project_id, date: day });
  if (event && !deleted && entry.id) query.set("reminderEntry", entry.id);
  return {
    titleKey: "push.entry" + action + ".title",
    bodyKey: "push.entry" + action + ".body",
    // The full numeric date is still used by older clients and navigation.
    params: {
      project,
      date: day.split("-").reverse().join("/"),
      typeKey: live
        ? "push.type.live"
        : event
        ? "push.type.proof"
        : "push.type.availability",
      statusKey: event && !deleted
        ? (confirmed ? "push.status.confirmed" : "push.status.unconfirmed")
        : "",
      confirmationChange: change,
      details: detail ? " · " + detail : "",
      ...copy(false),
    },
    englishParams: copy(true),
    link: "/calendar?" + query,
    tag: "entry-" + entry.id,
  };
}

function relativeDay(day: string, now: Date) {
  const diff = Date.parse(day) - Date.parse(rome.format(now));
  return diff === 0 || diff === 86400000;
}

type Reminder = {
  day: string;
  lang: string;
  slot: string;
  type: 1 | 2;
  project_name: string;
  confirmed: boolean;
  city: string | null;
  times: Times | null;
};

export function eventReminderCopy(job: Reminder, now = new Date()) {
  const en = job.lang === "en", live = job.type === 1;
  const labels: Record<string, string> = en
    ? {
      d7: "in 7 days",
      d3: "in 3 days",
      d1: "tomorrow",
      d0: "today",
      h2: "in 2 hours",
      h1: "in 1 hour",
    }
    : {
      d7: "tra 7 giorni",
      d3: "tra 3 giorni",
      d1: "domani",
      d0: "oggi",
      h2: "tra 2 ore",
      h1: "tra 1 ora",
    };
  const t = job.times ?? {};
  const times = (live
    ? [
      [en ? "Meet" : "Ritrovo", clock(t.arrival)],
      ["Soundcheck", clock(t.soundcheck)],
      [en ? "Show" : "Concerto", clock(t.concert)],
    ]
    : [[en ? "Rehearsal" : "Prova", clock(t.rehearsal_start)]]).filter((
      [, time],
    ) => time);
  const hourly = job.slot.startsWith("h");
  const [first, time] = times[0] ?? [];
  const noun = live ? (en ? "Show" : "Live") : (en ? "Rehearsal" : "Prova");
  const preShow = live && Boolean(clock(t.arrival) || clock(t.soundcheck));
  const title = (live && hourly && first ? first : noun) + " " +
    labels[job.slot];
  const icon = !live ? "🎵" : hourly && preShow ? "⏰" : "🎸";
  const city = line(job.city);
  const tentative = job.confirmed === false
    ? (en ? "To be confirmed" : "Da confermare")
    : "";
  const date = pushDate(job.day, en, now, false);
  const today = job.day === rome.format(now);
  const showDate = !relativeDay(job.day, now) || !time || (!today && hourly);
  const start = !time
    ? (en ? "Time TBD" : "Orario da definire")
    : preShow && !hourly
    ? first + (en ? " at " : " alle ") + time
    : live && hourly && !preShow && today
    ? (en ? "Starts at " : "Inizio alle ") + time
    : !live && hourly && today
    ? (en ? "Today at " : "Oggi alle ") + time
    : (en ? "At " : "Ore ") + time;
  const where = !city
    ? ""
    : showDate
    ? " · " + city
    : (en ? " in " : " a ") + city;
  const main = showDate && time && (!preShow || hourly)
    ? date + (en ? " at " : ", ore ") + time
    : join(showDate ? date : "", start);
  const extra = times.slice(1).map(([label, hour]) => label + " " + hour).join(
    " · ",
  );
  const primary = join(tentative, main + where);
  const displayBody = extra && (city || times.length > 2)
    ? primary + "\n" + extra
    : join(primary, extra);
  return {
    displayTitle: join(icon + " " + title, line(job.project_name)),
    displayBody,
    reminderBody: join(title, displayBody.replaceAll("\n", " · ")),
  };
}
