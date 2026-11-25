import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, LoaderCircle, Send, Sparkles, Square, X } from 'lucide-react';
import { api, errorMessage, streamAiChat, type AiMessage, type MyQuestion } from '../api';
import { MarkdownView } from './MarkdownView';
import { Loading } from './Modals';

export function AiChatDrawer({ question, onClose }: { question: MyQuestion; onClose: () => void }) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [draftReply, setDraftReply] = useState('');
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setMessages(await api.aiMessages(question.id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [question.id]);

  useEffect(() => {
    void loadHistory();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadHistory]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, draftReply]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;
    setError('');
    setInput('');
    setStreaming(true);
    setDraftReply('');
    const optimisticUser: AiMessage = {
      id: -Date.now(),
      role: 'user',
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = '';
    await streamAiChat(question.id, trimmed, {
      signal: controller.signal,
      onDelta: (delta) => {
        accumulated += delta;
        setDraftReply(accumulated);
      },
      onError: (msg) => {
        setError(msg);
        setStreaming(false);
      },
      onDone: () => {
        if (accumulated) {
          setMessages((prev) => [
            ...prev,
            {
              id: -(Date.now() + 1),
              role: 'assistant',
              content: accumulated,
              created_at: new Date().toISOString(),
            },
          ]);
        }
        setDraftReply('');
        setStreaming(false);
        void api
          .aiMessages(question.id)
          .then(setMessages)
          .catch(() => undefined);
      },
    });
  };

  const quickPrompts = [
    '用通俗例子讲讲核心原理',
    '面试官可能会怎么追问？',
    '帮我提炼 30 秒口述要点',
  ];

  return (
    <div
      className="ai-drawer-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="ai-drawer">
        <header className="ai-drawer-head">
          <div>
            <span className="ai-drawer-eyebrow">
              <Sparkles size={13} /> AI 面试答疑
            </span>
            <h2>{question.title}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </header>
        <div className="ai-drawer-body">
          {loading ? (
            <Loading label="正在读取对话历史…" />
          ) : (
            <>
              {messages.length === 0 && !draftReply && (
                <div className="ai-empty">
                  <Sparkles size={22} />
                  <strong>围绕这道题随时向 AI 提问</strong>
                  <span>
                    助手已自动读取本题标题与参考答案，你可以追问底层原理、举例或模拟面试官追问。
                  </span>
                  <div className="ai-quick-prompts">
                    {quickPrompts.map((prompt) => (
                      <button key={prompt} type="button" onClick={() => void sendMessage(prompt)}>
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((msg) => (
                <div key={msg.id} className={`ai-msg ${msg.role}`}>
                  <div className="ai-msg-role">{msg.role === 'user' ? '你' : 'AI 助手'}</div>
                  <div
                    className={`ai-msg-bubble ${msg.role === 'assistant' ? 'answer-content' : ''}`}
                  >
                    {msg.role === 'assistant' ? (
                      <MarkdownView content={msg.content} />
                    ) : (
                      msg.content
                    )}
                  </div>
                </div>
              ))}
              {streaming && (
                <div className="ai-msg assistant">
                  <div className="ai-msg-role">
                    AI 助手 <LoaderCircle className="spin" size={12} />
                  </div>
                  <div className="ai-msg-bubble answer-content">
                    {draftReply ? (
                      <MarkdownView content={draftReply} />
                    ) : (
                      <span className="preview-empty">正在思考…</span>
                    )}
                  </div>
                </div>
              )}
              {error && (
                <div className="error-banner">
                  <CircleAlert size={15} /> {error}
                </div>
              )}
              <div ref={bottomRef} />
            </>
          )}
        </div>
        <form
          className="ai-drawer-foot"
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
        >
          <textarea
            rows={2}
            placeholder="输入你的追问（Enter 发送，Shift+Enter 换行）…"
            value={input}
            disabled={streaming}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
          />
          {streaming ? (
            <button
              type="button"
              className="outline-button ai-send-btn"
              onClick={() => abortRef.current?.abort()}
            >
              <Square size={13} /> 停止
            </button>
          ) : (
            <button type="submit" className="primary-button ai-send-btn" disabled={!input.trim()}>
              <Send size={14} /> 发送
            </button>
          )}
        </form>
      </aside>
    </div>
  );
}
