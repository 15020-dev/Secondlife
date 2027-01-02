import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  MapPin,
  MessageSquare,
  MoreVertical,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  apiRequest,
  type ApiUser,
  type ChatConversation,
  type ChatMessageRecord,
  type SessionConfig,
} from '../../lib/api.ts';
import { formatDateTimeId, formatLocationLabel } from '../../shared/constants.ts';
import { ContextualSkeleton, SecondLifeInlineLoader } from '../SecondLifeLoader.tsx';

export interface ActiveChatTarget {
  otherUserId: number;
  otherUserName: string;
  materialId?: number | null;
  materialName?: string;
}

type ConfirmDeleteState =
  | {
      kind: 'message';
      message: ChatMessageRecord;
      scope: 'for_me' | 'for_everyone';
    }
  | {
      kind: 'conversation';
      conversationKey: string;
      otherUserName: string;
      materialName?: string;
    };

interface MessagesViewProps {
  session: SessionConfig;
  user: ApiUser;
  initialTarget?: ActiveChatTarget | null;
  onClearedInitialTarget?: () => void;
  onMessagesRead?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const LONG_PRESS_MS = 480;
const MOVE_CANCEL_PX = 10;
const DELETED_TEXT = 'Pesan ini telah dihapus';

export function MessagesView({
  session,
  user,
  initialTarget,
  onClearedInitialTarget,
  onMessagesRead,
  onNotify,
}: MessagesViewProps) {
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selected, setSelected] = useState<ActiveChatTarget | null>(null);
  const [activeConversationKey, setActiveConversationKey] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [menuMessage, setMenuMessage] = useState<ChatMessageRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState | null>(null);
  const [deleting, setDeleting] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const listAbortRef = useRef<AbortController | null>(null);
  const threadAbortRef = useRef<AbortController | null>(null);

  const pressTimerRef = useRef<number | null>(null);
  const pressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressedConvoRef = useRef<string | null>(null);

