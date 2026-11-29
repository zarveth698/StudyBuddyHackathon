import { AlertCircle, Loader2, MessageSquare, Send, ShieldCheck } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { saveChatMessage, subscribeChatMessages } from '../services/firestoreSync.ts';
import { streamPdfChat } from '../services/studyApi.ts';
import type { ChatMessageItem, CitationRef, ExtractedPage, StudyDocument } from '../types.ts';

interface ChatWithPdfTabProps {
  uid: string;
  document: StudyDocument;
  pages: ExtractedPage[];
  onJumpToPage: (page: number) => void;
}

function makeMessageId(suffix: 'u' | 'a'): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${suffix}`;
}

export function ChatWithPdfTab({
  uid,
  document,
  pages,
  onJumpToPage,
}: ChatWithPdfTabProps) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [question, setQuestion] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastPersistPromiseRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setMessages([]);
    setStreamingText('');
    setSending(false);
    setErrorMsg(null);
    abortControllerRef.current?.abort();

    const unsub = subscribeChatMessages(
      uid,
      document.id,
      (list) => {
        setMessages((prev) => {
          const serverIds = new Set(list.map((m) => m.id));
          const pendingOptimistic = prev.filter(
            (m) => !serverIds.has(m.id) && m.id.startsWith('msg_')
          );
          const merged = [...list, ...pendingOptimistic];
          const seen = new Set<string>();
          return merged.filter((m) => {
            if (seen.has(m.id)) return false;
            seen.add(m.id);
            return true;
          });
        });
      },
      (err) => setErrorMsg(err.message)
    );
    return () => unsub();
  }, [uid, document.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText, sending]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || sending || pages.length === 0) return;

    setQuestion('');
    setErrorMsg(null);
    setSending(true);
    setStreamingText('');

    const userMsgId = makeMessageId('u');
    const history = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    // 1. Show user message immediately (0ms perceived latency)
    const optimisticUserMessage: ChatMessageItem = {
      id: userMsgId,
      userId: uid,
      documentId: document.id,
      role: 'user',
      content: trimmed,
      citations: [],
      grounded: true,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMessage]);

    // 2. Persist user message in background without blocking the AI request
    const previousPersist = lastPersistPromiseRef.current;
    const userPersistPromise = (async () => {
      await previousPersist;
      await saveChatMessage({
        uid,
        docId: document.id,
        messageId: userMsgId,
        role: 'user',
        content: trimmed,
        citations: [],
        grounded: true,
      });
    })().catch((err) => {
      console.warn('Background PDF chat user persistence:', err);
    });
    lastPersistPromiseRef.current = userPersistPromise;

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    try {
      let accumulated = '';
      const { citations, grounded, aborted } = await streamPdfChat({
        title: document.title,
        pages,
        question: trimmed,
        history,
        signal: abortController.signal,
        onChunk: (chunk) => {
          accumulated += chunk;
          setStreamingText(accumulated);
        },
      });

      if (aborted) return;

      const assistantMsgId = makeMessageId('a');
      const finalText = accumulated || 'This information was not found in the uploaded document.';
      const optimisticAssistantMessage: ChatMessageItem = {
        id: assistantMsgId,
        userId: uid,
        documentId: document.id,
        role: 'assistant',
        content: finalText,
        citations,
        grounded,
        createdAt: new Date().toISOString(),
      };

      // Atomically swap streaming text into finalized message (no double buffer/flicker)
      setStreamingText('');
      setSending(false);
      setMessages((prev) =>
        prev.some((m) => m.id === assistantMsgId) ? prev : [...prev, optimisticAssistantMessage]
      );

      // Persist assistant message in background
      const assistantPersistPromise = (async () => {
        await userPersistPromise;
        await saveChatMessage({
          uid,
          docId: document.id,
          messageId: assistantMsgId,
          role: 'assistant',
          content: finalText,
          citations,
          grounded,
        });
      })().catch((err) => {
        console.warn('Background PDF chat assistant persistence:', err);
      });
      lastPersistPromiseRef.current = assistantPersistPromise;
    } catch (err) {
      if (abortController.signal.aborted) return;
      setStreamingText('');
      setErrorMsg(err instanceof Error ? err.message : 'Could not complete PDF chat request.');
    } finally {
      setSending(false);
    }
  }

  function renderTextWithCitations(text: string) {
    const parts = text.split(/(\[Pages?\s+\d+(?:\s*[-–]\s*\d+)?\])/gi);
    return parts.map((part, i) => {
      const match = part.match(/^\[Pages?\s+(\d+)/i);
      if (match) {
        const pageNum = Number(match[1]);
        return (
          <button
            key={i}
            type="button"
            onClick={() => onJumpToPage(pageNum)}
            className="inline-flex items-center px-1.5 py-0.5 mx-0.5 text-xs font-mono tabular-nums font-medium text-[#8AB4F8] bg-[#8AB4F8]/10 hover:bg-[#8AB4F8]/20 rounded border border-[#8AB4F8]/30 transition-colors"
          >
            {part}
          </button>
        );
      }
      return <Fragment key={i}>{part}</Fragment>;
    });
  }

  return (
    <div className="flex flex-col h-full min-h-[460px]">
      <div className="pb-3 border-b border-[#383838] flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold font-display">
            <span className="text-brand-gradient">Chat with PDF</span>
          </h2>
          <p className="text-xs text-[#AEB4BC]">
            Answers are strictly grounded in this PDF with clickable page references
          </p>
        </div>
        <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#AEB4BC]">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Grounded mode</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-4 space-y-4">
        {messages.length === 0 && !streamingText && !sending ? (
          <div className="bg-[#242424] border border-[#383838] rounded-xl p-8 text-center space-y-3 my-4">
            <MessageSquare className="w-7 h-7 text-[#FF9800] mx-auto" />
            <div className="text-sm font-semibold font-secondary text-[#F5F5F5]">
              Ask anything about &ldquo;{document.title}&rdquo;
            </div>
            <p className="text-xs font-body text-[#AEB4BC] max-w-md mx-auto">
              Every response cites specific PDF pages. Questions outside the document are clearly flagged rather than guessed.
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {[
                'What are the main arguments in this document?',
                'List the key formulas or definitions with page numbers.',
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setQuestion(suggestion)}
                  className="text-xs font-body px-3 py-1.5 rounded-lg border border-[#383838] bg-[#181818] hover:border-[#8AB4F8]/50 hover:bg-[#2A2A2A] text-[#AEB4BC] hover:text-[#F5F5F5] transition-colors"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-4 py-3 text-sm font-body leading-[1.65] space-y-2 ${
                  msg.role === 'user'
                    ? 'bg-[#FF9800]/15 border border-[#FF9800]/40 text-[#F5F5F5]'
                    : 'bg-[#242424] border border-[#383838] text-[#F5F5F5]'
                }`}
              >
                <div className="whitespace-pre-wrap">
                  {msg.role === 'assistant'
                    ? renderTextWithCitations(msg.content)
                    : msg.content}
                </div>

                {msg.role === 'assistant' && !msg.grounded && (
                  <div className="pt-2 border-t border-[#383838] text-xs text-[#FFC107] font-medium font-secondary">
                    Not found in uploaded document
                  </div>
                )}

                {msg.role === 'assistant' && msg.citations.length > 0 && (
                  <div className="pt-2 border-t border-[#383838] flex flex-wrap items-center gap-2 text-xs text-[#AEB4BC]">
                    <span>Referenced pages:</span>
                    {msg.citations.map((c: CitationRef) => (
                      <button
                        key={c.page}
                        type="button"
                        onClick={() => onJumpToPage(c.page)}
                        className="font-mono tabular-nums text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline"
                      >
                        Page {c.page}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {sending && !streamingText && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-secondary text-[#AEB4BC] bg-[#242424] border border-[#383838]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF9800]" />
              <span>Searching document pages...</span>
            </div>
          </div>
        )}

        {streamingText && (
          <div className="flex justify-start">
            <div className="max-w-[88%] rounded-xl px-4 py-3 text-sm font-body leading-[1.65] bg-[#242424] border border-[#383838] text-[#F5F5F5] whitespace-pre-wrap">
              {renderTextWithCitations(streamingText)}
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {errorMsg && (
        <div className="mb-3 p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSend} className="pt-3 border-t border-[#383838] flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={sending || pages.length === 0}
          placeholder="Ask a question about this PDF..."
          className="flex-1 px-3.5 py-2.5 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] placeholder:text-[#8E959E] focus:outline-none focus:border-[#8AB4F8] disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={sending || !question.trim() || pages.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-50 rounded-lg transition-all duration-200 whitespace-nowrap"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Ask
        </button>
      </form>
    </div>
  );
}
