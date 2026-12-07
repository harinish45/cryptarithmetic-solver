import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { SolverAlgorithm } from '@cryptarithmetic/shared';
import { solvePuzzle } from '@cryptarithmetic/solver-core';

const VALID_ALGORITHMS = new Set<SolverAlgorithm>([
    'hybrid',
    'backtracking',
    'ac3',
    'brute-force',
]);

function parseBody(req: VercelRequest): Record<string, unknown> {
    if (!req.body) return {};
    if (typeof req.body === 'string') {
        try {
            return JSON.parse(req.body) as Record<string, unknown>;
        } catch {
            return {};
        }
    }
    return req.body as Record<string, unknown>;
}

export default function handler(req: VercelRequest, res: VercelResponse) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(204).end();
    }

    if (req.method === 'GET') {
        const queryExpr = typeof req.query?.expression === 'string' ? req.query.expression.trim() : '';
        if (queryExpr) {
            const rawAlgo = typeof req.query?.algorithm === 'string' ? req.query.algorithm : 'hybrid';
            const algorithm: SolverAlgorithm = VALID_ALGORITHMS.has(rawAlgo as SolverAlgorithm)
                ? (rawAlgo as SolverAlgorithm)
                : 'hybrid';
            const maxSol = Math.min(25, Math.max(1, Number(req.query?.maxSolutions) || 10));
            const result = solvePuzzle(queryExpr, algorithm, maxSol, true, true);
            return res.status(200).json(result);
        }

        return res.status(200).json({
            ok: true,
            endpoint: '/api/solve',
            methods: ['GET', 'POST'],
            algorithms: ['hybrid', 'backtracking', 'ac3', 'brute-force'],
            example: {
                expression: 'SEND + MORE = MONEY',
                algorithm: 'hybrid',
                maxSolutions: 10,
            },
        });
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
        const body = parseBody(req);
        const expression = typeof body.expression === 'string' ? body.expression.trim() : '';
        const rawAlgo = typeof body.algorithm === 'string' ? body.algorithm : 'hybrid';
        const algorithm: SolverAlgorithm = VALID_ALGORITHMS.has(rawAlgo as SolverAlgorithm)
            ? (rawAlgo as SolverAlgorithm)
            : 'hybrid';
        const maxSolutions = Math.min(25, Math.max(1, Number(body.maxSolutions) || 10));

        if (!expression) {
            return res.status(400).json({
                success: false,
                solutions: [],
                stats: {
                    algorithm,
                    solveTimeMs: 0,
                    nodesExplored: 0,
                    backtracks: 0,
                    solutionsFound: 0,
                },
                error: 'Missing expression',
            });
        }

        const result = solvePuzzle(expression, algorithm, maxSolutions, true, true);
        return res.status(200).json(result);
    } catch (error) {
        return res.status(500).json({
            success: false,
            solutions: [],
            stats: {
                algorithm: 'hybrid',
                solveTimeMs: 0,
                nodesExplored: 0,
                backtracks: 0,
                solutionsFound: 0,
            },
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