  const clearLongPress = useCallback(() => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    pressStartRef.current = null;
  }, []);

  useEffect(() => {
    return () => clearLongPress();
  }, [clearLongPress]);

  useEffect(() => {
    if (!menuMessage && !confirmDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        if (confirmDelete) {
          setConfirmDelete(null);
        } else {
          setMenuMessage(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuMessage, confirmDelete, deleting]);

  const startLongPress = (
    e: React.PointerEvent,
    onTrigger: () => void,
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    clearLongPress();
    pressStartRef.current = { x: e.clientX, y: e.clientY };
    pressTimerRef.current = window.setTimeout(() => {
      pressTimerRef.current = null;
      pressStartRef.current = null;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(15);
      }
      onTrigger();
    }, LONG_PRESS_MS);
  };

  const handleLongPressMove = (e: React.PointerEvent) => {
    if (!pressStartRef.current) return;
    const dx = Math.abs(e.clientX - pressStartRef.current.x);
    const dy = Math.abs(e.clientY - pressStartRef.current.y);
    if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
      clearLongPress();
    }
  };

  const loadConversations = useCallback(async () => {
    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;
    try {
      const res = await apiRequest<{ conversations: ChatConversation[] }>(
        session,
        '/api/messages/conversations',
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setConversations(res.conversations);
      setListError(null);
    } catch (err) {
      if ((err instanceof Error && err.name === 'AbortError') || controller.signal.aborted) {
        return;
      }
      setListError(err instanceof Error ? err.message : 'Belum bisa memuat daftar percakapan.');
    } finally {
      if (!controller.signal.aborted) {
        setLoadingList(false);
      }
    }
  }, [session]);

  const loadThread = useCallback(
    async (target: ActiveChatTarget, silent = false) => {
      threadAbortRef.current?.abort();
      const controller = new AbortController();
      threadAbortRef.current = controller;
      if (!silent) setLoadingThread(true);
      try {
        const qs = target.materialId ? `?materialId=${target.materialId}` : '';
        const res = await apiRequest<{
          conversationKey?: string;
          messages: ChatMessageRecord[];
          otherUser: { id: number; name: string } | null;
          material: { id: number; name: string } | null;
          markedReadCount?: number;
        }>(session, `/api/messages/thread/${target.otherUserId}${qs}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setMessages(res.messages);
        if (res.conversationKey) {
          setActiveConversationKey(res.conversationKey);
        }
        if (res.otherUser?.name || res.material?.name) {
          setSelected((prev) =>
            prev && prev.otherUserId === target.otherUserId
              ? {
                  ...prev,
                  otherUserName: res.otherUser?.name || prev.otherUserName,
                  materialName: res.material?.name || prev.materialName,
                }
              : prev,
          );
        }
        if ((res.markedReadCount ?? 0) > 0) {
          onMessagesRead?.();
        }
      } catch (err) {
        if ((err instanceof Error && err.name === 'AbortError') || controller.signal.aborted) {
          return;
        }
        if (!silent) {
          onNotify(err instanceof Error ? err.message : 'Belum bisa memuat pesan.', 'error');
        }
      } finally {
        if (!silent && !controller.signal.aborted) {
          setLoadingThread(false);
        }
      }
    },
    [session, onMessagesRead, onNotify],
  );

  useEffect(() => {
    loadConversations();
    const tick = () => {
      if (document.visibilityState === 'visible') {
        void loadConversations();
      }
    };
    const timer = window.setInterval(tick, 15_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      listAbortRef.current?.abort();
    };
  }, [loadConversations]);

  useEffect(() => {
    if (initialTarget) {
      setSelected(initialTarget);
      setActiveConversationKey(null);
      loadThread(initialTarget);
      onClearedInitialTarget?.();
    }
  }, [initialTarget, loadThread, onClearedInitialTarget]);

  useEffect(() => {
    if (!selected) return;
    const tick = () => {
      if (document.visibilityState === 'visible') {
        void loadThread(selected, true);
      }
    };
    const timer = window.setInterval(tick, 8_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      threadAbortRef.current?.abort();
    };
  }, [selected, loadThread]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSelectConversation = (c: ChatConversation) => {
    if (longPressedConvoRef.current === c.conversationKey) {
      longPressedConvoRef.current = null;
      return;
    }
    const target: ActiveChatTarget = {
      otherUserId: c.otherUserId,
      otherUserName: c.otherUserName,
      materialId: c.materialId,
      materialName: c.materialName,
    };
    setSelected(target);
    setActiveConversationKey(c.conversationKey);
    loadThread(target);
    setConversations((prev) =>
      prev.map((item) =>
        item.conversationKey === c.conversationKey ? { ...item, unreadCount: 0 } : item,
      ),
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !draft.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiRequest<{ message: ChatMessageRecord; conversationKey?: string }>(
        session,
        '/api/messages',
        {
          method: 'POST',
          body: {
            recipientId: selected.otherUserId,
            materialId: selected.materialId ?? null,
            body: draft.trim(),
          },
        },
      );
      if (res.conversationKey) {
        setActiveConversationKey(res.conversationKey);
      }
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      setDraft('');
      loadConversations();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Pesan belum berhasil dikirim.', 'error');
    } finally {
      setSending(false);
    }
  };

  const requestDeleteMessage = (msg: ChatMessageRecord, scope: 'for_me' | 'for_everyone') => {
    setMenuMessage(null);
    setConfirmDelete({ kind: 'message', message: msg, scope });
  };

  const requestDeleteConversation = (
    conversationKey: string,
    otherUserName: string,
    materialName?: string,
  ) => {
    setMenuMessage(null);
    setConfirmDelete({
      kind: 'conversation',
      conversationKey,
      otherUserName,
      materialName,
    });
  };

  const handleExecuteDelete = async () => {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    try {
      if (confirmDelete.kind === 'message') {
        const { message: targetMsg, scope } = confirmDelete;
        const res = await apiRequest<{
          ok: boolean;
          scope: 'for_me' | 'for_everyone';
          message?: ChatMessageRecord;
        }>(session, `/api/messages/${targetMsg.id}`, {
          method: 'DELETE',
          body: { scope },
        });

        if (scope === 'for_me') {
          setMessages((prev) => prev.filter((m) => m.id !== targetMsg.id));
          onNotify('Pesan dihapus dari tampilanmu.');
        } else if (res.message) {
          setMessages((prev) =>
            prev.map((m) => (m.id === targetMsg.id ? { ...m, ...res.message } : m)),
          );
          onNotify('Pesan telah dihapus untuk semua.');
        }
        setConfirmDelete(null);
        void loadConversations();
        onMessagesRead?.();
      } else {
        const { conversationKey } = confirmDelete;
        await apiRequest<{ ok: boolean }>(
          session,
          `/api/messages/conversations/${encodeURIComponent(conversationKey)}`,
          { method: 'DELETE' },
        );
        setConversations((prev) => prev.filter((c) => c.conversationKey !== conversationKey));
        if (activeConversationKey === conversationKey) {
          setSelected(null);
          setActiveConversationKey(null);
          setMessages([]);
        }
        setConfirmDelete(null);
        onNotify('Percakapan dihapus dari daftar pesanmu.');
        void loadConversations();
        onMessagesRead?.();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus. Coba lagi ya.', 'error');
      setConfirmDelete(null);
      if (selected) {
        void loadThread(selected, true);
      }
    } finally {
      setDeleting(false);
    }
  };

  const activeCanShowDeleteChat =
    Boolean(activeConversationKey) &&
    (messages.length > 0 || conversations.some((c) => c.conversationKey === activeConversationKey));

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-12 animate-fade-up">
      <div className="sl-bento-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-[#ECFDF5] via-white to-[#D1FAE5]/65 p-5 text-[#172B25] dark:from-[#0E2720] dark:via-[#112C24] dark:to-[#123128] dark:text-[#ECFDF5]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#064E3B] text-[#A7F3D0] dark:bg-[#047857]">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-bold leading-tight text-[#064E3B] sm:text-2xl dark:text-[#ECFDF5]">
              Pesan
            </h1>
            <p className="mt-0.5 text-xs font-semibold text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
              Ngobrol langsung dengan pemilik atau pencari barang untuk atur kondisi dan jadwal ambil.
            </p>
          </div>
        </div>
      </div>

      <div
        className={`sl-bento-card grid overflow-hidden rounded-2xl bg-white md:h-[min(680px,calc(100dvh-13rem))] md:min-h-[480px] md:grid-cols-12 dark:bg-[#0E2720] ${
          selected ? 'h-[calc(100dvh-10.5rem)] min-h-[380px]' : 'min-h-[420px]'
        }`}
      >
        {/* Daftar Percakapan */}
        <aside
          className={`flex min-h-0 flex-col border-b border-[#064E3B]/10 bg-[#F8FAF8] md:col-span-4 md:border-r md:border-b-0 dark:border-[#A7F3D0]/12 dark:bg-[#092019] ${
            selected ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="border-b border-[#064E3B]/10 bg-[#ECFDF5] px-4 py-3 text-xs font-bold text-[#064E3B] dark:border-[#A7F3D0]/12 dark:bg-[#123128] dark:text-[#A7F3D0]">
            Daftar Percakapan ({conversations.length})
          </div>

          {loadingList ? (
            <div className="p-4">
              <ContextualSkeleton variant="list" count={4} />
            </div>
          ) : listError && conversations.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-xs font-semibold text-[#B81D3B] dark:text-[#FDA4AF]">{listError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoadingList(true);
                  void loadConversations();
                }}
                className="sl-btn-secondary min-h-[38px] rounded-xl px-4 text-xs font-bold"
              >
                Coba Lagi
              </button>
            </div>
          ) : conversations.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]">
                <MessageSquare className="h-6 w-6" />
              </div>
              <p className="font-heading text-lg font-bold text-[#172B25] dark:text-[#ECFDF5]">
                Belum ada obrolan.
              </p>
              <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                Buka salah satu produk atau jasa lalu tekan Chat Pemilik untuk mulai mengobrol.
              </p>
            </div>
          ) : (
            <div className="flex-1 divide-y divide-[#064E3B]/10 overflow-y-auto dark:divide-[#A7F3D0]/12">
              {conversations.map((c) => {
                const isActive =
                  selected?.otherUserId === c.otherUserId &&
                  (selected?.materialId ?? null) === (c.materialId ?? null);
                return (
                  <div
                    key={c.conversationKey}
                    className={`group flex items-start justify-between gap-2 p-3.5 transition-colors select-none touch-manipulation [-webkit-touch-callout:none] ${
                      isActive
                        ? 'bg-[#ECFDF5] dark:bg-[#123128]'
                        : 'hover:bg-white dark:hover:bg-[#0E2720]'
                    }`}
                    onPointerDown={(e) =>
                      startLongPress(e, () => {
                        longPressedConvoRef.current = c.conversationKey;
                        requestDeleteConversation(
                          c.conversationKey,
                          c.otherUserName,
                          c.materialName,
                        );
                      })
                    }
                    onPointerMove={handleLongPressMove}
                    onPointerUp={clearLongPress}
                    onPointerCancel={clearLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      requestDeleteConversation(
                        c.conversationKey,
                        c.otherUserName,
                        c.materialName,
                      );
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectConversation(c)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-[#172B25] dark:text-[#ECFDF5]">
                          {c.otherUserName}
                        </p>
                      </div>
                      {c.materialName && (
                        <p className="truncate text-[11px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                          {c.materialName}
                        </p>
                      )}
                      <p
                        className={`mt-0.5 flex items-center gap-1 truncate text-xs ${
                          c.lastMessageDeleted
                            ? 'italic font-medium text-[#5A756D] dark:text-[#8EB0A5]'
                            : 'font-medium text-[#3F5951] dark:text-[#B4CDC6]'
                        }`}
                      >
                        {c.lastMessageDeleted ? (
                          <>
                            <Ban className="h-3 w-3 shrink-0" />
                            <span className="truncate">{DELETED_TEXT}</span>
                          </>
                        ) : (
                          <span className="truncate">
                            {c.lastSenderId === user.id ? 'Kamu: ' : ''}
                            {c.lastMessage}
                          </span>
                        )}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#3F5951] dark:text-[#9BBDB3]">
                        <MapPin className="h-3 w-3" />
                        {formatLocationLabel(c.otherUserLocation)} · {formatDateTimeId(c.lastMessageAt)}
                      </p>
                    </button>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      {c.unreadCount > 0 && (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full border border-[#064E3B]/15 bg-[#064E3B] px-1 text-[11px] font-bold text-white dark:border-[#6EE7B7]/30 dark:bg-[#047857]">
                          {c.unreadCount}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          requestDeleteConversation(
                            c.conversationKey,
                            c.otherUserName,
                            c.materialName,
                          );
                        }}
                        aria-label={`Hapus chat dengan ${c.otherUserName}`}
                        title="Hapus chat"
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#5A756D] opacity-60 transition-opacity hover:bg-[#FEE2E2] hover:text-[#B81D3B] hover:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 dark:text-[#8EB0A5] dark:hover:bg-[#3A1620] dark:hover:text-[#FDA4AF]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Area Isi Chat */}
        <section
          className={`flex min-h-0 flex-col md:col-span-8 ${!selected ? 'hidden md:flex' : 'flex'}`}
        >
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]">
                <MessageSquare className="h-7 w-7" />
              </div>
              <p className="font-heading text-lg font-bold text-[#172B25] dark:text-[#ECFDF5]">
                Pilih percakapan
              </p>
              <p className="max-w-sm text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                Semua pesan tersimpan aman di database sehingga bisa kamu buka lagi dari perangkat mana pun.
              </p>
            </div>
          ) : (
            <>
              <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-[#064E3B]/10 bg-[#ECFDF5] px-4 py-3 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(null);
                      setActiveConversationKey(null);
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#064E3B]/15 bg-white text-[#064E3B] md:hidden dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#A7F3D0]"
                    aria-label="Kembali ke daftar pesan"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <p className="truncate font-heading text-base font-bold leading-snug text-[#064E3B] sm:text-lg dark:text-[#ECFDF5]">
                      {selected.otherUserName}
                    </p>
                    {selected.materialName ? (
                      <p className="truncate text-xs font-bold text-[#047857] dark:text-[#6EE7B7]">
                        Membahas: {selected.materialName}
                      </p>
                    ) : (
                      <p className="truncate text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                        Tekan lama pesan untuk opsi hapus
                      </p>
                    )}
                  </div>
                </div>
                {activeCanShowDeleteChat && activeConversationKey && (
                  <button
                    type="button"
                    onClick={() =>
                      requestDeleteConversation(
                        activeConversationKey,
                        selected.otherUserName,
                        selected.materialName,
                      )
                    }
                    aria-label="Hapus chat"
                    title="Hapus chat dari daftar saya"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#B81D3B]/20 bg-white px-2.5 text-xs font-bold text-[#B81D3B] transition-colors hover:bg-[#FEE2E2] dark:border-[#FDA4AF]/25 dark:bg-[#0E2720] dark:text-[#FDA4AF] dark:hover:bg-[#3A1620]"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span className="hidden sm:inline">Hapus Chat</span>
                  </button>
                )}
              </div>

              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain bg-[#F8FAF8] p-4 dark:bg-[#092019]">
                {loadingThread ? (
                  <SecondLifeInlineLoader variant="request" compact />
                ) : messages.length === 0 ? (
                  <p className="py-10 text-center text-xs font-bold text-[#3F5951] dark:text-[#A7D3C5]">
                    Belum ada pesan di obrolan ini. Yuk sapa duluan!
                  </p>
                ) : (
                  <>
                    <p className="pb-1 text-center text-[11px] font-medium text-[#5A756D] dark:text-[#8EB0A5]">
                      Tekan lama pada pesan untuk menampilkan menu hapus
                    </p>
                    {messages.map((m) => {
                      const isMine = m.senderId === user.id;
                      const isDeleted = Boolean(m.deletedForEveryoneAt);
                      return (
                        <div
                          key={m.id}
                          className={`group flex items-end gap-1 ${
                            isMine ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => setMenuMessage(m)}
                              aria-label="Opsi pesan"
                              title="Opsi pesan"
                              className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#5A756D] opacity-0 transition-opacity hover:bg-[#064E3B]/10 hover:text-[#064E3B] focus-visible:opacity-100 group-hover:opacity-100 dark:text-[#8EB0A5] dark:hover:bg-[#A7F3D0]/10 dark:hover:text-[#ECFDF5]"
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <div
                            onPointerDown={(e) => startLongPress(e, () => setMenuMessage(m))}
                            onPointerMove={handleLongPressMove}
                            onPointerUp={clearLongPress}
                            onPointerCancel={clearLongPress}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setMenuMessage(m);
                            }}
                            className={`max-w-[82%] cursor-pointer rounded-2xl border border-[#064E3B]/12 px-3.5 py-2 text-sm shadow-[0_6px_18px_rgba(6,78,59,0.08)] transition-transform active:scale-[0.985] select-none touch-manipulation [-webkit-touch-callout:none] dark:border-[#A7F3D0]/14 ${
                              isDeleted
                                ? isMine
                                  ? 'rounded-br-sm bg-[#064E3B]/75 text-white/85 dark:bg-[#047857]/60'
                                  : 'rounded-bl-sm bg-white/80 text-[#5A756D] dark:bg-[#0E2720]/80 dark:text-[#8EB0A5]'
                                : isMine
                                  ? 'rounded-br-sm bg-[#064E3B] font-semibold text-white dark:bg-[#047857]'
                                  : 'rounded-bl-sm bg-white font-semibold text-[#172B25] dark:bg-[#0E2720] dark:text-[#ECFDF5]'
                            }`}
                          >
                            {isDeleted ? (
                              <p className="flex items-center gap-1.5 italic font-medium">
                                <Ban className="h-3.5 w-3.5 shrink-0" />
                                <span>{DELETED_TEXT}</span>
                              </p>
                            ) : (
                              <p className="whitespace-pre-wrap break-words">{m.body}</p>
                            )}
                            <p
                              className={`mt-1 flex items-center justify-end gap-1 text-[11px] font-semibold tabular-nums ${
                                isMine ? 'text-white/85' : 'text-[#3F5951] dark:text-[#9BBDB3]'
                              }`}
                            >
                              <span>{formatDateTimeId(m.createdAt)}</span>
                              {isMine &&
                                !isDeleted &&
                                (m.isRead ? (
                                  <CheckCheck className="h-3.5 w-3.5" aria-label="Sudah dibaca" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" aria-label="Terkirim" />
                                ))}
                            </p>
                          </div>
                          {!isMine && (
                            <button
                              type="button"
                              onClick={() => setMenuMessage(m)}
                              aria-label="Opsi pesan"
                              title="Opsi pesan"
                              className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#5A756D] opacity-0 transition-opacity hover:bg-[#064E3B]/10 hover:text-[#064E3B] focus-visible:opacity-100 group-hover:opacity-100 dark:text-[#8EB0A5] dark:hover:bg-[#A7F3D0]/10 dark:hover:text-[#ECFDF5]"
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="sticky bottom-0 shrink-0 border-t border-[#064E3B]/10 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] dark:border-[#A7F3D0]/12 dark:bg-[#0E2720]"
              >
                <div className="flex items-end gap-2">
                  <input
                    type="text"
                    value={draft}
                    maxLength={1500}
                    onChange={(e) => setDraft(e.target.value)}
                    onFocus={() => {
                      window.setTimeout(
                        () => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }),
                        250,
                      );
                    }}
                    placeholder="Tulis pesan..."
                    disabled={sending}
                    enterKeyHint="send"
                    className="min-h-[44px] flex-1 rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3.5 py-2.5 text-base font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] sm:text-sm dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    aria-label="Kirim pesan"
                    className="sl-btn-primary inline-flex h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-sm font-bold disabled:opacity-60"
                  >
                    <Send className="h-4 w-4" />
                    <span className="hidden sm:inline">Kirim</span>
                  </button>
                </div>
                {draft.length > 1300 && (
                  <p className="mt-1 text-right text-[11px] font-semibold text-[#3F5951] tabular-nums dark:text-[#A7D3C5]">
                    {draft.length}/1.500 karakter
                  </p>
                )}
              </form>
            </>
          )}
        </section>
      </div>

      {/* Menu Aksi Pesan (Tekan Lama) */}
      {menuMessage && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#041A13]/45 p-3 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Opsi pesan"
          onClick={() => setMenuMessage(null)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#064E3B]/15 bg-white shadow-2xl dark:border-[#A7F3D0]/15 dark:bg-[#0E2720]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#064E3B]/10 bg-[#ECFDF5] px-4 py-3 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
              <div className="min-w-0">
                <p className="font-heading text-sm font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                  Opsi Pesan
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-[#3F5951] dark:text-[#A7D3C5]">
                  {menuMessage.deletedForEveryoneAt ? DELETED_TEXT : menuMessage.body}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuMessage(null)}
                aria-label="Tutup menu"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#3F5951] hover:bg-white/70 dark:text-[#A7D3C5] dark:hover:bg-[#0E2720]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1 p-2">
              {menuMessage.senderId === user.id && !menuMessage.deletedForEveryoneAt && (
                menuMessage.canDeleteForEveryone ? (
                  <button
                    type="button"
                    onClick={() => requestDeleteMessage(menuMessage, 'for_everyone')}
                    className="flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-[#FEE2E2]/70 dark:hover:bg-[#3A1620]/70"
                  >
                    <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-[#B81D3B] dark:text-[#FDA4AF]" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#B81D3B] dark:text-[#FDA4AF]">
                        Hapus untuk semua
                      </p>
                      <p className="text-[11px] font-medium text-[#5A756D] dark:text-[#9BBDB3]">
                        Isi pesan dihapus permanen untuk kedua pihak (maks. 24 jam).
                      </p>
                    </div>
                  </button>
                ) : (
                  <div className="rounded-xl bg-[#F8FAF8] px-3 py-2.5 text-[11px] font-medium text-[#5A756D] dark:bg-[#092019] dark:text-[#8EB0A5]">
                    Hapus untuk semua hanya bisa dilakukan maksimal 24 jam setelah pesan dikirim.
                  </div>
                )
              )}

              <button
                type="button"
                onClick={() => requestDeleteMessage(menuMessage, 'for_me')}
                className="flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-[#F1F5F3] dark:hover:bg-[#123128]"
              >
                <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-[#064E3B] dark:text-[#6EE7B7]" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#172B25] dark:text-[#ECFDF5]">
                    Hapus untuk saya
                  </p>
                  <p className="text-[11px] font-medium text-[#5A756D] dark:text-[#9BBDB3]">
                    Hanya hilang dari tampilanmu, lawan bicara tetap melihatnya.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMenuMessage(null)}
                className="mt-1 flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[#064E3B]/15 bg-[#F8FAF8] text-sm font-bold text-[#172B25] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/15 dark:bg-[#092019] dark:text-[#ECFDF5] dark:hover:bg-[#123128]"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dialog Konfirmasi Hapus */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#041A13]/50 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-label="Konfirmasi hapus"
          onClick={() => {
            if (!deleting) setConfirmDelete(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[#064E3B]/15 bg-white p-5 shadow-2xl dark:border-[#A7F3D0]/15 dark:bg-[#0E2720]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEE2E2] text-[#B81D3B] dark:bg-[#3A1620] dark:text-[#FDA4AF]">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-heading text-base font-bold text-[#172B25] dark:text-[#ECFDF5]">
                  {confirmDelete.kind === 'conversation'
                    ? 'Hapus chat ini?'
                    : confirmDelete.scope === 'for_everyone'
                      ? 'Hapus pesan untuk semua?'
                      : 'Hapus pesan untuk saya?'}
                </h2>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
                  {confirmDelete.kind === 'conversation'
                    ? `Seluruh riwayat chat dengan ${confirmDelete.otherUserName}${
                        confirmDelete.materialName ? ` (${confirmDelete.materialName})` : ''
                      } akan dihapus dari sisimu saja. Jika ada pesan baru nanti, percakapan akan muncul lagi tanpa riwayat lama.`
                    : confirmDelete.scope === 'for_everyone'
                      ? 'Isi pesan akan dihapus permanen dari database dan diganti "Pesan ini telah dihapus" untuk kamu maupun lawan bicara.'
                      : 'Pesan ini hanya akan hilang dari tampilanmu. Lawan bicara tetap dapat melihat pesan ini.'}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="sl-btn-secondary min-h-[42px] rounded-xl px-4 text-sm font-bold disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleExecuteDelete()}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#B81D3B] px-4 text-sm font-bold text-white transition-colors hover:bg-[#991B33] disabled:opacity-60 dark:bg-[#BE123C] dark:hover:bg-[#9F1239]"
              >
                {deleting
                  ? 'Menghapus...'
                  : confirmDelete.kind === 'conversation'
                    ? 'Hapus Chat'
                    : confirmDelete.scope === 'for_everyone'
                      ? 'Hapus untuk Semua'
                      : 'Hapus untuk Saya'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
