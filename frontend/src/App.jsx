/* ===================================================================
   APP.JSX — Astra Simple Chat Interface
   Clean, minimal chat UI with SSE streaming from the Rust backend.
   (No 3D background — kept simple for now.)
   =================================================================== */

import React, { useState, useEffect, useRef } from 'react';
import { ChatDock } from './components/ChatDock';
import './App.css';

function formatMessage(text) {
  if (!text) return '';
  let html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/^[•\-\*]\s+(.*)$/gm, '<li class="bullet-item">$1</li>');
  html = html.replace(/(<li.*<\/li>)/s, '<ul class="bullet-list">$1</ul>');
  html = html.replace(/\n/g, '<br>');
  return html;
}

export default function App() {
  const [messages, setMessages] = useState([]);
  const [streamingText, setStreamingText] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const messagesEndRef = useRef(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  // SSE Chat Stream with Rust backend
  const handleSendMessage = async (text) => {
    if (isGenerating) return;

    setIsGenerating(true);
    const userMsg = { id: 'u-' + Date.now(), type: 'user', text };
    setMessages((prev) => [...prev, userMsg]);
    setStreamingText('');

    let fullText = '';

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });

      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        let finished = false;
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const dataStr = trimmed.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') continue;

          try {
            const payload = JSON.parse(dataStr);
            if (payload.token) {
              fullText += payload.token;
              setStreamingText(fullText);
            }
            if (payload.done) { finished = true; break; }
          } catch {
            fullText += dataStr;
            setStreamingText(fullText);
          }
        }
        if (finished) break;
      }

      setStreamingText(null);
      setMessages((prev) => [
        ...prev,
        { id: 'b-' + Date.now(), type: 'bot', text: fullText },
      ]);
    } catch {
      setStreamingText(null);
      setMessages((prev) => [
        ...prev,
        {
          id: 'err-' + Date.now(),
          type: 'bot',
          text: "✨ Astra is ready! (Note: Running in resilient mode until local LLM server is active).",
        },
      ]);
    } finally {
      setIsGenerating(false);
    }
  };

  const hasMessages = messages.length > 0 || streamingText !== null;

  return (
    <div className="simple-app">
      {/* Header */}
      <header className="app-header">
        <div className="app-header__badge">✨</div>
        <h1 className="app-header__title">Astra</h1>
        <p className="app-header__subtitle">AI Tech Fest Mascot</p>
      </header>

      {/* Messages */}
      <main className="chat-scroll">
        {hasMessages && (
          <div className="messages-stream">
            {messages.map((msg) => (
              <div key={msg.id} className={`message message--${msg.type}`}>
                <span dangerouslySetInnerHTML={{ __html: formatMessage(msg.text) }} />
              </div>
            ))}

            {streamingText !== null && (
              <div className="message message--bot">
                {streamingText ? (
                  <>
                    <span dangerouslySetInnerHTML={{ __html: formatMessage(streamingText) }} />
                    <span className="stream-cursor">▌</span>
                  </>
                ) : (
                  <div className="typing-dots">
                    <span></span>
                    <span></span>
                  </div>
                )}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </main>

      {/* Chat Input */}
      <ChatDock onSendMessage={handleSendMessage} isGenerating={isGenerating} />
    </div>
  );
}
