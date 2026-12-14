import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { adminActivityNotifier } from './middleware/adminActivityNotifier.js';
import authRoutes from './routes/auth.routes.js';
import scheduleRoutes from './routes/schedule.routes.js';
import categoryRoutes from './routes/category.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import integrationRoutes from './routes/integration.routes.js';
import statsSettingsRoutes from './routes/statsSettings.routes.js';
import extensionsRoutes from './routes/extensions.routes.js';
import adminRoutes from './routes/admin.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  const configuredOrigins = env.frontendUrl
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin:
        env.frontendUrl.trim() === '*'
          ? true
          : [
              ...configuredOrigins,
              'http://localhost:5173',
              'http://localhost:4173',
              'http://localhost:8080',
              'http://localhost',
            ],
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  // NFR-SEC-10: Rate limiting
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.nodeEnv === 'test',
    message: { error: 'Vượt giới hạn yêu cầu. Vui lòng thử lại sau ít phút.' },
  });
  const authStrictLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.nodeEnv === 'test',
    message: { error: 'Quá nhiều lần thử xác thực từ IP này. Vui lòng thử lại sau 15 phút.' },
  });
  app.use('/api', apiLimiter);
  app.use('/api/auth/login', authStrictLimiter);
  app.use('/api/auth/register', authStrictLimiter);
  app.use('/api/auth/forgot-password', authStrictLimiter);
  app.use('/api/auth/send-register-code', authStrictLimiter);
  app.use('/api', adminActivityNotifier);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'dailyflow-backend', timestamp: new Date().toISOString() });
  });

  app.use('/api', authRoutes);
  app.use('/api', scheduleRoutes);
  app.use('/api', categoryRoutes);
  app.use('/api', notificationRoutes);
  app.use('/api', integrationRoutes);
  app.use('/api', statsSettingsRoutes);
  app.use('/api', extensionsRoutes);
  app.use('/api', adminRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint không tồn tại.' });
  });

  app.use(errorHandler);
  return app;
}
