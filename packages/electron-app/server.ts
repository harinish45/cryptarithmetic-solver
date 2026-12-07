import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

import agentHandler from './api/agent.js';
import solveHandler from './api/solve.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(bodyParser.json());

function createResShim(res: express.Response) {
    let statusCode = 200;
    const resShim = {
        setHeader: (name: string, value: string) => {
            res.setHeader(name, value);
            return resShim;
        },
        status: (code: number) => {
            statusCode = code;
            return resShim;
        },
        json: (data: unknown) => {
            res.status(statusCode).json(data);
            return resShim;
        },
        end: () => {
            res.status(statusCode).end();
            return resShim;
        },
    };
    return resShim;
}

app.all('/api/agent', async (req, res) => {
    try {
        await agentHandler(req as any, createResShim(res) as any);
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error('[Agent Error]:', e);
        res.status(500).json({ error: msg });
    }
});

app.all('/api/solve', async (req, res) => {
    try {
        await solveHandler(req as any, createResShim(res) as any);
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error('[Solve Error]:', e);
        res.status(500).json({ error: msg });
    }
});

app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

const isProduction = process.env.NODE_ENV === 'production';
if (isProduction) {
    const rendererDir = fs.existsSync(path.join(__dirname, 'renderer'))
        ? path.join(__dirname, 'renderer')
        : path.join(__dirname, 'dist/renderer');
    app.use(express.static(rendererDir));

    app.get('*', (_req, res) => {
        res.sendFile(path.join(rendererDir, 'index.html'));
    });
}

app.listen(PORT, () => {
    const mode = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
        ? 'Gemini ADK + Local CSP Fallback'
        : 'Local CSP Reasoning (BYOK supported)';
    console.log(`Cryptarithmetic Solver API running on http://localhost:${PORT} [${mode}]`);
});

export default app;
