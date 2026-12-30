export type SendAlertEmailInput = {
  to: string;
  body: string;
  url: string;
};

export type SendAlertEmailFn = (input: SendAlertEmailInput) => Promise<void>;

let sendAlertEmailOverride: SendAlertEmailFn | null = null;

export function setSendAlertEmail(fn: SendAlertEmailFn | null): void {
  sendAlertEmailOverride = fn;
}

async function defaultSendAlertEmail(input: SendAlertEmailInput): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    throw new Error("RESEND_API_KEY missing");
  }
  const from = process.env.LOOKOUT_FROM_EMAIL ?? "Lookout <alerts@lookout.local>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: "Lookout alert",
      text: `${input.body} ${input.url}`,
    }),
  });
  if (!res.ok) {
    throw new Error(`resend ${res.status}`);
  }
}

export async function sendAlertEmail(input: SendAlertEmailInput): Promise<void> {
  const impl = sendAlertEmailOverride ?? defaultSendAlertEmail;
  await impl(input);
}
