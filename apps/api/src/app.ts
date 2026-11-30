import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { requestContextMiddleware } from './middleware/requestContext';
import { errorHandler } from './middleware/errorHandler';
import authRoutes from './modules/auth.routes';
import productsRoutes from './modules/products.routes';
import quotesRoutes from './modules/quotes.routes';
import policiesRoutes from './modules/policies.routes';
import claimsRoutes from './modules/claims.routes';
import settlementsRoutes from './modules/settlements.routes';
import adminRoutes from './modules/admin.routes';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: env.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = buf;
      },
    })
  );
  app.use(requestContextMiddleware);

  const authLimiter = rateLimit({
    windowMs: 60_000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use('/api/v1/auth', authLimiter, authRoutes);
  app.use('/api/v1/products', productsRoutes);
  app.use('/api/v1/quotes', quotesRoutes);
  app.use('/api/v1/policies', policiesRoutes);
  app.use('/api/v1/claims', claimsRoutes);
  app.use('/api/v1/settlements', settlementsRoutes);
  app.use('/api/v1', adminRoutes);

  app.use((req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `Route ${req.method} ${req.originalUrl} does not exist`,
        requestId: req.requestId,
      },
    });
  });

  app.use(errorHandler);
  return app;
}
