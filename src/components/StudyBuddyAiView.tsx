import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  History,
  ImageIcon,
  ImagePlus,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { processAndCompressImage } from '../services/imageCompression.ts';
import {
  createAiConversation,
  deleteAiConversationFull,
  saveAiMessage,
  subscribeAiConversations,
  subscribeAiMessages,
  updateAiConversationMeta,
} from '../services/firestoreSync.ts';
import { streamTutorAgentChat } from '../services/studyApi.ts';
import type {
  AiChatMessage,
  AiConversation,
  AttachedImageDraft,
  AttachedImageItem,
  TutorDifficultyLevel,
  UserProfile,
} from '../types.ts';
import { MarkdownRenderer } from './MarkdownRenderer.tsx';

interface StudyBuddyAiViewProps {
  uid: string;
  profile: UserProfile | null;
}

const SUBJECT_OPTIONS = [
  'General',
  'Computer Science',
  'Mathematics',
  'Physics',
  'Programming & Debugging',
  'Chemistry & Biology',
];

const DIFFICULTY_OPTIONS: Array<{ value: TutorDifficultyLevel; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];

const SUGGESTED_PROMPTS = [
  {
    category: 'Concept Explanation',
    prompt: 'Explain recursion and base cases step by step with a simple Python example.',
  },
  {
    category: 'Programming & Debugging',
    prompt: 'Help me debug why binary search can hit an infinite loop and show the safe mid calculation.',
  },
  {
    category: 'Practice Questions',
    prompt: 'Generate 5 MCQs on Object-Oriented Programming with an answer key at the end.',
  },
  {
    category: 'Compare Concepts',
    prompt: 'Compare TCP vs UDP in simple language with a clear table and real-world examples.',
  },
  {
    category: 'Math & Physics',
    prompt: 'Walk me through solving a projectile motion problem step by step.',
  },
  {
    category: 'Revision Notes',
    prompt: 'Create concise revision notes on SQL Normalization (1NF, 2NF, 3NF).',
  },
];

