import { config as loadEnv } from "dotenv";
import { z } from "zod";

loadEnv();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  DATABASE_URL: z.string().min(1),
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  VIDEO_PROVIDER: z.enum(["zoom"]).default("zoom"),
  ZOOM_BASE_URL: z.string().url().default("https://zoom.example.local"),
  VIDEO_MEETING_TTL_MINUTES: z.coerce.number().int().positive().default(120),
  COOKIE_SECRET: z.string().min(32),
  SESSION_COOKIE_NAME: z.string().min(1).default("appointment_session"),
  CSRF_COOKIE_NAME: z.string().min(1).default("appointment_csrf"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().max(24 * 30).default(24),
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  DEV_SEED_ADMIN_EMAIL: z.string().email().optional(),
  DEV_SEED_ADMIN_PASSWORD: z.string().min(12).optional(),
});

export type AppEnv = z.infer<typeof envSchema>;
export const env = envSchema.parse(process.env);
