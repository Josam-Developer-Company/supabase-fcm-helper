const operationTitles = {
  profile_created: "👤 Profilo creato",
  profile_updated: "✏️ Profilo aggiornato",
  project_created: "🎸 Progetto creato",
  project_deleted: "🗑️ Progetto eliminato",
  account_deleted: "🚪 Account eliminato",
} as const;

type Operation =
  & {
    name?: string | null;
    testAccount?: boolean;
    total?: number | null;
    countTotal?: () => Promise<number | null>;
  }
  & (
    | {
      kind: "profile_created";
      access?: string;
      accountCreatedAt?: string;
      requestId?: string;
      countProfiles?: () => Promise<number | null>;
    }
    | {
      kind: "profile_updated";
      previousName?: string | null;
      avatarChanged?: boolean;
      photoUpdated?: boolean;
    }
    | {
      kind: "account_deleted";
      access?: string;
      createdAt?: string;
      deletedAt?: string;
      projects?: number | null;
      entries?: number | null;
    }
    | {
      kind: "project_created";
      groups: number;
      invites: number;
      groupNames?: string[];
      owned?: number | null;
      countOwned?: () => Promise<number | null>;
      creator?: string | null;
    }
    | {
      kind: "project_deleted";
      emails: number;
      owner?: string | null;
      createdAt?: string;
      deletedAt?: string;
      groups?: number;
      members?: number;
    }
  );

declare const EdgeRuntime: { waitUntil(task: Promise<void>): void };

// Only use the identity returned by auth.getUser(), never the display name.
export function isTelegramTestAccount(user: {
  email?: string;
  email_confirmed_at?: string | null;
}): boolean {
  if (!user.email_confirmed_at || !user.email) return false;
  const accounts = Deno.env.get("TELEGRAM_TEST_EMAILS") ??
    "play-review@bandcalendar.eu";
  const email = user.email.trim().toLowerCase();
  return email !== "" &&
    accounts.split(",").some((entry) => entry.trim().toLowerCase() === email);
}