function deriveTitleClient(message: string, imageCount = 0): string {
  const cleaned = message.replace(/\s+/g, ' ').trim();
  if (cleaned) {
    return cleaned.length <= 56 ? cleaned : `${cleaned.slice(0, 53).trimEnd()}...`;
  }
  if (imageCount > 0) {
    return imageCount === 1 ? 'Problem Image Analysis' : `${imageCount} Images Analysis`;
  }
  return 'Study Buddy AI Session';
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function StudyBuddyAiView({ uid, profile }: StudyBuddyAiViewProps) {
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);

  const [difficultyLevel, setDifficultyLevel] = useState<TutorDifficultyLevel>('auto');
  const [subjectFocus, setSubjectFocus] = useState<string>('General');

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);

  const [attachedImages, setAttachedImages] = useState<AttachedImageDraft[]>([]);
  const [compressingImages, setCompressingImages] = useState(false);
  const [activeLightboxImage, setActiveLightboxImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [historyOpen, setHistoryOpen] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastPersistPromiseRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeAiConversations(
      uid,
      (list) => setConversations(list),
      (err) => setErrorMsg(err.message)
    );
    return () => unsub();
  }, [uid]);

  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeAiMessages(
      uid,
      activeConversationId,
      (list) => {
        setMessages((prev) => {
          const serverIds = new Set(list.map((m) => m.id));
          const pendingOptimistic = prev.filter(
            (m) => !serverIds.has(m.id) && m.id.startsWith('aimsg_')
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
  }, [uid, activeConversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText, sending]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  function handleStopGeneration() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setSending(false);
  }

  function handleNewChat() {
    if (sending) handleStopGeneration();
    setActiveConversationId(null);
    setMessages([]);
    setAttachedImages([]);
    setStreamingText('');
    setErrorMsg(null);
    setLastFailedMessage(null);
    textareaRef.current?.focus();
  }

  function handleSelectConversation(conv: AiConversation) {
    if (sending) handleStopGeneration();
    setActiveConversationId(conv.id);
    setDifficultyLevel(conv.difficultyLevel || 'auto');
    setSubjectFocus(conv.subjectFocus || 'General');
    setAttachedImages([]);
    setStreamingText('');
    setErrorMsg(null);
    setLastFailedMessage(null);
  }

  async function handleAddFiles(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) return;

    if (attachedImages.length + list.length > 4) {
      setErrorMsg('You can attach up to 4 images at a time for optimal response speed.');
    }

    const availableSlots = Math.max(0, 4 - attachedImages.length);
    const toProcess = list.slice(0, availableSlots);
    if (toProcess.length === 0) return;

    setCompressingImages(true);
    try {
      const compressedList = await Promise.all(
        toProcess.map((f) => processAndCompressImage(f, 1280, 0.82))
      );
      setAttachedImages((prev) => [...prev, ...compressedList]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process attached image.');
    } finally {
      setCompressingImages(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  function handleRemoveImage(id: string) {
    setAttachedImages((prev) => prev.filter((img) => img.id !== id));
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
      const hasImages = Array.from(e.clipboardData.files).some((f) => f.type.startsWith('image/'));
      if (hasImages) {
        e.preventDefault();
        void handleAddFiles(e.clipboardData.files);
      }
    }
  }

  async function handleConfirmDelete(convId: string) {
    setDeletingId(convId);
    try {
      await deleteAiConversationFull(uid, convId);
      if (activeConversationId === convId) {
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete conversation.');
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  async function handleCopyResponse(msgId: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(msgId);
      setTimeout(() => {
        setCopiedMsgId((prev) => (prev === msgId ? null : prev));
      }, 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  async function sendMessage(rawText: string) {
    const trimmed = rawText.trim();
    if ((!trimmed && attachedImages.length === 0) || sending || compressingImages) return;

    const currentImages = [...attachedImages];
    setAttachedImages([]);
    setInput('');
    setErrorMsg(null);
    setLastFailedMessage(null);
    setSending(true);
    setStreamingText('');

    let targetConversationId = activeConversationId;
    const isBrandNew = !targetConversationId;
    if (!targetConversationId) {
      targetConversationId = makeSafeId('conv');
      setActiveConversationId(targetConversationId);
    }

    const userMsgId = makeSafeId('aimsg_u');
    const existingCount = messages.length;
    // Maintain compact relevant recent context (last 8 turns) to maximize response speed
    const priorHistory = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const safeImageItems: AttachedImageItem[] = currentImages.map((img) => ({
      name: img.name,
      mimeType: img.mimeType,
      dataBase64: img.dataBase64,
    }));

    const displayContent =
      trimmed ||
      (currentImages.length > 0
        ? `[Attached ${currentImages.length} image${currentImages.length > 1 ? 's' : ''} for analysis]`
        : '');

    // 1. Instantly display user message in thread with 0ms perceived latency
    const optimisticUserMessage: AiChatMessage = {
      id: userMsgId,
      userId: uid,
      conversationId: targetConversationId,
      role: 'user',
      content: displayContent,
      difficultyLevel,
      images: safeImageItems,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMessage]);

    // 2. Concurrently persist conversation & user message to Firestore in background (non-blocking)
    const previousPersist = lastPersistPromiseRef.current;
    const userPersistPromise = (async () => {
      await previousPersist;
      if (isBrandNew) {
        await createAiConversation({
          uid,
          conversationId: targetConversationId!,
          title: deriveTitleClient(trimmed, currentImages.length),
          difficultyLevel,
          subjectFocus,
          lastMessagePreview: displayContent.slice(0, 240),
          messageCount: 1,
        });
      }
      await saveAiMessage({
        uid,
        conversationId: targetConversationId!,
        messageId: userMsgId,
        role: 'user',
        content: displayContent,
        difficultyLevel,
        images: safeImageItems,
      });
      if (!isBrandNew) {
        await updateAiConversationMeta({
          uid,
          conversationId: targetConversationId!,
          difficultyLevel,
          subjectFocus,
          messageCount: existingCount + 1,
          lastMessagePreview: displayContent.slice(0, 240),
        });
      }
    })().catch((err) => {
      console.warn('Background user message persistence:', err);
    });
    lastPersistPromiseRef.current = userPersistPromise;

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    try {
      // 3. Initiate AI streaming immediately with images
      let accumulated = '';
      const { fullText, aborted } = await streamTutorAgentChat({
        message: trimmed,
        history: priorHistory,
        difficultyLevel,
        subjectFocus,
        images: safeImageItems,
        signal: abortController.signal,
        onChunk: (chunk) => {
          accumulated += chunk;
          setStreamingText(accumulated);
        },
      });

      const finalResponse = (fullText || accumulated).trim();
      if (finalResponse) {
        const assistantMsgId = makeSafeId('aimsg_a');
        const optimisticAssistantMessage: AiChatMessage = {
          id: assistantMsgId,
          userId: uid,
          conversationId: targetConversationId,
          role: 'assistant',
          content: finalResponse,
          difficultyLevel,
          createdAt: new Date().toISOString(),
        };

        // Atomically swap streaming bubble into finalized message in a single render frame (no double render)
        setStreamingText('');
        setSending(false);
        setMessages((prev) =>
          prev.some((m) => m.id === assistantMsgId) ? prev : [...prev, optimisticAssistantMessage]
        );

        // Persist assistant message and metadata in background without blocking UI or speed
        const assistantPersistPromise = (async () => {
          await userPersistPromise;
          await Promise.all([
            saveAiMessage({
              uid,
              conversationId: targetConversationId!,
              messageId: assistantMsgId,
              role: 'assistant',
              content: finalResponse,
              difficultyLevel,
            }),
            updateAiConversationMeta({
              uid,
              conversationId: targetConversationId!,
              difficultyLevel,
              subjectFocus,
              messageCount: existingCount + 2,
              lastMessagePreview: finalResponse.replace(/\s+/g, ' ').slice(0, 240),
            }),
          ]);
        })().catch((err) => {
          console.warn('Background assistant message persistence:', err);
        });
        lastPersistPromiseRef.current = assistantPersistPromise;
      } else if (!aborted) {
        throw new Error('Study Buddy AI returned an empty response. Please try again.');
      }
    } catch (err) {
      if (abortController.signal.aborted) {
        // User intentionally cancelled generation
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reach Study Buddy AI right now.'
      );
      setLastFailedMessage(trimmed);
    } finally {
      setStreamingText('');
      setSending(false);
      abortControllerRef.current = null;
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  }

  const firstName = (profile?.fullName || profile?.displayName || 'Student').split(' ')[0];

  return (
    <div className="h-full flex bg-[#121212] text-[#F5F5F5] min-h-0">
      {/* Saved Conversation History Sidebar */}
      {historyOpen && (
        <aside className="w-72 shrink-0 bg-[#181818] border-r border-[#383838] flex flex-col min-h-0">
          <div className="p-3.5 border-b border-[#383838] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold font-secondary text-[#F5F5F5]">
              <History className="w-4 h-4 text-[#FF9800]" />
              <span>Chat History</span>
              <span className="font-mono text-[#AEB4BC] tabular-nums">
                ({conversations.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              title="Collapse chat history"
              aria-label="Collapse chat history"
              className="p-1.5 text-[#AEB4BC] hover:text-[#F5F5F5] hover:bg-[#242424] rounded-md transition-colors"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 border-b border-[#383838]">
            <button
              type="button"
              onClick={handleNewChat}
              disabled={sending}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-50 rounded-lg transition-all duration-200"
            >
              <MessageSquarePlus className="w-4 h-4" />
              New Chat
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {conversations.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-[#8E959E] space-y-1">
                <p>No saved Study Buddy AI conversations yet.</p>
                <p>Start a conversation on the right to save it here.</p>
              </div>
            ) : (
              conversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const isConfirming = confirmDeleteId === conv.id;
                const isDeleting = deletingId === conv.id;
                return (
                  <div
                    key={conv.id}
                    className={`group rounded-lg border transition-all duration-150 ${
                      isActive
                        ? 'bg-[#242424] border-[#FF9800]/50'
                        : 'border-transparent hover:bg-[#242424]/70 hover:border-[#383838]'
                    }`}
                  >
                    <div className="flex items-start gap-2 p-2.5">
                      <button
                        type="button"
                        onClick={() => handleSelectConversation(conv)}
                        disabled={sending}
                        className="flex-1 text-left min-w-0 font-body"
                      >
                        <div
                          className={`text-xs font-medium truncate ${
                            isActive ? 'text-[#FFC107]' : 'text-[#F5F5F5]'
                          }`}
                        >
                          {conv.title}
                        </div>
                        <div className="text-[11px] text-[#AEB4BC] truncate mt-0.5">
                          {conv.subjectFocus || 'General'} ·{' '}
                          <span className="capitalize">{conv.difficultyLevel || 'auto'}</span>
                        </div>
                      </button>

                      {!isConfirming && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(conv.id);
                          }}
                          aria-label={`Delete ${conv.title}`}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-[#AEB4BC] hover:text-rose-400 rounded transition-opacity shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {isConfirming && (
                      <div className="px-2.5 pb-2.5 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-rose-300">Delete chat?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={isDeleting}
                            className="px-2 py-0.5 rounded bg-[#383838] text-[#F5F5F5] hover:bg-[#4A4A4A]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(conv.id)}
                            disabled={isDeleting}
                            className="px-2 py-0.5 rounded bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-60"
                          >
                            {isDeleting ? '...' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Main Chat Canvas */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top Tutor Control Bar */}
        <div className="px-4 lg:px-6 py-3.5 bg-[#181818] border-b border-[#383838] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {!historyOpen && (
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                title="Show chat history"
                aria-label="Show chat history"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#AEB4BC] hover:text-[#F5F5F5] bg-[#242424] border border-[#383838] rounded-lg transition-colors"
              >
                <PanelLeftOpen className="w-4 h-4 text-[#FF9800]" />
                <span className="hidden sm:inline">History</span>
              </button>
            )}
            <div className="w-9 h-9 rounded-lg bg-[#242424] border border-[#FF9800]/40 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-[#FF9800]" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base lg:text-lg font-bold tracking-tight font-display truncate">
                <span className="text-brand-gradient">
                  {activeConversation ? activeConversation.title : 'Study Buddy AI'}
                </span>
              </h1>
              <p className="text-xs text-[#AEB4BC] truncate">
                Standalone personal AI tutor — no PDF required
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-[#AEB4BC]">
              <span className="hidden sm:inline">Subject:</span>
              <select
                value={subjectFocus}
                onChange={(e) => setSubjectFocus(e.target.value)}
                disabled={sending}
                aria-label="Subject focus"
                className="px-2.5 py-1.5 text-xs bg-[#242424] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
              >
                {SUBJECT_OPTIONS.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 text-xs text-[#AEB4BC]">
              <span className="hidden sm:inline">Level:</span>
              <select
                value={difficultyLevel}
                onChange={(e) => setDifficultyLevel(e.target.value as TutorDifficultyLevel)}
                disabled={sending}
                aria-label="Explanation difficulty level"
                className="px-2.5 py-1.5 text-xs bg-[#242424] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
              >
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={handleNewChat}
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#FFC107] bg-[#FF9800]/15 border border-[#FF9800]/40 hover:bg-[#FF9800]/25 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              New Chat
            </button>
          </div>
        </div>

        {/* Messages / Welcome Thread */}
        <div className="flex-1 overflow-y-auto px-4 lg:px-8 py-6">
          <div className="max-w-4xl mx-auto space-y-5">
            {messages.length === 0 && !streamingText && !sending ? (
              <div className="space-y-6 py-4">
                <div className="bg-[#242424] border border-[#383838] rounded-2xl p-6 lg:p-8 space-y-4">
                  <div className="flex items-start gap-4">
                    <div className="w-11 h-11 rounded-xl bg-brand-gradient text-[#121212] flex items-center justify-center shrink-0 shadow-sm">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-xl font-bold font-display text-[#F5F5F5]">
                        Hi {firstName}, I&apos;m{' '}
                        <span className="text-brand-gradient">Study Buddy AI</span>
                      </h2>
                      <p className="text-sm text-[#AEB4BC] leading-relaxed">
                        Ask me anything across Computer Science, Mathematics, Physics, Programming,
                        or exam preparation—no PDF upload needed. Attach or paste problem screenshots
                        (equations, code errors, diagrams), choose your difficulty level, and get fast
                        step-by-step guidance.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="text-xs font-semibold font-secondary uppercase tracking-wider text-[#AEB4BC]">
                    Suggested Prompts
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {SUGGESTED_PROMPTS.map((item) => (
                      <button
                        key={item.category}
                        type="button"
                        onClick={() => void sendMessage(item.prompt)}
                        className="text-left bg-[#242424] border border-[#383838] hover:border-[#FF9800]/60 hover:bg-[#2A2A2A] rounded-xl p-4 transition-all duration-150 space-y-1.5 group"
                      >
                        <div className="text-xs font-semibold font-secondary text-[#FFC107] group-hover:text-[#FFD54F]">
                          {item.category}
                        </div>
                        <div className="text-xs font-normal font-body text-[#E2E4E8] leading-relaxed">
                          {item.prompt}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-[85%] space-y-2 flex flex-col items-end">
                      {msg.images && msg.images.length > 0 && (
                        <div className="flex flex-wrap gap-2 justify-end">
                          {msg.images.map((img, idx) => {
                            const dataSrc = img.dataBase64.startsWith('data:')
                              ? img.dataBase64
                              : `data:${img.mimeType};base64,${img.dataBase64}`;
                            return (
                              <button
                                key={`${img.name || 'img'}-${idx}`}
                                type="button"
                                onClick={() => setActiveLightboxImage(dataSrc)}
                                className="relative group rounded-xl overflow-hidden border border-[#383838] bg-[#1E1E1E] hover:border-[#FF9800]/80 transition-all cursor-zoom-in"
                                title={`View ${img.name || 'image'} full size`}
                              >
                                <img
                                  src={dataSrc}
                                  alt={img.name || `Attached visual ${idx + 1}`}
                                  className="w-24 h-24 sm:w-28 sm:h-28 object-cover rounded-xl group-hover:scale-105 transition-transform duration-200"
                                  loading="lazy"
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                  <Maximize2 className="w-4 h-4 text-white drop-shadow" />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {msg.content && (
                        <div className="rounded-2xl px-4 py-3 text-sm font-body leading-[1.65] bg-[#FF9800]/15 border border-[#FF9800]/40 text-[#F5F5F5] whitespace-pre-wrap">
                          {msg.content}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="w-full max-w-[92%] rounded-2xl bg-[#242424] border border-[#383838] px-5 py-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#323232]">
                        <div className="flex items-center gap-2 text-xs font-semibold font-secondary text-[#FFC107]">
                          <Bot className="w-4 h-4 text-[#FF9800]" />
                          <span>Study Buddy AI</span>
                          <span className="text-[11px] font-normal font-body text-[#AEB4BC] capitalize">
                            · {msg.difficultyLevel || 'auto'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyResponse(msg.id, msg.content)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#AEB4BC] hover:text-[#FFC107] bg-[#181818] border border-[#383838] rounded-md transition-colors"
                        >
                          {copiedMsgId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="text-emerald-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy response</span>
                            </>
                          )}
                        </button>
                      </div>
                      <MarkdownRenderer content={msg.content} />
                    </div>
                  )}
                </div>
              ))
            )}

            {sending && !streamingText && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-[#242424] border border-[#383838] px-4 py-3 flex items-center gap-3 text-xs text-[#AEB4BC]">
                  <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#FF9800] animate-bounce [animation-delay:-0.3s]" />
                    <span className="w-2 h-2 rounded-full bg-[#FFC107] animate-bounce [animation-delay:-0.15s]" />
                    <span className="w-2 h-2 rounded-full bg-[#8AB4F8] animate-bounce" />
                  </div>
                  <span className="text-[#E2E4E8] font-medium">Study Buddy AI is thinking...</span>
                  <button
                    type="button"
                    onClick={handleStopGeneration}
                    className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-[#383838] hover:bg-rose-500/20 hover:text-rose-300 text-[#AEB4BC] transition-colors"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    Stop
                  </button>
                </div>
              </div>
            )}

            {streamingText && (
              <div className="flex justify-start">
                <div className="w-full max-w-[92%] rounded-2xl bg-[#242424] border border-[#FF9800]/40 px-5 py-4 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-[#323232] text-xs font-semibold font-secondary text-[#FFC107]">
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF9800]" />
                      <span>Study Buddy AI is responding...</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleStopGeneration}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md bg-[#181818] border border-[#383838] hover:border-rose-500/40 text-[#AEB4BC] hover:text-rose-300 transition-colors"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" />
                      Stop
                    </button>
                  </div>
                  <MarkdownRenderer content={streamingText} />
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="px-4 lg:px-8 pb-2">
            <div className="max-w-4xl mx-auto p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {lastFailedMessage && !sending && (
                <button
                  type="button"
                  onClick={() => void sendMessage(lastFailedMessage)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-medium shrink-0 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
            </div>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="px-4 lg:px-8 py-3.5 bg-[#181818] border-t border-[#383838] shrink-0"
        >
          {/* Attached Images Ribbon */}
          {(attachedImages.length > 0 || compressingImages) && (
            <div className="mb-2.5 max-w-4xl mx-auto flex flex-wrap items-center gap-2 p-2 rounded-xl bg-[#202020] border border-[#383838]">
              {attachedImages.map((img) => (
                <div
                  key={img.id}
                  className="relative group w-16 h-16 rounded-lg overflow-hidden border border-[#484848] bg-[#141414] shrink-0 shadow-sm"
                >
                  <img
                    src={img.previewUrl}
                    alt={img.name}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(img.id)}
                    className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/75 hover:bg-rose-600 text-white transition-colors"
                    title={`Remove ${img.name}`}
                    aria-label={`Remove ${img.name}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  <div className="absolute bottom-0 inset-x-0 bg-black/70 text-[9px] text-[#AEB4BC] px-1 truncate text-center">
                    {Math.round(img.sizeBytes / 1024)}KB
                  </div>
                </div>
              ))}
              {compressingImages && (
                <div className="flex items-center gap-2 px-3 py-2 text-xs text-[#AEB4BC] bg-[#181818] rounded-lg border border-[#383838]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF9800]" />
                  <span>Optimizing image...</span>
                </div>
              )}
              {attachedImages.length > 0 && !compressingImages && (
                <div className="text-[11px] text-[#AEB4BC] pl-1">
                  {attachedImages.length}/4 screenshot{attachedImages.length > 1 ? 's' : ''} attached
                </div>
              )}
            </div>
          )}

          <div className="max-w-4xl mx-auto flex items-end gap-2.5">
            {/* Hidden File Input for Multiple Images */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleAddFiles(e.target.files);
              }}
            />

            {/* Attach Image Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending || compressingImages || attachedImages.length >= 4}
              title={
                attachedImages.length >= 4
                  ? 'Maximum 4 images attached'
                  : 'Attach problem screenshots or images (PNG, JPG, WebP) or paste with Ctrl+V'
              }
              aria-label="Attach problem screenshot or image"
              className="p-3 text-[#AEB4BC] hover:text-[#FFC107] hover:bg-[#242424] active:bg-[#2A2A2A] border border-[#383838] rounded-xl disabled:opacity-40 transition-colors shrink-0 flex items-center justify-center"
            >
              <ImagePlus className="w-4 h-4" />
            </button>

            <textarea
              ref={textareaRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              disabled={sending}
              placeholder="Ask a question, paste screenshots (Ctrl+V), or request practice questions... (Enter to send, Shift+Enter for new line)"
              className="flex-1 px-4 py-2.5 text-sm bg-[#121212] border border-[#383838] rounded-xl text-[#F5F5F5] placeholder:text-[#8E959E] focus:outline-none focus:border-[#8AB4F8] resize-none disabled:opacity-60 transition-colors"
            />
            {sending ? (
              <button
                type="button"
                onClick={handleStopGeneration}
                className="inline-flex items-center gap-2 px-5 py-3 text-xs font-semibold text-rose-300 bg-rose-500/15 border border-rose-500/40 hover:bg-rose-500/25 rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 shadow-sm"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={(!input.trim() && attachedImages.length === 0) || compressingImages}
                className="inline-flex items-center gap-2 px-5 py-3 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-50 rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 shadow-sm"
              >
                <Send className="w-4 h-4" />
                Send
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Fullscreen Lightbox Modal for Image Enlargement */}
      {activeLightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveLightboxImage(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setActiveLightboxImage(null)}
              className="absolute -top-11 right-0 p-1.5 text-[#AEB4BC] hover:text-white bg-[#242424] border border-[#383838] rounded-full transition-colors"
              aria-label="Close image preview"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={activeLightboxImage}
              alt="Problem screenshot enlargement"
              className="max-w-full max-h-[82vh] object-contain rounded-xl border border-[#383838] shadow-2xl bg-[#121212]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
