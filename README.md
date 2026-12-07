<div align="center">

# 🧩 Cryptarithmetic Puzzle Solver

**High-Performance CSP Solver with Interactive 3D Search-Tree Visualizer**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-000000?logo=vercel&logoColor=white)](https://cryptarithmetic-solver-electron-app.vercel.app)
[![CI](https://github.com/harinish45/cryptarithmetic-solver/actions/workflows/ci.yml/badge.svg)](https://github.com/harinish45/cryptarithmetic-solver/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4+-3178C6?logo=typescript&logoColor=white)](https://typescriptlang.org)

> *Solves SEND + MORE = MONEY in milliseconds using Backtracking + MRV + AC-3 with live 3D WebGL search-tree exploration and step-by-step CSP deductions*

**Live App: [https://cryptarithmetic-solver-electron-app.vercel.app](https://cryptarithmetic-solver-electron-app.vercel.app)**

[🚀 Live Deployment](https://cryptarithmetic-solver-electron-app.vercel.app) · [📋 TODO](TODO.md) · [📄 PRD](PRD.md)

</div>

---

## ✨ Features

- **CSP Engine (`@cryptarithmetic/solver-core`)**: Hybrid AC-3 arc consistency + backtracking with MRV, Degree tie-breaking, LCV ordering, forward checking, and right-to-left column carry propagation (`+`, `-`, `*`, `/`).
- **3D WebGL Search-Tree & Tile Matrix (`Three.js`)**: Interactive 3D backtracking search tree highlighting Root, Explored, Pruned/Backtracked, and Solution paths alongside a 3D letter-digit tile matrix with pointer drag/orbit, scroll zoom, hover inspection, and `prefers-reduced-motion` support.
- **CSP Assistant (`/api/agent`)**: Progressive hints (levels 1–3), AC-3 domain insights, validation, solving, and puzzle generation — works out-of-the-box with a local CSP reasoning engine and supports optional Gemini BYOK.
- **Verified 40-Puzzle Library & CLI**: Curated solvable puzzles across Easy, Medium, Hard, Multi-operand, Subtraction, Multiplication, and Division, plus full CLI (`npx cryptarithmetic-solver "SEND + MORE = MONEY" --steps`).

---

## 🏗️ Architecture

```mermaid
graph TB
    subgraph Input["📥 Input"]
        Puzzle["Puzzle String\n(e.g. SEND+MORE=MONEY)"]
    end

    subgraph Core["⚙️ @cryptarithmetic/solver-core"]
        Parser["🔤 Puzzle Parser\n(tokenize letters)"]
        CSP["🧮 CSP Formulator\n(variables + constraints)"]
        AC3["📐 AC-3\n(Arc Consistency)"]
        MRV["🎯 MRV Heuristic\n(variable ordering)"]
        LCV["📊 LCV Heuristic\n(value ordering)"]
        Backtrack["🔙 Backtracking\nSearch"]
    end

    subgraph Output["📤 Output"]
        Solution["✅ Solution\n(digit mapping)"]
        Steps["📋 Trace Steps\n(search tree & 3D matrix)"]
        Metrics["📊 Performance\n(nodes explored)"]
    end

    Puzzle --> Parser
    Parser --> CSP
    CSP --> AC3
    AC3 --> MRV
    MRV --> LCV
    LCV --> Backtrack
    Backtrack --> Solution
    Backtrack --> Steps
    Backtrack --> Metrics
```

---

## 🏎️ Performance

| Puzzle | Variables | Solution Time |
|--------|-----------|---------------|
| SEND + MORE = MONEY | 8 | ~3ms |
| BASE + BALL = GAMES | 8 | ~2ms |
| FORTY + TEN + TEN = SIXTY | 10 | ~30ms |

---

## 🚀 Quick Start

```bash
git clone https://github.com/harinish45/cryptarithmetic-solver.git
cd cryptarithmetic-solver
npm install
npm run build
npm test
npm run dev          # Web UI → http://localhost:5173

# Or run the CLI directly
node bin/cli.js "SEND + MORE = MONEY" --steps
```

---

## 📦 Monorepo Structure

```
cryptarithmetic-solver/
├── bin/cli.js                  # Root CLI executable
├── packages/
│   ├── shared/                 # Common AST, solver, and trace types
│   ├── solver-core/            # CSP solver engine (AC-3, MRV/LCV, trace)
│   ├── core/                   # Core re-export & ts-node runner
│   ├── cli/                    # Command-line interface & tests
│   ├── electron-app/           # React + Vite + Three.js UI & Vercel /api/*
│   └── web/                    # Web workspace alias
└── tsconfig.json
```

---

<div align="center">
<a href="LICENSE">MIT License</a> · Built by harinish45
</div>
