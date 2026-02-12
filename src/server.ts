import 'dotenv/config';
import express from 'express';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { loadDataset, getStats, addEntry, generateId } from './dataset.js';
import { runDebate } from './agents/debate-engine.js';
import type { DebateRecord } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(join(__dirname, '..', 'public')));

// API: Get all debates
app.get('/api/debates', (_req, res) => {
  const dataset = loadDataset();
  res.json(dataset.reverse());
});

// API: Get single debate
app.get('/api/debates/:id', (req, res) => {
  const dataset = loadDataset();
  const entry = dataset.find(e => e.id === req.params.id);
  if (!entry) return res.status(404).json({ error: 'Debate não encontrado' });
  res.json(entry);
});

// API: Get stats
app.get('/api/stats', (_req, res) => {
  res.json(getStats());
});

// SSE: Evaluate a claim with multi-round debate
app.post('/api/evaluate', async (req, res) => {
  const { claim, durationSeconds = 120 } = req.body;
  if (!claim || typeof claim !== 'string') {
    return res.status(400).json({ error: 'Afirmação é obrigatória' });
  }

  const duration = Math.max(30, Math.min(600, Number(durationSeconds) || 120));

  // SSE headers
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('status', { message: `Debate iniciado (${duration}s)`, duration });

  console.log(`[debate] Iniciando: "${claim}" (${duration}s)`);

  try {
    const result = await runDebate(claim, duration, (event) => {
      switch (event.type) {
        case 'phase':
          console.log(`[debate] Fase: ${event.phase} (rodada ${event.round})`);
          sendEvent('phase', { phase: event.phase, round: event.round });
          break;
        case 'pro':
          console.log(`[debate] Pro rodada ${event.round} - ${event.content.length} chars`);
          sendEvent('pro', { round: event.round, content: event.content });
          break;
        case 'contra':
          console.log(`[debate] Contra rodada ${event.round} - ${event.content.length} chars`);
          sendEvent('contra', { round: event.round, content: event.content });
          break;
        case 'closing_pro':
          console.log(`[debate] Closing pro - ${event.content.length} chars`);
          sendEvent('closing_pro', { content: event.content });
          break;
        case 'closing_contra':
          console.log(`[debate] Closing contra - ${event.content.length} chars`);
          sendEvent('closing_contra', { content: event.content });
          break;
        case 'judging':
          console.log(`[debate] Juiz avaliando...`);
          sendEvent('judging', {});
          break;
        case 'error':
          console.error(`[debate] Erro: ${event.message}`);
          sendEvent('error', { message: event.message });
          break;
      }
    });

    if (!result) {
      console.error('[debate] Resultado nulo');
      sendEvent('error', { message: 'Debate incompleto — verifique os logs do servidor' });
      res.end();
      return;
    }

    const record: DebateRecord = {
      id: generateId(),
      timestamp: new Date().toISOString(),
      claim,
      rounds: result.rounds,
      proArgument: result.proArgument,
      contraArgument: result.contraArgument,
      verdict: result.verdict,
      durationSeconds: duration,
    };

    addEntry(record);
    console.log(`[debate] Concluido: ${record.id} — ${result.verdict.decision}`);
    sendEvent('result', record);
    sendEvent('done', {});
    res.end();
  } catch (error) {
    console.error('[debate] Erro fatal:', error);
    sendEvent('error', { message: String(error) });
    res.end();
  }
});

app.listen(PORT, () => {
  console.log(`\n⚖️  Agente Verificador — Web UI`);
  console.log(`   http://localhost:${PORT}\n`);
});
