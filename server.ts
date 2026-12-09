import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { AppDatabase } from './server/db.ts';
import { EmbeddingService, VectorStore } from './server/embeddings.ts';
import { ProductionLLMService } from './server/llm.ts';
import { createApiRouter } from './server/routes.ts';

export async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  const db = new AppDatabase(process.env.DATABASE_PATH || './data/notesphere.db');
  const embeddings = new EmbeddingService();
  const vectorStore = new VectorStore(db);
  const llm = new ProductionLLMService();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Strict origin allowlist CORS when CORS_ORIGINS is provided (never wildcard '*' on authenticated endpoints)
  const allowedOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const apiRouter = createApiRouter({ db, embeddings, vectorStore, llm });
  app.use('/api', apiRouter);
  app.use('/api/v1', apiRouter);

  const isProduction = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProduction && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Chat with Your Workshop Notes server running on http://localhost:${port}`);
  });
}

if (process.env.NODE_ENV !== 'test') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
