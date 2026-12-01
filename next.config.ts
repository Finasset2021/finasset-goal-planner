import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The PDF route reads its font and logo from disk; make sure serverless builds include them.
  outputFileTracingIncludes: { "/api/advisor/leads/[id]/pdf": ["./assets/fonts/**", "./public/finasset-logo.png"] },
  serverExternalPackages: ["@react-pdf/renderer"],
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }, {
      // The public planner may be embedded on finasset.in later; the advisor area never should be.
      source: "/advisor/:path*",
      headers: [{ key: "X-Frame-Options", value: "DENY" }],
    }];
  },
};

export default nextConfig;
