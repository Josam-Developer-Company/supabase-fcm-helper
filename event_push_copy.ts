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
  rehearsal_end?: number;
  note?: string;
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
  google_place_id?: string | null;
  place_address?: string | null;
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

// Capture only before a write protected by p_expected_updated_at. Never attach
// this snapshot to an entry returned by the API or to a push message.
type Source = Entry & {
  user_id: string;
  entries_visibility?: { user_id: string }[];
};
type Audience = (
  admin: any,
  project: string,
  visible: string[],
  owner: string,
  type: number,
) => Promise<string[]>;
export async function beforeEventUpdate(
  admin: any,
  old: Source | null,
  project: string,
  type: number,
  audience: Audience,
  writingDetails: boolean,
) {
  if (
    !old || ![1, 2].includes(type) || old.type !== type ||
    old.project_id !== project || !Array.isArray(old.entries_visibility)
  ) return null;
  try {
    const [ids, result] = await Promise.all([
      audience(
        admin,
        project,
        old.entries_visibility.map((v) => v.user_id),
        old.user_id,
        type,
      ),
      writingDetails
        ? admin.rpc("get_entry_shared_details", { p_entry_ids: [old.id] })
          .abortSignal(AbortSignal.timeout(2000))
        : null,
    ]);
    if (writingDetails && (result?.error || !result?.data)) return null;
    const record = result?.data?.[old.id];
    if (record && (record.project_id !== project || record.type !== type)) {
      return null;
    }
    return {
      entry: old,
      recipients: new Set(ids),
      times: writingDetails ? record?.details ?? null : undefined,
    };
  } catch {
    // Degrade to a current-only message without blocking the edit.
    return null;
  }
}
type Snapshot = Awaited<ReturnType<typeof beforeEventUpdate>>;
type Row = [label: string, previous: string, current: string];
const normalized = (v?: string | null) =>
  (v ?? "").replace(/\s+/gu, " ").trim();
const short = (str: string, max = 60) =>
  Array.from(str).length > max ? line(str, max - 1) + "…" : str;
const dayOf = (e: Entry) => String(e.start_date).slice(0, 10);
const locationOf = (e: Entry) =>
  [normalized(e.description), normalized(e.city)].filter(Boolean).join(", ");
const changeLabels = {
  date: ["Data", "Date"],
  concert: ["Concerto", "Show"],
  start: ["Inizio", "Start"],
  venue: ["Luogo", "Venue"],
  arrival: ["Ritrovo", "Meet"],
  soundcheck: ["Soundcheck", "Soundcheck"],
  end: ["Fine", "End"],
  notes: ["Note condivise", "Shared notes"],
};
type Field = keyof typeof changeLabels;

