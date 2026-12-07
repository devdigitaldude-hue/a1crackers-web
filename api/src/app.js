import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cors from 'cors';
import hpp from 'hpp';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import mongoose from 'mongoose';
import { leadsRouter } from './routes/leads.js';
import { adminRouter } from './routes/admin.js';
import { errorHandler, notFound } from './middleware/errors.js';

export function createApp(config) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // Add pixel hosts here when enabling Meta Pixel / Google Ads (see DEPLOY.md).
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'https://img.youtube.com', 'https://i.ytimg.com'],
        frameSrc: ['https://www.youtube-nocookie.com', 'https://www.youtube.com'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: config.isProd ? [] : null,
      },
    },
  }));
  app.use(compression());

  if (!config.isTest) {
    // Path only (no query string / body) so phone numbers and search terms never reach the logs.
    morgan.token('p', (req) => req.path);
    app.use(morgan(config.isProd ? ':remote-addr :method :p :status :response-time ms' : ':method :p :status :response-time ms'));
  }

  app.use(cors({ origin: config.clientOrigins, credentials: true }));
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());
  app.use(mongoSanitize());
  app.use(hpp());

  // Never index the API or the admin area.
  app.use(['/api', '/admin'], (_req, res, next) => { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); next(); });
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

  app.get('/api/health', (_req, res) => {
    const up = mongoose.connection.readyState === 1;
    res.status(up ? 200 : 503).json({ status: up ? 'ok' : 'degraded', db: up ? 'connected' : 'disconnected', uptime: Math.round(process.uptime()) });
  });
  app.use('/api/leads', leadsRouter(config));
  app.use('/api/admin', adminRouter(config));
  app.use('/api', notFound);

  if (config.serveStatic && fs.existsSync(path.join(config.staticDir, 'index.html'))) {
    app.use('/assets', express.static(path.join(config.staticDir, 'assets'), { maxAge: '1y', immutable: true }));
    app.use(express.static(config.staticDir, { maxAge: '1d', index: false }));
    // SPA fallback: /admin, /admin/leads/... etc. all get index.html
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(config.staticDir, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