function maskEmails(text: string): string {
  return text.replace(
    /(?<![\p{L}\p{M}\p{N}._+-])([\p{L}\p{M}\p{N}.!#$%&'*+/=?^_`{|}~-]+)@([\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+)/gu,
    (_, local: string, domain: string) => {
      const chars = Array.from(local);
      const visible = chars.slice(0, Math.min(2, chars.length - 1)).join("");
      return visible + "••••@" + domain;
    },
  );
}

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(
    ">",
    "&gt;",
  );
}

function oneLine(text: string, limit: number): string {
  return Array.from(maskEmails(text).replace(/\s+/gu, " ").trim()).slice(
    0,
    limit,
  ).join("");
}

// Use only after auth.getUser has validated the same bearer token.
// A linked account's default provider may differ from this session's method.
export function profileAccessMethod(
  authorization: string,
  metadata: { provider?: string; providers?: string[] },
): string {
  const providers =
    Array.isArray(metadata.providers) && metadata.providers.length
      ? metadata.providers
      : [metadata.provider];
  let method: string | undefined;
  try {
    const payload = authorization.split(".")[1].replaceAll("-", "+").replaceAll(
      "_",
      "/",
    );
    const { amr } = JSON.parse(atob(payload));
    method = amr?.find((entry: { method: string }) =>
      [
        "password",
        "otp",
        "oauth",
        "oauth_provider",
        "id_token",
        "oidc",
        "signup",
        "magiclink",
        "recovery",
      ].includes(entry.method)
    )?.method;
  } catch {
    // Older sessions may have no usable authentication method.
  }
  if (method === "password") return "Email e password";
  if (method === "otp") return "Codice monouso";
  if (method === "magiclink" || method === "recovery") return "Link via email";
  if (method === "signup" && providers.includes("email")) return "Email";
  const social = !!method &&
    ["oauth", "oauth_provider", "id_token", "oidc"].includes(method);
  const candidates = social
    ? providers.filter((p) => p !== "email")
    : providers;
  if (candidates.length === 1) {
    if (candidates[0] === "google") return "Google";
    if (candidates[0] === "facebook") return "Facebook";
    if (candidates[0] === "email") return "Email";
  }
  return social ? "Accesso social" : "Metodo di accesso non disponibile";
}

function groupLabel(count: number) {
  return count === 1 ? "1 gruppo" : count + " gruppi";
}

// Compare calendar dates in Rome, including days with a DST change.
function lifetime(createdAt?: string, deletedAt?: string) {
  if (!createdAt || !deletedAt) return;
  const start = new Date(createdAt), end = new Date(deletedAt);
  if (!(end >= start)) return;
  const format = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" });
  const days =
    (Date.parse(format.format(end)) - Date.parse(format.format(start))) /
    86400000;
  return {
    date: start.toLocaleDateString("it-IT", { timeZone: "Europe/Rome" }),
    duration: days === 1 ? "1 giorno" : days + " giorni",
  };
}

export function formatOperationNotification(operation: Operation): string {
  const name = oneLine(operation.name ?? "", 160);
  const title = operationTitles[operation.kind];
  const details = [];
  switch (operation.kind) {
    case "profile_created":
      if (operation.access) details.push("🔐 " + escapeHtml(operation.access));
      if (operation.accountCreatedAt) {
        const date = new Date(operation.accountCreatedAt);
        if (Number.isFinite(date.getTime())) {
          const registered = date.toLocaleString("it-IT", {
            timeZone: "Europe/Rome",
            dateStyle: "short",
            timeStyle: "medium",
          });
          details.push("📅 Account creato · " + registered + " (Roma)");
        }
      }
      if (operation.total) {
        details.push("👥 Profili totali · " + operation.total);
      }
      if (operation.requestId) {
        const code = operation.requestId.slice(0, 8).toUpperCase();
        details.push("🔎 Richiesta · <code>" + escapeHtml(code) + "</code>");
      }
      break;
    case "profile_updated": {
      const before = oneLine(operation.previousName ?? "", 160);
      // Two different addresses can have the same masked prefix.
      if (before && operation.previousName?.trim() !== operation.name?.trim()) {
        details.push(
          before === name
            ? "📝 Nome aggiornato"
            : "📝 " + escapeHtml(before) + " → " + escapeHtml(name),
        );
      }
      if (operation.photoUpdated) {
        details.push("🖼️ Foto del profilo aggiornata");
      } else if (operation.avatarChanged) details.push("🖼️ Avatar aggiornato");
      if (!details.length) return "";
      break;
    }
    case "project_created": {
      const creator = oneLine(operation.creator ?? "", 160);
      if (creator) {
        details.push("👤 Creato da <b>" + escapeHtml(creator) + "</b>");
      }
      if (operation.owned === 1) {
        details.push("🎉 Unico progetto di proprietà al momento");
      }
      const names = (operation.groupNames ?? []).slice(0, 6).map((n) =>
        oneLine(n, 60)
      ).filter(Boolean);
      if (names.length && names.length < operation.groups) names.push("…");
      details.push(
        "👥 " + groupLabel(operation.groups) +
          (names.length ? " · " + escapeHtml(names.join(", ")) : ""),
      );
      if (operation.invites > 0) {
        details.push(
          operation.invites === 1
            ? "✉️ 1 invito richiesto"
            : "✉️ " + operation.invites + " inviti richiesti",
        );
      }
      if (operation.total != null) {
        details.push("🎸 Progetti totali · " + operation.total);
      }
      break;
    }
    case "project_deleted": {
      const owner = oneLine(operation.owner ?? "", 160);
      if (owner) {
        details.push("👤 Eliminato da <b>" + escapeHtml(owner) + "</b>");
      }
      const age = lifetime(operation.createdAt, operation.deletedAt);
      if (age) {
        details.push("📅 Creato il " + age.date + " · Durata " + age.duration);
      }
      if (operation.groups != null && operation.members != null) {
        details.push(
          "👥 " + groupLabel(operation.groups) + " · " +
            (operation.members === 1
              ? "1 membro"
              : operation.members + " membri"),
        );
      }
      details.push(
        operation.emails === 1
          ? "✉️ 1 email inviata"
          : "✉️ " + operation.emails + " email inviate",
      );
      if (operation.total != null) {
        details.push("🎸 Progetti rimanenti · " + operation.total);
      }
      break;
    }
    case "account_deleted": {
      details.push("Cancellazione volontaria");
      if (operation.access) details.push("🔐 " + escapeHtml(operation.access));
      const age = lifetime(operation.createdAt, operation.deletedAt);
      if (age) {
        details.push("📅 Registrato il " + age.date);
        details.push("⏳ Permanenza · " + age.duration);
      }
      if (operation.projects != null) {
        details.push("🎸 Progetti associati · " + operation.projects);
      }
      if (operation.entries != null) {
        details.push("📆 Attività associate · " + operation.entries);
      }
      if (operation.total != null) {
        details.push("👥 Profili rimanenti · " + operation.total);
      }
      break;
    }
  }

  return [
    `<b>${title}</b>`,
    operation.testAccount ? "<b>🧪 Account di test</b>" : "",
    name ? `<b>${escapeHtml(name)}</b>` : "",
    ...details,
  ].filter(Boolean).join("\n");
}

export function formatQuickFeedback(input: {
  message: string;
  senderName?: string | null;
  profileLookupFailed?: boolean;
  testAccount?: boolean;
  platform?: string;
  model?: string;
  osVersion?: string;
  version?: string;
}): string {
  const senderName = oneLine(input.senderName ?? "", 160);
  const metadata = [
    oneLine(input.model ?? "", 64),
    oneLine([input.platform, input.osVersion].filter(Boolean).join(" "), 48),
    input.version?.trim() ? "App " + oneLine(input.version, 64) : "",
  ]
    .filter(Boolean).join(" · ");
  return [
    "<b>💬 Nuovo feedback</b>",
    input.testAccount ? "<b>🧪 Account di test</b>" : "",
    input.profileLookupFailed
      ? "Errore di lettura del profilo"
      : senderName
      ? `<b>Da</b> ${escapeHtml(senderName)}`
      : "Profilo non ancora completato",
    metadata ? "📱 " + escapeHtml(metadata) : "",
    `<blockquote>${escapeHtml(maskEmails(input.message))}</blockquote>`,
  ].filter(Boolean).join("\n");
}

export async function sendTelegramNotification(text: string): Promise<void> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN")?.trim();
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID")?.trim();
  if (!token || !chatId) throw new Error("Telegram is not configured");

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
        }),
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      },
    );
    const result = await response.json();
    if (response.ok && result?.ok === true) return;
  } catch {
    // Network errors may include the URL, which contains the token.
  }
  throw new Error("Telegram delivery failed");
}

export async function notifyTelegramOperation(
  operation: Operation & { requestId: string },
): Promise<void> {
  const task = (async () => {
    const count = operation.countTotal ??
      (operation.kind === "profile_created"
        ? operation.countProfiles
        : undefined);
    const [total, owned] = await Promise.all([
      count ? count().catch(() => null) : operation.total,
      operation.kind === "project_created"
        ? operation.countOwned?.().catch(() => null)
        : undefined,
    ]);
    const text = formatOperationNotification(
      operation.kind === "project_created"
        ? { ...operation, total, owned: owned ?? operation.owned }
        : { ...operation, total },
    );
    if (text) await sendTelegramNotification(text);
  })()
    .catch(() => {
      console.warn(
        "Telegram operation notification failed",
        operation.kind,
        operation.requestId,
      );
    });
  if (typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(task);
  } else {
    await task;
  }
}
