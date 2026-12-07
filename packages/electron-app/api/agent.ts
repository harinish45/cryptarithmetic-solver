import type { VercelRequest, VercelResponse } from '@vercel/node';
import dotenv from 'dotenv';

dotenv.config();

import { LlmAgent, Runner, InMemorySessionService, FunctionTool, toStructuredEvents, Gemini } from '@google/adk';
import { solvePuzzle, parsePuzzle, buildCSP, ac3 } from '@cryptarithmetic/solver-core';
import type { PuzzleAST, Solution } from '@cryptarithmetic/shared';

// ============================================================
// Conversation Context & State Management
// ============================================================

interface ConversationContext {
    currentPuzzle?: string;
    puzzleHistory: string[];
    hintsUsed: number;
    lastToolUsed?: string;
    userPreferences?: {
        difficulty?: string;
        hintLevel?: number;
    };
}

interface UserSession {
    sessionId: string;
    context: ConversationContext;
    messageCount: number;
    createdAt: number;
    lastActivity: number;
}

const userSessions = new Map<string, UserSession>();

function getOrCreateSession(sessionId: string): UserSession {
    let session = userSessions.get(sessionId);
    if (!session) {
        session = {
            sessionId,
            context: {
                puzzleHistory: [],
                hintsUsed: 0,
            },
            messageCount: 0,
            createdAt: Date.now(),
            lastActivity: Date.now(),
        };
        userSessions.set(sessionId, session);
    }
    session.lastActivity = Date.now();
    return session;
}

function updateContext(session: UserSession, updates: Partial<ConversationContext>): void {
    session.context = { ...session.context, ...updates };
}

// ============================================================
// Verified Puzzle Pool & CSP Tools
// ============================================================

const VERIFIED_PUZZLES: Record<'easy' | 'medium' | 'hard', string[]> = {
    easy: [
        'NO + NO = BIG',
        'SUN + FUN = SWIM',
        'CAT + DOG = PET',
        'ONE + ONE = TWO',
        'AB + C = DE',
        'WHO - IS = HE',
    ],
    medium: [
        'EAT + THAT = APPLE',
        'TO + GO = OUT',
        'ODD + ODD = EVEN',
        'TWO + TWO = FOUR',
        'USA + USSR = PEACE',
        'SO + MANY = MORE',
        'LET + IT = SNOW',
        'FOUR + FIVE = NINE',
    ],
    hard: [
        'SEND + MORE = MONEY',
        'BASE + BALL = GAMES',
        'CROSS + ROADS = DANGER',
        'DONALD + GERALD = ROBERT',
        'FORTY + TEN + TEN = SIXTY',
        'POTATO + TOMATO = PUMPKIN',
        'RING + BELL = CHIME',
        'POINT + ZERO = ENERGY',
    ],
};

function generatePuzzle(
    difficulty: string = 'medium',
    excludePuzzles: string[] = []
): { expression: string; difficulty: 'easy' | 'medium' | 'hard'; solution: Record<string, number> } {
    const normalizedDiff: 'easy' | 'medium' | 'hard' =
        difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
    const pool = VERIFIED_PUZZLES[normalizedDiff];
    const available = pool.filter((expr) => !excludePuzzles.includes(expr));
    const candidates = available.length > 0 ? available : pool;
    const expression = candidates[Math.floor(Math.random() * candidates.length)];

    const result = solvePuzzle(expression, 'hybrid', 1, false);
    return {
        expression,
        difficulty: normalizedDiff,
        solution: result.success && result.solutions[0] ? result.solutions[0].mapping : {},
    };
}

