"use client";

import { useState } from "react";

export default function RegisterPage() {
  const [error, setError] = useState("");

  async function onSubmit(formData: FormData) {
    setError("");
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: formData.get("email"),
        password: formData.get("password"),
        orgName: formData.get("orgName"),
      }),
    });
    if (!res.ok) {
      setError("could not register");
      return;
    }
    window.location.href = "/login";
  }

  return (
    <main>
      <h1>Register</h1>
      <form action={onSubmit}>
        <label>
          Organisation
          <input name="orgName" required />
        </label>
        <label>
          Email
          <input name="email" type="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" required />
        </label>
        <button type="submit">Create owner</button>
      </form>
      {error ? <p>{error}</p> : null}
      <p>
        <a href="/login">Sign in</a>
      </p>
    </main>
  );
}
