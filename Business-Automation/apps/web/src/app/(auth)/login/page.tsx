"use client";

import { useState } from "react";

export default function LoginPage() {
  const [error, setError] = useState("");

  async function onSubmit(formData: FormData) {
    setError("");
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: formData.get("email"),
        password: formData.get("password"),
      }),
    });
    if (!res.ok) {
      setError("invalid credentials");
      return;
    }
    window.location.href = "/live";
  }

  return (
    <main>
      <h1>Sign in</h1>
      <form action={onSubmit}>
        <label>
          Email
          <input name="email" type="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" required />
        </label>
        <button type="submit">Sign in</button>
      </form>
      {error ? <p>{error}</p> : null}
      <p>
        <a href="/register">Register</a>
      </p>
    </main>
  );
}
