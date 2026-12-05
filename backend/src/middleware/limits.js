import rateLimit from 'express-rate-limit';

const common = { standardHeaders: true, legacyHeaders: false };

export const authLimiter = rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 15 });
export const downloadLimiter = rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 40 });
export const readLimiter = rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 400 });
export const assistantLimiter = rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 40 });
