import React, { useState, useRef, useEffect } from 'react';
import { solvePuzzle } from '@cryptarithmetic/solver-core';

type Message = { role: 'user' | 'agent' | 'system'; content: string; mode?: string };

interface AgentChatProps {
    currentPuzzle: string;
    onApplyPuzzle?: (expression: string) => void;
    onClose: () => void;
}

export function AgentChat({ currentPuzzle, onApplyPuzzle, onClose }: AgentChatProps) {
    const [messages, setMessages] = useState<Message[]>([
        {
            role: 'agent',
            content: `Hi! I'm your Cryptarithmetic CSP Assistant.\nActive puzzle: ${currentPuzzle}\nAsk for a hint, validation, solution, or a new puzzle — works locally without any API key, or add a Gemini key (BYOK) via 🔑.`,
            mode: 'local-csp',
        },
    ]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [showKeyInput, setShowKeyInput] = useState(false);
    const [apiKey, setApiKey] = useState(() => sessionStorage.getItem('crypt-gemini-byok') || '');
    const [sessionId] = useState(() => `web-${Math.random().toString(36).slice(2, 10)}`);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const handleSaveKey = (val: string) => {
        setApiKey(val);
        if (val.trim()) {
            sessionStorage.setItem('crypt-gemini-byok', val.trim());
        } else {
            sessionStorage.removeItem('crypt-gemini-byok');
        }
    };

    const sendPrompt = async (promptText: string) => {
        if (!promptText.trim() || loading) return;

        const userMessage: Message = { role: 'user', content: promptText.trim() };
        const newMessages = [...messages, userMessage];
        setMessages(newMessages);
        setInput('');
        setLoading(true);

        try {
            const res = await fetch('/api/agent', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(apiKey.trim() ? { 'x-gemini-api-key': apiKey.trim() } : {}),
                },
                body: JSON.stringify({
                    messages: newMessages.map((m) => ({ role: m.role, content: m.content })),
                    sessionId,
                    currentPuzzle,
                    ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
                }),
            });

            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }

            const data = await res.json();
            if (data.error) {
                setMessages((prev) => [...prev, { role: 'system', content: `Error: ${data.error}` }]);
            } else {
                setMessages((prev) => [
                    ...prev,
                    {
                        role: 'agent',
                        content: data.text || data.content || 'Computed response.',
                        mode: data.mode,
                    },
                ]);
                if (data.suggestedPuzzle && onApplyPuzzle) {
                    onApplyPuzzle(data.suggestedPuzzle);
                }
            }
        } catch {
            // Offline / pure client fallback using bundled solver-core
            const localRes = solvePuzzle(currentPuzzle, 'hybrid', 1, true, false);
            const fallbackText = localRes.success && localRes.solutions[0]
                ? `Local browser CSP solver for ${currentPuzzle}:\n• Substituted: ${localRes.solutions[0].substituted}\n• Nodes explored: ${localRes.stats.nodesExplored}, Backtracks: ${localRes.stats.backtracks}`
                : `Could not solve "${currentPuzzle}": ${localRes.error || 'No valid assignment found.'}`;
            setMessages((prev) => [...prev, { role: 'agent', content: fallbackText, mode: 'browser-csp' }]);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="agent-chat-overlay" role="dialog" aria-label="AI CSP Assistant">
            <div className="agent-chat-container">
                <div className="agent-chat-header">
                    <div className="agent-chat-title">
                        <span>CSP Assistant</span>
                        <span className="agent-mode-pill">
                            {apiKey.trim() ? 'Gemini BYOK' : 'Local CSP'}
                        </span>
                    </div>
                    <div className="agent-header-actions">
                        <button
                            type="button"
                            className={`agent-icon-btn ${showKeyInput ? 'active' : ''}`}
                            onClick={() => setShowKeyInput((v) => !v)}
                            title="Optional Gemini API Key (BYOK)"
                        >
                            🔑
                        </button>
                        <button type="button" onClick={onClose} className="agent-icon-btn" aria-label="Close assistant">
                            ✕
                        </button>
                    </div>
                </div>

                {showKeyInput && (
                    <div className="agent-byok-bar">
                        <input
                            type="password"
                            value={apiKey}
                            onChange={(e) => handleSaveKey(e.target.value)}
                            placeholder="Optional Gemini API Key (stored in session only)"
                            className="agent-byok-input"
                        />
                    </div>
                )}

                <div className="agent-quick-chips">
                    <button type="button" onClick={() => sendPrompt('Give me a hint')}>Hint</button>
                    <button type="button" onClick={() => sendPrompt(`Solve ${currentPuzzle}`)}>Solve</button>
                    <button type="button" onClick={() => sendPrompt(`Validate ${currentPuzzle}`)}>Validate</button>
                    <button type="button" onClick={() => sendPrompt('Generate a medium puzzle')}>New Puzzle</button>
                </div>

                <div className="agent-chat-log">
                    {messages.map((m, idx) => (
                        <div
                            key={idx}
                            className={`agent-msg ${m.role === 'user' ? 'user' : m.role === 'system' ? 'system' : 'assistant'}`}
                        >
                            <div className="agent-msg-sender">
                                {m.role === 'user' ? 'You' : m.role === 'system' ? 'System' : 'CSP Assistant'}
                            </div>
                            <div className="agent-msg-body">{m.content}</div>
                        </div>
                    ))}
                    {loading && (
                        <div className="agent-msg assistant loading">
                            <div className="agent-msg-sender">CSP Assistant</div>
                            <div className="agent-msg-body">Analyzing constraints…</div>
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>

                <div className="agent-input-area">
                    <input
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && sendPrompt(input)}
                        className="agent-input"
                        placeholder="Ask for a hint, solve, or generate..."
                    />
                    <button
                        type="button"
                        onClick={() => sendPrompt(input)}
                        disabled={loading || !input.trim()}
                        className="agent-send-btn"
                    >
                        Send
                    </button>
                </div>
            </div>
        </div>
    );
}
