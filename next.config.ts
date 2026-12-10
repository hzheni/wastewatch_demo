import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These two packages load native code or start a separate process, so
  // Next.js should use them as-is instead of bundling them.
  serverExternalPackages: ["better-sqlite3", "@anthropic-ai/claude-agent-sdk"],
};

export default nextConfig;
