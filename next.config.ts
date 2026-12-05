import type { NextConfig } from "next";

// NEXT_PUBLIC_* values are bundled into client JavaScript. Fail before bundling
// if a server-only key was accidentally pasted into the public variable.
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
if (publicKey) {
  let serverKey = publicKey.startsWith("sb_secret_");
  const jwtParts = publicKey.split(".");
  if (jwtParts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(jwtParts[1], "base64url").toString("utf8"));
      serverKey = serverKey || payload?.role === "service_role";
    } catch {
      // Supabase reports malformed keys during connection; do not log credentials.
    }
  }
  if (serverKey) {
    throw new Error("Unsafe NEXT_PUBLIC_SUPABASE_ANON_KEY: use a publishable or legacy anon key, never a secret or service_role key.");
  }
}

const nextConfig: NextConfig = {
  allowedDevOrigins: ["*.github.dev", "*.app.github.dev"],
  experimental: {
    serverActions: {
      allowedOrigins: ["*.github.dev", "*.app.github.dev"]
    }
  }
};

export default nextConfig;
