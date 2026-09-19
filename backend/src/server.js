import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import metaRoutes from './routes/meta.routes.js';
import waRoutes from './routes/whatsapp.routes.js';
import igRoutes from './routes/instagram.routes.js';
import authRoutes from './routes/auth.routes.js';
import contactsRoutes from './routes/contacts.routes.js';
import conversationsRoutes from './routes/conversations.routes.js';
import pipelineRoutes from './routes/pipeline.routes.js';
import messagesRoutes from './routes/messages.routes.js';
import activitiesRoutes from './routes/activities.routes.js';
import tagsRoutes from './routes/tags.routes.js';
import { errorHandler, notFound } from './middleware/error.middleware.js';

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json());
app.use(morgan('dev'));

app.get(['/health', '/api/health'], (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

// Public routes
app.use('/api/auth', authRoutes);

// Protected CRM routes
app.use('/api/contacts', contactsRoutes);
app.use('/api/conversations', conversationsRoutes);
app.use('/api/pipeline', pipelineRoutes);
app.use('/api/messages', messagesRoutes);
app.use('/api/activities', activitiesRoutes);
app.use('/api/tags', tagsRoutes);

// Meta API routes (existing)
app.use('/api/meta', metaRoutes);
app.use('/api/whatsapp', waRoutes);
app.use('/api/instagram', igRoutes);

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});