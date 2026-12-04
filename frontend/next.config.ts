import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Внутри Docker API доступен по имени сервиса; в production /api/v1 отдаёт Nginx
const API = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Рисунки занятий в HTML ссылаются на /api/v1/files/{id} относительно сайта —
  // в разработке этот путь проксируется на FastAPI
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${API}/:path*` }];
  },
};

export default withNextIntl(nextConfig);
