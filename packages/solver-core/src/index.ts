// ============================================================
// Solver Core — Public API
// ============================================================

import {
    SolverAlgorithm,
    SolverResult,
    Solution,
    SolveStats,
    SearchTraceNode,
} from '@cryptarithmetic/shared';
import { parsePuzzle } from './parser';
import { buildCSP } from './constraint-builder';
import { solveBruteForce } from './solvers/brute-force';
import { solveBacktracking } from './solvers/backtracking';
import { solveHybrid } from './solvers/hybrid';
import { ac3 } from './solvers/ac3';
import { solveWithSteps } from './solvers/step-by-step';

export { parsePuzzle } from './parser';
export { tokenize } from './tokenizer';
export { buildCSP, checkSolution, evaluateWord } from './constraint-builder';
export { ac3 } from './solvers/ac3';
export { solveBacktracking } from './solvers/backtracking';
export { solveHybrid } from './solvers/hybrid';
export { solveBruteForce } from './solvers/brute-force';
export { solveWithSteps } from './solvers/step-by-step';

/**
 * Solve a cryptarithmetic puzzle.
 *
 * @param expression - The puzzle expression, e.g. "SEND + MORE = MONEY"
 * @param algorithm - Which algorithm to use (default: 'hybrid')
 * @param maxSolutions - Maximum number of solutions to find (default: 10)
 * @param includeSteps - Whether to include step-by-step educational explanations (default: true)
 * @returns SolverResult with solutions, stats, steps, and error info
 */
export function solvePuzzle(
    expression: string,
    algorithm: SolverAlgorithm = 'hybrid',
    maxSolutions: number = 10,
    includeSteps: boolean = true,
    includeTrace: boolean = false
): SolverResult {
    const startTime = performance.now();

    try {
        const puzzle = parsePuzzle(expression);
        const csp = buildCSP(puzzle);

        let solutions: Solution[] = [];
        let nodesExplored = 0;
        let backtracks = 0;
        let steps = undefined;
        let trace: SearchTraceNode[] | undefined = undefined;

        if (includeSteps && algorithm === 'hybrid') {
            // Use step-by-step solver for educational purposes
            const result = solveWithSteps(puzzle, csp.variables, maxSolutions, includeTrace);
            solutions = result.solutions;
            nodesExplored = result.stats.nodesExplored;
            backtracks = result.stats.backtracks;
            steps = result.steps;
            trace = result.trace;
        } else {
            switch (algorithm) {
                case 'brute-force': {
                    const result = solveBruteForce(puzzle, maxSolutions);
                    solutions = result.solutions;
                    nodesExplored = result.stats.nodesExplored;
                    backtracks = result.stats.backtracks;
                    if (includeTrace) {
                        const btTrace = solveBacktracking(puzzle, csp.variables, 1, true);
                        trace = btTrace.trace;
                    }
                    break;
                }

                case 'ac3': {
                    const reduced = ac3(csp.variables, puzzle);
                    if (reduced === null) {
                        solutions = [];
                        if (includeTrace) {
                            trace = [{ id: 0, parentId: null, depth: 0, status: 'root' }];
                        }
                    } else {
                        const result = solveBacktracking(puzzle, reduced, maxSolutions, includeTrace);
                        solutions = result.solutions;
                        nodesExplored = result.stats.nodesExplored;
                        backtracks = result.stats.backtracks;
                        trace = result.trace;
                    }
                    break;
                }

                case 'backtracking': {
                    const result = solveBacktracking(
                        puzzle,
                        csp.variables,
                        maxSolutions,
                        includeTrace
                    );
                    solutions = result.solutions;
                    nodesExplored = result.stats.nodesExplored;
                    backtracks = result.stats.backtracks;
                    trace = result.trace;
                    break;
                }

                case 'hybrid': {
                    const result = solveHybrid(puzzle, csp.variables, maxSolutions, includeTrace);
                    solutions = result.solutions;
                    nodesExplored = result.stats.nodesExplored;
                    backtracks = result.stats.backtracks;
                    trace = result.trace;
                    break;
                }

                default:
                    throw new Error(`Unknown algorithm: ${algorithm}`);
            }
        }

        const solveTimeMs = performance.now() - startTime;

        const stats: SolveStats = {
            algorithm,
            solveTimeMs,
            nodesExplored,
            backtracks,
            solutionsFound: solutions.length,
        };

        return {
            success: solutions.length > 0,
            solutions,
            stats,
            steps,
            ...(includeTrace ? { trace } : {}),
        };
    } catch (error) {
        const solveTimeMs = performance.now() - startTime;
        return {
            success: false,
            solutions: [],
            stats: {
                algorithm,
                solveTimeMs,
                nodesExplored: 0,
                backtracks: 0,
                solutionsFound: 0,
            },
            error: error instanceof Error ? error.message : String(error),
        };
    }
}
