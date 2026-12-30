"use client";

import { useState } from "react";

export function AddCameraForm({ siteId }: { siteId: string }) {
  const [status, setStatus] = useState("");

  async function onSubmit(formData: FormData) {
    const res = await fetch("/api/cameras", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        siteId,
        displayName: formData.get("displayName"),
        rtspUrl: formData.get("rtspUrl"),
      }),
    });
    setStatus(res.ok ? "Camera added" : "Could not add camera");
    if (res.ok) {
      window.location.reload();
    }
  }

  return (
    <form action={onSubmit}>
      <label>
        Camera name
        <input name="displayName" required />
      </label>
      <label>
        RTSP URL
        <input name="rtspUrl" required />
      </label>
      <button type="submit">Add camera</button>
      {status ? <p>{status}</p> : null}
    </form>
  );
}
