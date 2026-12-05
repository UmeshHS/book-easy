import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import authRoutes from './src/server/routes/authRoutes.ts';
import publicRoutes from './src/server/routes/publicRoutes.ts';
import businessRoutes from './src/server/routes/businessRoutes.ts';
import adminRoutes from './src/server/routes/adminRoutes.ts';
import webhookRoutes from './src/server/routes/webhookRoutes.ts';
import { getProviderStatus, processDueReminders } from './src/server/providers.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Webhook routes need raw body verification before json() parsing
  app.use('/api/webhooks', webhookRoutes);

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    const providers = getProviderStatus();
    res.json({
      status: 'ok',
      service: 'bookeasy',
      optionalIntegrations: {
        emailResend: providers.resend.configured,
        whatsappMeta: providers.whatsapp.configured,
        razorpay: providers.razorpay.configured,
        stripe: providers.stripe.configured,
      },
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/businesses', businessRoutes);
  app.use('/api/admin', adminRoutes);

  // Return clean JSON 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Scheduled background reminder worker (runs lazily every 5 minutes without startup DB probes)
  const reminderTimer = setInterval(() => {
    processDueReminders().catch((err) => {
      console.error('Background reminder processor error:', err);
    });
  }, 5 * 60 * 1000);
  reminderTimer.unref();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BookEasy server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BookEasy server:', err);
  process.exit(1);
});