function validatePuzzle(expression: string): {
    valid: boolean;
    error?: string;
    details?: Record<string, unknown>;
} {
    try {
        const puzzle: PuzzleAST = parsePuzzle(expression);
        const result = solvePuzzle(expression, 'hybrid', 1, false);

        return {
            valid: true,
            details: {
                expression: puzzle.expression,
                operands: puzzle.operands,
                result: puzzle.result,
                operator: puzzle.operator,
                uniqueLetters: puzzle.uniqueLetters.length,
                leadingLetters: puzzle.leadingLetters,
                solvable: result.success,
                solutions: result.solutions.length,
                solveTimeMs: Number(result.stats.solveTimeMs.toFixed(2)),
            },
        };
    } catch (e: unknown) {
        return { valid: false, error: e instanceof Error ? e.message : String(e) };
    }
}

function explainSolution(
    expression: string,
    hintLevel: number = 1
): { hints: string[]; ac3Insights: string[]; solution?: Record<string, number>; level: number } {
    const hints: string[] = [];
    const ac3Insights: string[] = [];

    try {
        const puzzle: PuzzleAST = parsePuzzle(expression);
        const csp = buildCSP(puzzle);
        const reduced = ac3(csp.variables, puzzle);

        if (hintLevel >= 1) {
            hints.push(
                `Puzzle "${puzzle.expression}" uses ${puzzle.uniqueLetters.length} unique letters (${puzzle.uniqueLetters.join(', ')}).`
            );
            hints.push(
                `Leading letters (${puzzle.leadingLetters.join(', ')}) cannot be 0, so their initial domains are {1..9}.`
            );
        }

        if (reduced) {
            const forced = reduced.filter((v) => v.domain.length === 1);
            const narrowed = reduced.filter((v) => v.domain.length > 1 && v.domain.length <= 4);
            for (const v of forced) {
                ac3Insights.push(`AC-3 forces ${v.letter} = ${v.domain[0]}.`);
            }
            for (const v of narrowed.slice(0, 3)) {
                ac3Insights.push(`AC-3 narrows ${v.letter} to {${v.domain.join(', ')}}.`);
            }
        } else {
            ac3Insights.push('AC-3 detected an immediate domain contradiction — this puzzle has no valid solution.');
        }

        if (hintLevel >= 2) {
            const maxLen = Math.max(...puzzle.operands.map((w) => w.length), puzzle.result.length);
            if (puzzle.operator === '+' && puzzle.result.length > Math.max(...puzzle.operands.map((w) => w.length))) {
                hints.push(
                    `Because the sum "${puzzle.result}" is longer than every addend, its leading digit '${puzzle.result[0]}' comes purely from a carry-out.`
                );
            }
            const colSummaries: string[] = [];
            for (let col = 0; col < Math.min(3, maxLen); col++) {
                const ops = puzzle.operands
                    .map((w) => w[w.length - 1 - col])
                    .filter(Boolean);
                const resChar = puzzle.result[puzzle.result.length - 1 - col] ?? '(carry)';
                const place = col === 0 ? 'Units' : col === 1 ? 'Tens' : 'Hundreds';
                colSummaries.push(`${place}: ${ops.join(` ${puzzle.operator} `)} → ${resChar}`);
            }
            if (colSummaries.length > 0) {
                hints.push(`Right-to-left columns: ${colSummaries.join(' | ')}`);
            }
        }

        const result = solvePuzzle(expression, 'hybrid', 1, false);
        if (hintLevel >= 3 && result.success && result.solutions[0]) {
            const entries = Object.entries(result.solutions[0].mapping).sort(([a], [b]) => a.localeCompare(b));
            const revealCount = Math.max(1, Math.ceil(entries.length / 3));
            const sample = entries.slice(0, revealCount).map(([k, v]) => `${k}=${v}`).join(', ');
            hints.push(`Anchor clue: ${sample}. Use forward checking + column carries from there.`);
        }

        return {
            hints: [...hints, ...ac3Insights],
            ac3Insights,
            solution: result.success && result.solutions[0] ? result.solutions[0].mapping : undefined,
            level: hintLevel,
        };
    } catch (e: unknown) {
        return {
            hints: [`Could not analyze "${expression}": ${e instanceof Error ? e.message : String(e)}`],
            ac3Insights: [],
            level: hintLevel,
        };
    }
}

