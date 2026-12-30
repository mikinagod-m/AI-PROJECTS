export type ObjectLabel = "person" | "vehicle" | "animal";
export type CameraStatus = "online" | "offline";
export type DeliveryChannel = "email" | "inbox";
export type DeliveryStatus = "pending" | "sent" | "failed";

export type ChatIntent =
  | { kind: "last_label"; label: ObjectLabel; cameraHint?: string }
  | { kind: "unsupported" };

export type ChatReply =
  | {
      ok: true;
      text: string;
      cameraName: string;
      occurredAt: Date | string;
      clipId: string;
    }
  | {
      ok: false;
      code: "site_unreachable" | "no_match" | "analyse_failed";
      text: string;
      camerasSearched?: string[];
    };
