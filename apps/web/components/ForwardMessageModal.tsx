'use client';

import { useEffect, useState } from 'react';
import { X, Send, Search, Users } from 'lucide-react';
import { fetchCollabApi } from '../lib/api';
import { useEscapeClose } from './ui/Overlay';

interface ForwardMessageModalProps {
  open: boolean;
  onClose: () => void;
  onForward: (conversationId: string) => void;
}

// Lets the user pick a conversation to forward a message into. Fetches the conversation list
// itself (rather than requiring the caller to already have it loaded) so this works from pages
// — like the workspace chat tab — that don't otherwise keep that list around.
export default function ForwardMessageModal({ open, onClose, onForward }: ForwardMessageModalProps) {
  // Esc để đóng (như mọi hộp thoại khác).
  useEscapeClose(open, onClose);
  const [conversations, setConversations] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSentTo(null);
    setSearch('');
    setLoading(true);
    fetchCollabApi('/api/conversations')
      .then((res) => {
        if (res.success) setConversations(res.data || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const filtered = conversations.filter((c) =>
    (c.title || '').toLowerCase().includes(search.toLowerCase())
  );

  const handlePick = (conversationId: string) => {
    onForward(conversationId);
    setSentTo(conversationId);
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-slate-100 animate-pop duration-150"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="font-bold text-sm text-slate-900">Chuyển tiếp tin nhắn</h3>
          <button onClick={onClose} className="p-1 text-slate-500 hover:text-slate-600 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative mt-3">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm cuộc trò chuyện..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="mt-3 max-h-72 overflow-y-auto space-y-1">
          {loading ? (
            <p className="text-xs text-slate-500 text-center py-6">Đang tải...</p>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">Không có cuộc trò chuyện nào.</p>
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handlePick(c.id)}
                disabled={sentTo === c.id}
                className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition text-left disabled:opacity-60"
              >
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 overflow-hidden">
                  {c.avatar_url ? (
                    <img src={c.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : c.type === 'GROUP' ? (
                    <Users className="w-4 h-4" />
                  ) : (
                    c.title?.charAt(0) || 'U'
                  )}
                </div>
                <span className="text-xs font-semibold text-slate-800 truncate flex-1">{c.title}</span>
                {sentTo === c.id ? (
                  <span className="text-xs text-emerald-600 font-semibold flex-shrink-0">Đã gửi</span>
                ) : (
                  <Send className="w-3.5 h-3.5 text-slate-300 flex-shrink-0" />
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
