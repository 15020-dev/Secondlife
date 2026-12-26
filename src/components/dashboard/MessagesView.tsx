import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  MapPin,
  MessageSquare,
  Send,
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

interface MessagesViewProps {
  session: SessionConfig;
  user: ApiUser;
  initialTarget?: ActiveChatTarget | null;
  onClearedInitialTarget?: () => void;
  onMessagesRead?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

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
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const listAbortRef = useRef<AbortController | null>(null);
  const threadAbortRef = useRef<AbortController | null>(null);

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
          messages: ChatMessageRecord[];
          otherUser: { id: number; name: string } | null;
          material: { id: number; name: string } | null;
        }>(session, `/api/messages/thread/${target.otherUserId}${qs}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setMessages(res.messages);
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
        onMessagesRead?.();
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
    const timer = window.setInterval(loadConversations, 15_000);
    return () => {
      window.clearInterval(timer);
      listAbortRef.current?.abort();
    };
  }, [loadConversations]);

  useEffect(() => {
    if (initialTarget) {
      setSelected(initialTarget);
      loadThread(initialTarget);
      onClearedInitialTarget?.();
    }
  }, [initialTarget, loadThread, onClearedInitialTarget]);

  useEffect(() => {
    if (!selected) return;
    const timer = window.setInterval(() => loadThread(selected, true), 10_000);
    return () => {
      window.clearInterval(timer);
      threadAbortRef.current?.abort();
    };
  }, [selected, loadThread]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSelectConversation = (c: ChatConversation) => {
    const target: ActiveChatTarget = {
      otherUserId: c.otherUserId,
      otherUserName: c.otherUserName,
      materialId: c.materialId,
      materialName: c.materialName,
    };
    setSelected(target);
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
      const res = await apiRequest<{ message: ChatMessageRecord }>(session, '/api/messages', {
        method: 'POST',
        body: {
          recipientId: selected.otherUserId,
          materialId: selected.materialId ?? null,
          body: draft.trim(),
        },
      });
      setMessages((prev) => [...prev, res.message]);
      setDraft('');
      loadConversations();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Pesan belum berhasil dikirim.', 'error');
    } finally {
      setSending(false);
    }
  };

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

      <div className="sl-bento-card grid min-h-[480px] overflow-hidden rounded-2xl bg-white md:grid-cols-12 dark:bg-[#0E2720]">
        {/* Daftar Percakapan */}
        <aside
          className={`flex flex-col border-b border-[#064E3B]/10 bg-[#F8FAF8] md:col-span-4 md:border-r md:border-b-0 dark:border-[#A7F3D0]/12 dark:bg-[#092019] ${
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
              <p className="font-heading text-lg font-bold text-[#172B25] dark:text-[#ECFDF5]">Belum ada obrolan.</p>
              <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                Buka salah satu barang lalu tekan Hubungi Pemilik untuk mulai mengobrol.
              </p>
            </div>
          ) : (
            <div className="flex-1 divide-y divide-[#064E3B]/10 overflow-y-auto dark:divide-[#A7F3D0]/12">
              {conversations.map((c) => {
                const isActive =
                  selected?.otherUserId === c.otherUserId &&
                  (selected?.materialId ?? null) === (c.materialId ?? null);
                return (
                  <button
                    key={c.conversationKey}
                    type="button"
                    onClick={() => handleSelectConversation(c)}
                    className={`flex w-full items-start justify-between gap-2 p-3.5 text-left transition-colors ${
                      isActive
                        ? 'bg-[#ECFDF5] dark:bg-[#123128]'
                        : 'hover:bg-white dark:hover:bg-[#0E2720]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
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
                      <p className="mt-0.5 truncate text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                        {c.lastSenderId === user.id ? 'Kamu: ' : ''}
                        {c.lastMessage}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#3F5951] dark:text-[#9BBDB3]">
                        <MapPin className="h-3 w-3" />
                        {formatLocationLabel(c.otherUserLocation)} · {formatDateTimeId(c.lastMessageAt)}
                      </p>
                    </div>
                    {c.unreadCount > 0 && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full border border-[#064E3B]/15 bg-[#064E3B] px-1 text-[11px] font-bold text-white dark:border-[#6EE7B7]/30 dark:bg-[#047857]">
                        {c.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Area Isi Chat */}
        <section
          className={`flex flex-col md:col-span-8 ${!selected ? 'hidden md:flex' : 'flex'}`}
        >
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]">
                <MessageSquare className="h-7 w-7" />
              </div>
              <p className="font-heading text-lg font-bold text-[#172B25] dark:text-[#ECFDF5]">Pilih percakapan</p>
              <p className="max-w-sm text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                Semua pesan tersimpan aman di database sehingga bisa kamu buka lagi dari perangkat mana pun.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2.5 border-b border-[#064E3B]/10 bg-[#ECFDF5] px-4 py-3 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#064E3B]/15 bg-white text-[#064E3B] md:hidden dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#A7F3D0]"
                  aria-label="Kembali ke daftar pesan"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <p className="truncate font-heading text-base font-bold leading-snug text-[#064E3B] sm:text-lg dark:text-[#ECFDF5]">
                    {selected.otherUserName}
                  </p>
                  {selected.materialName && (
                    <p className="truncate text-xs font-bold text-[#047857] dark:text-[#6EE7B7]">
                      Membahas: {selected.materialName}
                    </p>
                  )}
                </div>
              </div>

              <div className="max-h-[420px] min-h-[280px] flex-1 space-y-2.5 overflow-y-auto bg-[#F8FAF8] p-4 dark:bg-[#092019]">
                {loadingThread ? (
                  <SecondLifeInlineLoader variant="request" compact />
                ) : messages.length === 0 ? (
                  <p className="py-10 text-center text-xs font-bold text-[#3F5951] dark:text-[#A7D3C5]">
                    Belum ada pesan di obrolan ini. Yuk sapa duluan!
                  </p>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderId === user.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl border border-[#064E3B]/12 px-3.5 py-2 text-sm font-semibold shadow-[0_6px_18px_rgba(6,78,59,0.08)] dark:border-[#A7F3D0]/14 ${
                            isMine
                              ? 'rounded-br-sm bg-[#064E3B] text-white dark:bg-[#047857]'
                              : 'rounded-bl-sm bg-white text-[#172B25] dark:bg-[#0E2720] dark:text-[#ECFDF5]'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.body}</p>
                          <p
                            className={`mt-1 flex items-center justify-end gap-1 text-[11px] font-semibold tabular-nums ${
                              isMine ? 'text-white/85' : 'text-[#3F5951] dark:text-[#9BBDB3]'
                            }`}
                          >
                            <span>{formatDateTimeId(m.createdAt)}</span>
                            {isMine &&
                              (m.isRead ? (
                                <CheckCheck className="h-3.5 w-3.5" aria-label="Sudah dibaca" />
                              ) : (
                                <Check className="h-3.5 w-3.5" aria-label="Terkirim" />
                              ))}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="flex items-end gap-2 border-t border-[#064E3B]/10 bg-white p-3 dark:border-[#A7F3D0]/12 dark:bg-[#0E2720]"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Tulis pesan..."
                  disabled={sending}
                  className="flex-1 rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3.5 py-2.5 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="sl-btn-primary inline-flex h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-sm font-bold disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Kirim</span>
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