// ============================================================
// Local Intelligent CSP Assistant Fallback (Zero-Key Ready)
// ============================================================

function extractPuzzleExpression(text: string): string | null {
    const match = text.match(/([A-Za-z]+(?:\s*[+\-*/]\s*[A-Za-z]+)+\s*=\s*[A-Za-z]+)/);
    return match ? match[1].toUpperCase().replace(/\s+/g, ' ').trim() : null;
}

function runLocalAssistant(
    userText: string,
    session: UserSession,
    clientPuzzle?: string
): { text: string; suggestedPuzzle?: string } {
    const lower = userText.toLowerCase();
    const extracted = extractPuzzleExpression(userText);
    const activePuzzle = extracted || clientPuzzle?.trim() || session.context.currentPuzzle || 'SEND + MORE = MONEY';

    if (extracted) {
        updateContext(session, { currentPuzzle: extracted });
    } else if (clientPuzzle?.trim() && !session.context.currentPuzzle) {
        updateContext(session, { currentPuzzle: clientPuzzle.trim() });
    }

    // 1. Generate new puzzle
    if (/\b(generate|new puzzle|random puzzle|create puzzle|another puzzle)\b/.test(lower) || /\b(give me|make me)\s+(a\s+)?(new\s+|easy\s+|medium\s+|hard\s+)?puzzle\b/.test(lower)) {
        const diff = /\beasy\b/.test(lower)
            ? 'easy'
            : /\bhard\b/.test(lower)
                ? 'hard'
                : 'medium';
        const generated = generatePuzzle(diff, session.context.puzzleHistory);
        updateContext(session, {
            currentPuzzle: generated.expression,
            puzzleHistory: [...session.context.puzzleHistory, generated.expression],
            hintsUsed: 0,
            lastToolUsed: 'generate_puzzle',
        });

        const parsed = parsePuzzle(generated.expression);
        return {
            suggestedPuzzle: generated.expression,
            text: [
                `Here is a verified **${generated.difficulty}** puzzle:`,
                ``,
                `**\`${generated.expression}\`**`,
                ``,
                `- Unique letters (${parsed.uniqueLetters.length}/10): ${parsed.uniqueLetters.join(', ')}`,
                `- Leading non-zero letters: ${parsed.leadingLetters.join(', ')}`,
                ``,
                `Ask me for a **hint**, **validate**, or **solve** whenever you're ready!`,
            ].join('\n'),
        };
    }

    // 2. Validate puzzle
    if (/\b(validate|valid|check|solvable|possible)\b/.test(lower)) {
        const v = validatePuzzle(activePuzzle);
        updateContext(session, { currentPuzzle: activePuzzle, lastToolUsed: 'validate_puzzle' });
        if (!v.valid) {
            return {
                text: `Validation failed for \`${activePuzzle}\`: ${v.error}`,
            };
        }
        const d = v.details!;
        return {
            text: [
                `Validation for **\`${d.expression}\`**:`,
                `- Operands: ${(d.operands as string[]).join(', ')} | Operator: \`${d.operator}\` | Result: \`${d.result}\``,
                `- Unique letters: ${d.uniqueLetters}/10`,
                `- Leading letters (≠ 0): ${(d.leadingLetters as string[]).join(', ')}`,
                `- Solvable: ${d.solvable ? `Yes (verified in ${d.solveTimeMs} ms)` : 'No valid digit assignment exists'}`,
            ].join('\n'),
        };
    }

    // 3. Solve puzzle
    if (/\b(solve|solution|answer|full|reveal)\b/.test(lower)) {
        const result = solvePuzzle(activePuzzle, 'hybrid', 3, true);
        updateContext(session, { currentPuzzle: activePuzzle, lastToolUsed: 'solve_puzzle' });

        if (!result.success || result.solutions.length === 0) {
            return {
                text: `No valid solution exists for \`${activePuzzle}\`. ${result.error ? `(${result.error})` : ''}`,
            };
        }

        const primary = result.solutions[0];
        const mappingStr = Object.entries(primary.mapping)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `${k}=${v}`)
            .join(', ');

        return {
            text: [
                `Solved **\`${activePuzzle}\`** (${result.stats.solveTimeMs.toFixed(2)} ms, ${result.stats.nodesExplored} nodes, ${result.stats.backtracks} backtracks):`,
                ``,
                `- **Equation:** \`${primary.substituted}\``,
                `- **Mapping:** ${mappingStr}`,
                result.solutions.length > 1 ? `- Found ${result.solutions.length} solutions (showing #1).` : `- This solution is unique within the checked limit.`,
            ].filter(Boolean).join('\n'),
        };
    }

    // 4. Progressive hints / CSP explanation
    if (/\b(hint|clue|help|stuck|explain|step|ac3|ac-3|mrv|lcv|carry|how)\b/.test(lower)) {
        const nextLevel = Math.min(3, session.context.hintsUsed + 1);
        const exp = explainSolution(activePuzzle, nextLevel);
        updateContext(session, {
            currentPuzzle: activePuzzle,
            hintsUsed: nextLevel,
            lastToolUsed: 'explain_solution',
        });

        return {
            text: [
                `CSP Hint (Level ${nextLevel}/3) for **\`${activePuzzle}\`**:`,
                ``,
                ...exp.hints.map((h) => `• ${h}`),
                ``,
                nextLevel < 3
                    ? `Ask for another **hint** for deeper column clues, or ask to **solve** it.`
                    : `Want the complete digit assignment? Just ask me to **solve** \`${activePuzzle}\`.`,
            ].join('\n'),
        };
    }

    // 5. Default contextual guide
    const v = validatePuzzle(activePuzzle);
    const meta = v.valid && v.details
        ? `(${v.details.uniqueLetters}/10 unique letters, ${v.details.solvable ? 'solvable' : 'unsolvable'})`
        : '';

    return {
        text: [
            `Active puzzle: **\`${activePuzzle}\`** ${meta}`,
            ``,
            `I'm running in **Local CSP Reasoning mode** (no API key needed; you can also supply a Gemini key via BYOK). Try asking:`,
            `• "Give me a **hint**" (progressive AC-3 + column deduction)`,
            `• "**Solve** ${activePuzzle}"`,
            `• "**Generate** a hard puzzle" or "**Generate** an easy puzzle"`,
            `• "**Validate** CAT + DOG = PET"`,
        ].join('\n'),
    };
}

