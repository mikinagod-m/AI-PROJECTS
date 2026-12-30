"use client";

import { useState } from "react";

export function CreateSiteForm() {
  const [token, setToken] = useState("");
  const [installEnv, setInstallEnv] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(formData: FormData) {
    setError("");
    const res = await fetch("/api/sites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: formData.get("name"),
        timezone: formData.get("timezone"),
      }),
    });
    const data = (await res.json()) as {
      deviceToken?: string;
      installEnv?: string;
      error?: string;
    };
    if (!res.ok || !data.deviceToken || !data.installEnv) {
      setError(data.error ?? "could not create site");
      return;
    }
    setToken(data.deviceToken);
    setInstallEnv(data.installEnv);
  }

  if (token) {
    return (
      <section>
        <p>Device token (shown once). Copy it now; it is not stored in plaintext.</p>
        <pre>{token}</pre>
        <p>
          Put this in <code>deploy/site/.env</code>, then run{" "}
          <code>docker compose up -d</code> from <code>deploy/site</code>.
        </p>
        <pre>{installEnv}</pre>
      </section>
    );
  }

  return (
    <form action={onSubmit}>
      <label>
        Site name
        <input name="name" defaultValue="House" required />
      </label>
      <label>
        Timezone
        <input name="timezone" defaultValue="Africa/Lagos" required />
      </label>
      <button type="submit">Create site</button>
      {error ? <p>{error}</p> : null}
    </form>
  );
}
