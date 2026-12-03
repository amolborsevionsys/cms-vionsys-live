/**
 * CMS frontend configuration. This app has no database and no secrets of its own: all data and
 * business logic live in the Vionsys backend API (cms-vionsys), reached at BACKEND_API_URL.
 */
const clean = (value: string | undefined) => {
  const trimmed = value?.trim().replace(/^["']|["']$/g, '').trim();
  return trimmed ? trimmed : undefined;
};

export const env = {
  /** Backend API base, including the version prefix, e.g. https://api.example.com/api/v1. Server-only. */
  BACKEND_API_URL: (clean(process.env.BACKEND_API_URL) ?? 'http://localhost:5000/api/v1').replace(/\/+$/, ''),
  /** The public website, for "view live" and preview links. */
  VIONSYS_FRONTEND_BASE_URL: (clean(process.env.VIONSYS_FRONTEND_BASE_URL) ?? 'https://www.vionsys.com').replace(/\/+$/, ''),
  CMS_BASE_URL: (clean(process.env.CMS_BASE_URL) ?? 'https://cms.vionsys.com').replace(/\/+$/, ''),
  NODE_ENV: process.env.NODE_ENV || 'development',
};
