// backend/src/server.js
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

import generateRoute from './routes/generate.js';
import exportRoute from './routes/export.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT ?? 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Routes
app.use('/generate', generateRoute);
app.use('/export', exportRoute);

// 404
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`Enterprise Infographic Backend running on http://localhost:${PORT}`);
  console.log(`Supported LLM providers: claude, openai, azure, ollama`);
});

export default app;
