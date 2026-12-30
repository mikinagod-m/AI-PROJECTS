export type AnalyseClipResult =
  | { text: string }
  | { error: "analyse_failed" };

export type AnalyseClipFn = (
  frames: Buffer[],
  eventJson: object,
) => Promise<AnalyseClipResult>;

let analyseClipOverride: AnalyseClipFn | null = null;

export function setAnalyseClip(fn: AnalyseClipFn | null): void {
  analyseClipOverride = fn;
}

export function isAnalyseClipInjected(): boolean {
  return analyseClipOverride !== null;
}

async function defaultAnalyseClip(
  frames: Buffer[],
  eventJson: object,
): Promise<AnalyseClipResult> {
  const key = process.env.LOOKOUT_VISION_API_KEY;
  if (!key) {
    return { error: "analyse_failed" };
  }
  const model = process.env.LOOKOUT_VISION_MODEL ?? "gpt-4o";
  const base = (
    process.env.LOOKOUT_VISION_BASE_URL ?? "https://api.openai.com/v1"
  ).replace(/\/$/, "");
  const content: object[] = [
    {
      type: "text",
      text: `Describe the event. Identity is always unidentified: say "a person", never a personal name. Event JSON: ${JSON.stringify(eventJson)}`,
    },
    ...frames
      .filter(
        (buf) =>
          buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
      )
      .slice(0, 8)
      .map((buf) => ({
        type: "image_url",
        image_url: {
          url: `data:image/jpeg;base64,${buf.toString("base64")}`,
        },
      })),
  ];
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content }],
      }),
    });
    if (!res.ok) {
      return { error: "analyse_failed" };
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content;
    if (!text) {
      return { error: "analyse_failed" };
    }
    return { text };
  } catch {
    return { error: "analyse_failed" };
  }
}

export async function analyseClip(
  frames: Buffer[],
  eventJson: object,
): Promise<AnalyseClipResult> {
  const impl = analyseClipOverride ?? defaultAnalyseClip;
  return impl(frames, eventJson);
}