function changeCopy(
  old: Entry,
  next: Entry,
  en: boolean,
  now: Date,
  statusChanged: boolean,
  normalTitle: string,
) {
  const live = next.type === 1;
  const labelOf = (k: Field) => changeLabels[k][en ? 1 : 0];
  const a = old.shared_event_details, b = next.shared_event_details;
  const date = dayOf(next), prev = dayOf(old);
  const across = date.slice(0, 4) !== prev.slice(0, 4);
  function dated(d: string) {
    const s = pushDate(d, en, now, !across);
    return across && !s.endsWith(d.slice(0, 4)) ? s + " " + d.slice(0, 4) : s;
  }
  const rows: Row[] = [];
  const keys: Field[] = [];
  const tbd = en ? "To be defined" : "Da definire";
  const updated = en ? "Updated" : "Aggiornate";
  function add(k: Field, x: string, y: string) {
    if (x === y) return;
    keys.push(k);
    rows.push([labelOf(k), short(x), short(y) || tbd]);
  }
  add("date", dated(prev), dated(date));
  const start = live ? clock(b?.concert) : clock(b?.rehearsal_start);
  add(
    live ? "concert" : "start",
    live ? clock(a?.concert) : clock(a?.rehearsal_start),
    start,
  );
  const from = locationOf(old), to = locationOf(next);
  if (from !== to) add("venue", from, to);
  else if (normalized(old.place_address) !== normalized(next.place_address)) {
    add("venue", normalized(old.place_address), normalized(next.place_address));
  } else if ((old.google_place_id ?? "") !== (next.google_place_id ?? "")) {
    add("venue", "", en ? "Updated" : "Aggiornato");
  }
  if (live) {
    add("arrival", clock(a?.arrival), clock(b?.arrival));
    add("soundcheck", clock(a?.soundcheck), clock(b?.soundcheck));
  } else add("end", clock(a?.rehearsal_end), clock(b?.rehearsal_end));
  if (normalized(a?.note) !== normalized(b?.note)) {
    add("notes", "", b?.note ? updated : (en ? "Removed" : "Rimosse"));
  }
  if (!rows.length) return null;
  const single = rows.length === 1 && !statusChanged;
  const key = keys[0];
  const event = en ? (live ? "show" : "rehearsal") : (live ? "live" : "prova");
  const isTime = (k: Field) => !["date", "venue", "notes"].includes(k);
  let title = normalTitle;
  if (single) {
    const timeLabel = key === "arrival" || key === "soundcheck"
      ? labelOf(key)
      : key === "end"
      ? (en ? "Rehearsal end" : "Fine prova")
      : (en ? (live ? "Show time" : "Rehearsal time") : "Orario " + event);
    const heading = key === "date"
      ? (en
        ? (live ? "Show date changed" : "Rehearsal date changed")
        : "Data " + event + " modificata")
      : key === "venue"
      ? (en ? "Venue updated" : "Luogo " + event + " aggiornato")
      : key === "notes"
      ? (en ? "Shared notes updated" : "Note condivise aggiornate")
      : timeLabel +
        (en
          ? (rows[0][1] ? " changed" : " set")
          : key === "end"
          ? (rows[0][1] ? " modificata" : " definita")
          : (rows[0][1] ? " modificato" : " definito"));
    title = join(
      (key === "date"
        ? "📅"
        : key === "venue"
        ? "📍"
        : key === "notes"
        ? "📝"
        : key === "arrival"
        ? "⏰"
        : "🕐") + " " + heading,
      line(next.projects?.nome),
    );
  } else if (!statusChanged && keys.every(isTime)) {
    title = join(
      (live ? "🎸 " : "🎵 ") +
        (en
          ? (live ? "Show times changed" : "Rehearsal times changed")
          : "Orari " + event + " modificati"),
      line(next.projects?.nome),
    );
  }
  const context = join(
    keys.includes("date") ? "" : dated(date),
    start && !keys.includes(live ? "concert" : "start")
      ? (en ? "At " : "Ore ") + start
      : "",
    keys.includes("venue")
      ? ""
      : short(single ? to : normalized(next.city), 40),
  );
  const brief = rows.slice(0, 2).map(([label, x, y], i) => {
    const k = keys[i];
    if (single && k === "notes") return y;
    if (single && !x && k === "start" && y !== tbd) {
      return (en ? "Starts at " : "Inizio alle ") + y;
    }
    if (single && !x && k === "venue") return y;
    if (y === tbd) {
      return (k === "venue" ? "📍 " : "🕐 ") + label +
        (en ? " to be defined" : " da definire");
    }
    const value = !x ? y : x + " → " + y;
    if (single && x) return value;
    return (k === "date"
      ? "📅 "
      : k === "venue"
      ? "📍 "
      : isTime(k)
      ? "🕐 "
      : "") +
      (k === "date" ? "" : label + " ") + value;
  });
  const n = rows.length - 2;
  if (n > 0) {
    brief.push(
      "+" + n +
        (en
          ? (n === 1 ? " more change" : " more changes")
          : (n === 1 ? " altra modifica" : " altre modifiche")),
    );
  }
  if (context && (rows.length === 1 || (statusChanged && n === 0))) {
    brief.unshift(context);
  }
  return {
    displayTitle: title,
    displayBody: brief.join("\n"),
    changeContext: context,
    changeRows: JSON.stringify(rows),
  };
}

// One localized payload per audience. Only the intersection gets old values.
export function updatePreviews(
  next: Entry,
  snapshot: Snapshot,
  now = new Date(),
) {
  const current = eventPush(next, "Updated", undefined, now);
  if (
    !snapshot || next.project_id !== snapshot.entry.project_id ||
    next.type !== snapshot.entry.type
  ) return (_id: string) => current;
  const old = {
    ...snapshot.entry,
    shared_event_details: snapshot.times === undefined
      ? next.shared_event_details
      : snapshot.times,
  };
  const base = eventPush(next, "Updated", old, now);
  const status = !!base.params.confirmationChange;
  function localized(en: boolean) {
    const defaults = en ? base.englishParams : base.params;
    const copy = changeCopy(old, next, en, now, status, defaults.displayTitle);
    if (!copy) return null;
    // Leave room for FCM metadata, token language and the navigation link.
    const size = () =>
      new TextEncoder().encode(
        JSON.stringify({ ...base.params, ...copy, link: base.link }),
      ).length;
    if (size() > 3300) {
      copy.changeRows = "";
      copy.changeContext = "";
      if (size() > 3300) copy.displayBody = short(copy.displayBody, 150);
    }
    return copy;
  }
  const it = localized(false), en = localized(true);
  const changed = it && en
    ? { ...base, params: { ...base.params, ...it }, englishParams: en }
    : status
    ? base
    : null;
  return (id: string) => snapshot.recipients.has(id) ? changed : current;
}
