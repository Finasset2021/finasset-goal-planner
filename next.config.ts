import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@react-pdf/renderer", "pdfkit"],
  // Ship pdfkit's built-in font data with the PDF route; the file tracer can miss it.
  outputFileTracingIncludes: { "/api/advisor/leads/[id]/pdf": ["./node_modules/pdfkit/js/**/*"] },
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
