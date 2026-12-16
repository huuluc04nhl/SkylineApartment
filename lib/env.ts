import 'server-only';
import { z } from 'zod';
import { getPublicEnv, publicEnvSchema } from './env.public';

export { getPublicEnv, publicEnvSchema };

export const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, 'Thiếu SUPABASE_SERVICE_ROLE_KEY'),
  RESIDENT_CARD_SECRET: z.string().min(32, 'RESIDENT_CARD_SECRET phải tối thiểu 32 ký tự').optional(),
  OTP_SECRET: z.string().min(32, 'OTP_SECRET phải tối thiểu 32 ký tự').optional(),
  SMS_PROVIDER: z.enum(['console', 'esms', 'twilio_verify']).default('console'),
  CRON_SECRET: z.string().min(1).optional(),
  FACE_MATCH_MAX_DISTANCE: z.coerce.number().positive().max(2).default(0.5),
  GEMINI_API_KEY: z.string().min(1, 'Thiếu GEMINI_API_KEY').optional(),
  VNP_TMN_CODE: z.string().min(1, 'Thiếu VNP_TMN_CODE'),
  VNP_HASH_SECRET: z.string().min(1, 'Thiếu VNP_HASH_SECRET'),
  VNP_URL: z.string().url('VNP_URL phải là URL hợp lệ').default('https://sandbox.vnpayment.vn/paymentv2/vpcpay.html'),
  SEPAY_API_KEY: z.string().min(1).optional(),
  SEPAY_DEMO_AMOUNT: z.coerce.number().nonnegative().default(0),
});

export function getServerEnv() {
  getPublicEnv();
  const parsed = serverEnvSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    RESIDENT_CARD_SECRET: process.env.RESIDENT_CARD_SECRET || undefined,
    OTP_SECRET: process.env.OTP_SECRET || undefined,
    SMS_PROVIDER: process.env.SMS_PROVIDER || undefined,
    CRON_SECRET: process.env.CRON_SECRET || undefined,
    FACE_MATCH_MAX_DISTANCE: process.env.FACE_MATCH_MAX_DISTANCE || undefined,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || undefined,
    VNP_TMN_CODE: process.env.VNP_TMN_CODE,
    VNP_HASH_SECRET: process.env.VNP_HASH_SECRET,
    VNP_URL: process.env.VNP_URL || undefined,
    SEPAY_API_KEY: process.env.SEPAY_API_KEY || undefined,
    SEPAY_DEMO_AMOUNT: process.env.SEPAY_DEMO_AMOUNT || undefined,
  });

  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Thiếu hoặc sai biến môi trường server: ${missing}`);
  }
  return parsed.data;
}