// ============================================================
// ADK Function Tools (used when Gemini API key is configured)
// ============================================================

const solveTool = new FunctionTool({
    name: 'solve_puzzle',
    description: 'Solve a cryptarithmetic puzzle. Returns solutions with their mappings and stats.',
    parameters: {
        type: 'OBJECT',
        properties: {
            expression: { type: 'STRING', description: 'The puzzle expression, e.g. "SEND + MORE = MONEY"' },
            maxSolutions: { type: 'NUMBER', description: 'Max solutions to return (default: 5)' },
        },
        required: ['expression'],
    } as any,
    execute: async (input: any, context?: { sessionId?: string }) => {
        try {
            const result = solvePuzzle(input.expression, 'hybrid', input.maxSolutions || 5, false);
            if (context?.sessionId) {
                const session = getOrCreateSession(context.sessionId);
                updateContext(session, {
                    currentPuzzle: input.expression,
                    lastToolUsed: 'solve_puzzle',
                });
            }
            return {
                success: result.success,
                solutionsFound: result.solutions.length,
                solutions: result.solutions.map((s: Solution) => ({
                    mapping: s.mapping,
                    substituted: s.substituted,
                })),
                stats: result.stats,
                error: result.error,
            };
        } catch (e: any) {
            return { success: false, error: e.message };
        }
    },
});

