"use client";

import { useState } from "react";

export function WatchForm({
  siteId,
  timezone,
}: {
  siteId: string;
  timezone: string;
}) {
  const [status, setStatus] = useState("");

  async function onSubmit(formData: FormData) {
    const res = await fetch("/api/watch-rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        siteId,
        timezone,
        cameraIds: [],
        labels: [formData.get("label")],
        afterLocalTime: formData.get("afterLocalTime"),
      }),
    });
    setStatus(res.ok ? "Rule created" : "Could not create rule");
  }

  return (
    <form action={onSubmit}>
      <label>
        Class
        <select name="label" defaultValue="person">
          <option value="person">person</option>
          <option value="vehicle">vehicle</option>
          <option value="animal">animal</option>
        </select>
      </label>
      <label>
        After
        <input name="afterLocalTime" defaultValue="20:00" required />
      </label>
      <button type="submit">Create rule</button>
      {status ? <p>{status}</p> : null}
    </form>
  );
}