const generatePuzzleTool = new FunctionTool({
    name: 'generate_puzzle',
    description: 'Generate a verified solvable cryptarithmetic puzzle.',
    parameters: {
        type: 'OBJECT',
        properties: {
            difficulty: {
                type: 'STRING',
                enum: ['easy', 'medium', 'hard'],
                description: 'Difficulty: easy, medium, or hard',
            },
        },
        required: [],
    } as any,
    execute: async (input: any, context?: { sessionId?: string }) => {
        const session = context?.sessionId ? userSessions.get(context.sessionId) : null;
        const excludePuzzles = session?.context.puzzleHistory || [];
        const difficulty = input.difficulty || session?.context.userPreferences?.difficulty || 'medium';
        const puzzle = generatePuzzle(difficulty, excludePuzzles);

        if (context?.sessionId) {
            const sess = getOrCreateSession(context.sessionId);
            updateContext(sess, {
                currentPuzzle: puzzle.expression,
                puzzleHistory: [...sess.context.puzzleHistory, puzzle.expression],
                lastToolUsed: 'generate_puzzle',
                userPreferences: { ...sess.context.userPreferences, difficulty },
            });
        }
        return puzzle;
    },
});

const validatePuzzleTool = new FunctionTool({
    name: 'validate_puzzle',
    description: 'Validate a puzzle expression. Checks validity and solvability.',
    parameters: {
        type: 'OBJECT',
        properties: {
            expression: { type: 'STRING', description: 'Puzzle to validate' },
        },
        required: ['expression'],
    } as any,
    execute: async (input: any, context?: { sessionId?: string }) => {
        const result = validatePuzzle(input.expression);
        if (context?.sessionId && result.valid) {
            const session = getOrCreateSession(context.sessionId);
            updateContext(session, {
                currentPuzzle: input.expression,
                lastToolUsed: 'validate_puzzle',
            });
        }
        return result;
    },
});

const explainSolutionTool = new FunctionTool({
    name: 'explain_solution',
    description: 'Get progressive CSP & AC-3 hints (level 1-3) without revealing the full solution.',
    parameters: {
        type: 'OBJECT',
        properties: {
            expression: { type: 'STRING', description: 'The puzzle expression' },
            hintLevel: { type: 'NUMBER', description: 'Hint detail: 1=basic, 2=columns, 3=anchor clue' },
        },
        required: ['expression'],
    } as any,
    execute: async (input: any, context?: { sessionId?: string }) => {
        const session = context?.sessionId ? userSessions.get(context.sessionId) : null;
        const hintLevel = input.hintLevel || (session ? Math.min(3, session.context.hintsUsed + 1) : 1);
        const result = explainSolution(input.expression, hintLevel);
        if (context?.sessionId) {
            const sess = getOrCreateSession(context.sessionId);
            updateContext(sess, {
                currentPuzzle: input.expression,
                hintsUsed: hintLevel,
                lastToolUsed: 'explain_solution',
                userPreferences: { ...sess.context.userPreferences, hintLevel },
            });
        }
        return result;
    },
});

const contextTool = new FunctionTool({
    name: 'get_context',
    description: 'Get the current conversation context and user preferences.',
    parameters: {
        type: 'OBJECT',
        properties: {},
    } as any,
    execute: async (_input: any, context?: { sessionId?: string }) => {
        if (!context?.sessionId) return { message: 'No session ID provided' };
        const session = userSessions.get(context.sessionId);
        if (!session) return { message: 'No previous conversation context' };
        return {
            currentPuzzle: session.context.currentPuzzle,
            puzzlesGenerated: session.context.puzzleHistory.length,
            hintsUsed: session.context.hintsUsed,
            lastTool: session.context.lastToolUsed,
            preferences: session.context.userPreferences,
            messageCount: session.messageCount,
        };
    },
});

const sessionService = new InMemorySessionService();

function createRunner(apiKey: string): Runner {
    const agent = new LlmAgent({
        name: 'puzzle_assistant',
        model: new Gemini({
            model: 'gemini-2.5-flash',
            apiKey,
        }),
        description: 'An expert cryptarithmetic puzzle assistant with CSP reasoning and memory.',
        instruction: `You are an AI assistant in a Cryptarithmetic Solver app.
Use solve_puzzle, generate_puzzle, validate_puzzle, explain_solution, and get_context.
Be concise, friendly, and educational. Do not reveal the full solution unless explicitly asked.`,
        tools: [solveTool, generatePuzzleTool, validatePuzzleTool, explainSolutionTool, contextTool],
    });

    return new Runner({
        appName: 'cryptarithmetic-solver',
        agent,
        sessionService,
    });
}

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

// ============================================================
// API Handler
// ============================================================

export default async function handler(req: VercelRequest, res: VercelResponse) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-gemini-api-key');

    if (req.method === 'OPTIONS') {
        return res.status(204).end();
    }

    if (req.method === 'GET') {
        const hasServerKey = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
        return res.status(200).json({
            ok: true,
            mode: hasServerKey ? 'gemini-adk' : 'local-csp',
            byokSupported: true,
        });
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
        const body = parseBody(req);
        const messages = Array.isArray(body.messages) ? body.messages : null;
        const sessionId = typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : 'default-session';
        const currentPuzzle = typeof body.currentPuzzle === 'string' ? body.currentPuzzle : undefined;

        if (!messages || messages.length === 0) {
            return res.status(400).json({ error: 'Messages array is required' });
        }

        const userSession = getOrCreateSession(sessionId);
        userSession.messageCount++;

        const lastMessage = messages[messages.length - 1] as { content?: string };
        const userText = typeof lastMessage?.content === 'string' ? lastMessage.content : '';

        const headerKey = typeof req.headers['x-gemini-api-key'] === 'string' ? req.headers['x-gemini-api-key'].trim() : '';
        const bodyKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
        const envKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
        const effectiveApiKey = bodyKey || headerKey || envKey;

        if (effectiveApiKey) {
            try {
                const adkSession = await sessionService.getSession({
                    appName: 'cryptarithmetic-solver',
                    userId: 'web-user',
                    sessionId,
                });

                if (!adkSession) {
                    await sessionService.createSession({
                        appName: 'cryptarithmetic-solver',
                        userId: 'web-user',
                        sessionId,
                    });
                }

                const contextualPrompt = currentPuzzle
                    ? `[Active UI Puzzle: ${currentPuzzle}]\n${userText}`
                    : userText;

                let resultText = '';
                const runner = createRunner(effectiveApiKey);
                for await (const event of runner.runAsync({
                    userId: 'web-user',
                    sessionId,
                    newMessage: {
                        role: 'user',
                        parts: [{ text: contextualPrompt }],
                    } as any,
                })) {
                    const structured = toStructuredEvents(event);
                    for (const se of structured) {
                        if (se.type === 'content') {
                            resultText += se.content;
                        }
                    }
                }

                if (resultText.trim()) {
                    return res.status(200).json({
                        text: resultText,
                        mode: bodyKey || headerKey ? 'gemini-byok' : 'gemini-adk',
                        session: {
                            id: sessionId,
                            puzzlesInHistory: userSession.context.puzzleHistory.length,
                            hintsUsed: userSession.context.hintsUsed,
                        },
                    });
                }
            } catch (geminiError) {
                console.warn('Gemini ADK unavailable, falling back to local CSP assistant:', geminiError);
            }
        }

        // Graceful local CSP assistant fallback when no key is set or Gemini fails
        const localReply = runLocalAssistant(userText, userSession, currentPuzzle);
        return res.status(200).json({
            text: localReply.text,
            suggestedPuzzle: localReply.suggestedPuzzle,
            mode: 'local-csp',
            session: {
                id: sessionId,
                puzzlesInHistory: userSession.context.puzzleHistory.length,
                hintsUsed: userSession.context.hintsUsed,
            },
        });
    } catch (error) {
        console.error('Agent API Error:', error);
        return res.status(500).json({
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
