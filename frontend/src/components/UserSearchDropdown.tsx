import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X, Users, MessageSquare, Loader2, AlertCircle, Clock } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface SearchUser {
  id: string;
  username: string;
  email?: string;
  status?: string;
  avatar_url?: string;
  type: 'user';
}

interface SearchGroup {
  id: string;
  name: string;
  description?: string;
  member_count?: number;
  type: 'group';
}

type SearchResult = SearchUser | SearchGroup;

interface UserSearchDropdownProps {
  backendUrl: string;
  onlineUsers: Record<string, boolean>;
  onSelectUser: (userId: string, username: string, avatarUrl?: string) => void;
  onSelectGroup: (groupId: string) => void;
  className?: string;
}

// ─── Token helper ────────────────────────────────────────────────────────────

async function getToken(): Promise<string | null> {
  try {
    if (window.storage) {
      const t = await window.storage.getItem('token');
      if (t) return t;
    }
  } catch { /* ignore */ }
  return localStorage.getItem('token');
}

// ─── Avatar ───────────────────────────────────────────────────────────────────

const AVATAR_GRADIENTS = [
  'from-violet-500 to-purple-700',
  'from-emerald-400 to-teal-600',
  'from-rose-400 to-pink-600',
  'from-amber-400 to-orange-600',
  'from-sky-400 to-blue-600',
  'from-indigo-400 to-indigo-700',
];

function avatarGradient(name: string): string {
  const code = name?.charCodeAt(0) ?? 0;
  return AVATAR_GRADIENTS[code % AVATAR_GRADIENTS.length];
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function UserSearchDropdown({
  backendUrl,
  onlineUsers,
  onSelectUser,
  onSelectGroup,
  className = '',
}: UserSearchDropdownProps) {
  const [query, setQuery]             = useState('');
  const [results, setResults]         = useState<SearchResult[]>([]);
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState<string | null>(null);
  const [open, setOpen]               = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const inputRef     = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef     = useRef<AbortController | null>(null);

  // ── Close on outside click ────────────────────────────────────────────────
  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  // ── Debounced search ─────────────────────────────────────────────────────
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (abortRef.current) abortRef.current.abort();

    const q = query.trim();

    if (!q) {
      setResults([]);
      setError(null);
      setLoading(false);
      setOpen(false);
      return;
    }

    setLoading(true);
    setError(null);
    setOpen(true);

    debounceRef.current = setTimeout(async () => {
      abortRef.current = new AbortController();
      const signal = abortRef.current.signal;

      try {
        const token = await getToken();
        if (!token) {
          setError('Please sign in to search');
          setLoading(false);
          return;
        }

        const headers: Record<string, string> = { Authorization: `Bearer ${token}` };

        // Fetch users + groups in parallel
        const [usersRes, groupsRes] = await Promise.allSettled([
          fetch(`${backendUrl}/api/users/search?q=${encodeURIComponent(q)}&limit=8`, {
            headers,
            signal,
          }),
          fetch(`${backendUrl}/api/groups/search?search=${encodeURIComponent(q)}&limit=5`, {
            headers,
            signal,
          }),
        ]);

        if (signal.aborted) return;

        const userResults: SearchUser[] = [];
        const groupResults: SearchGroup[] = [];

        // Process users
        if (usersRes.status === 'fulfilled' && usersRes.value.ok) {
          const json = await usersRes.value.json().catch(() => ({}));
          const data: any[] = json.data || [];
          data.forEach((u) => {
            userResults.push({
              id: u.id || u.user_id,
              username: u.username || 'Unknown',
              email: u.email,
              status: u.status,
              avatar_url: u.avatar_url,
              type: 'user',
            });
          });
        } else if (usersRes.status === 'fulfilled' && usersRes.value.status === 401) {
          setError('Session expired. Please sign in again.');
          setLoading(false);
          return;
        }

        // Process groups
        if (groupsRes.status === 'fulfilled' && groupsRes.value.ok) {
          const json = await groupsRes.value.json().catch(() => ({}));
          const data: any[] = json.data || [];
          data.forEach((g) => {
            groupResults.push({
              id: g.id,
              name: g.name || 'Unnamed Group',
              description: g.description,
              member_count: g.member_count,
              type: 'group',
            });
          });
        }

        const combined: SearchResult[] = [...userResults, ...groupResults];
        setResults(combined);
        setActiveIndex(-1);
        setError(null);
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        setError('Search failed. Check your connection.');
        setResults([]);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }, 280);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, backendUrl]);

  // ── Keyboard navigation ──────────────────────────────────────────────────
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setQuery('');
        setActiveIndex(-1);
        return;
      }
      if (!open || results.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (i < results.length - 1 ? i + 1 : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (i > 0 ? i - 1 : results.length - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (activeIndex >= 0 && results[activeIndex]) {
          selectResult(results[activeIndex]);
        }
      }
    },
    [open, results, activeIndex],
  );

  // ── Selection ─────────────────────────────────────────────────────────────
  const selectResult = useCallback(
    (result: SearchResult) => {
      setOpen(false);
      setQuery('');
      setResults([]);
      setActiveIndex(-1);
      inputRef.current?.blur();

      if (result.type === 'user') {
        onSelectUser(result.id, result.username, result.avatar_url);
      } else {
        onSelectGroup(result.id);
      }
    },
    [onSelectUser, onSelectGroup],
  );

  const clearSearch = () => {
    setQuery('');
    setResults([]);
    setOpen(false);
    setError(null);
    setActiveIndex(-1);
    inputRef.current?.focus();
  };

  const showDropdown = open && query.trim().length > 0;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* ── Input ─────────────────────────────────────────────────────────── */}
      <div className="relative group">
        {/* Search icon */}
        <Search
          className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none transition-colors duration-200 ${
            open ? 'text-primary' : 'text-muted-foreground'
          }`}
        />

        <input
          ref={inputRef}
          type="search"
          placeholder="Search users or groups…"
          value={query}
          autoComplete="off"
          spellCheck={false}
          aria-label="Search users or groups"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          role="searchbox"
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => query.trim() && setOpen(true)}
          onKeyDown={handleKeyDown}
          className={`
            w-full h-10 text-sm pl-9 pr-9
            bg-muted/40 dark:bg-muted/20
            border transition-all duration-200 rounded-xl
            text-foreground placeholder:text-muted-foreground
            focus:outline-none
            ${open
              ? 'border-primary ring-2 ring-primary/20 bg-background'
              : 'border-border hover:border-muted-foreground/40'
            }
          `}
        />

        {/* Right icon: spinner or clear */}
        <div className="absolute right-3 top-1/2 -translate-y-1/2">
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
          ) : query ? (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* ── Dropdown ──────────────────────────────────────────────────────── */}
      {showDropdown && (
        <div
          role="listbox"
          aria-label="Search results"
          className={`
            absolute z-[9999] top-[calc(100%+6px)] left-0 right-0
            bg-card/95 backdrop-blur-xl
            border border-border/80
            rounded-2xl shadow-2xl shadow-black/20
            overflow-hidden
            animate-in fade-in-0 slide-in-from-top-2 duration-150
          `}
          style={{ maxHeight: '380px', overflowY: 'auto' }}
        >
          {/* Loading skeleton */}
          {loading && results.length === 0 && (
            <div className="p-3 space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3 px-2 py-1.5">
                  <div className="w-9 h-9 rounded-full bg-muted animate-pulse flex-shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 bg-muted animate-pulse rounded-full w-1/2" />
                    <div className="h-2.5 bg-muted animate-pulse rounded-full w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Error */}
          {error && !loading && (
            <div className="flex items-center gap-2 m-3 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Results */}
          {!loading && !error && results.length > 0 && (() => {
            const users  = results.filter((r): r is SearchUser  => r.type === 'user');
            const groups = results.filter((r): r is SearchGroup => r.type === 'group');

            return (
              <>
                {/* Users section */}
                {users.length > 0 && (
                  <div>
                    <div className="px-4 pt-3 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/70">
                      People
                    </div>
                    {users.map((u) => {
                      const idx = results.indexOf(u);
                      const isActive = idx === activeIndex;
                      const isOnline = onlineUsers[u.id] ?? u.status === 'online';
                      return (
                        <button
                          key={u.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onMouseLeave={() => setActiveIndex(-1)}
                          onClick={() => selectResult(u)}
                          className={`
                            w-full flex items-center gap-3 px-3 py-2.5 text-left
                            transition-all duration-100 group/item
                            ${isActive ? 'bg-primary/10' : 'hover:bg-muted/60'}
                          `}
                        >
                          {/* Avatar */}
                          <div className="relative flex-shrink-0">
                            {u.avatar_url ? (
                              <img
                                src={u.avatar_url}
                                alt={u.username}
                                className="w-10 h-10 rounded-full object-cover ring-2 ring-border/40"
                              />
                            ) : (
                              <div
                                className={`
                                  w-10 h-10 rounded-full bg-gradient-to-br ${avatarGradient(u.username)}
                                  flex items-center justify-center text-sm font-bold text-white
                                  ring-2 ring-white/10
                                `}
                              >
                                {u.username[0]?.toUpperCase() ?? '?'}
                              </div>
                            )}
                            {/* Online indicator */}
                            <span
                              className={`
                                absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-card
                                transition-colors duration-300
                                ${isOnline ? 'bg-emerald-500' : 'bg-muted-foreground/30'}
                              `}
                            />
                          </div>

                          {/* Info */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className={`text-sm font-semibold truncate ${isActive ? 'text-primary' : 'text-foreground'}`}>
                                {u.username}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {isOnline ? (
                                <span className="text-emerald-500 font-medium">● Online</span>
                              ) : (
                                u.email || 'Offline'
                              )}
                            </p>
                          </div>

                          {/* CTA */}
                          <div
                            className={`
                              flex-shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg
                              text-xs font-semibold
                              transition-all duration-150
                              ${isActive
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-muted/60 text-muted-foreground group-hover/item:bg-muted'
                              }
                            `}
                          >
                            <MessageSquare className="w-3 h-3" />
                            Chat
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Divider */}
                {users.length > 0 && groups.length > 0 && (
                  <div className="mx-4 my-1 border-t border-border/50" />
                )}

                {/* Groups section */}
                {groups.length > 0 && (
                  <div>
                    <div className="px-4 pt-3 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/70">
                      Groups
                    </div>
                    {groups.map((g) => {
                      const idx = results.indexOf(g);
                      const isActive = idx === activeIndex;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onMouseLeave={() => setActiveIndex(-1)}
                          onClick={() => selectResult(g)}
                          className={`
                            w-full flex items-center gap-3 px-3 py-2.5 text-left
                            transition-all duration-100 group/item
                            ${isActive ? 'bg-primary/10' : 'hover:bg-muted/60'}
                          `}
                        >
                          {/* Group icon */}
                          <div
                            className={`
                              w-10 h-10 rounded-xl bg-gradient-to-br from-blue-400 to-indigo-600
                              flex items-center justify-center flex-shrink-0
                              ring-2 ring-white/10
                            `}
                          >
                            <Users className="w-5 h-5 text-white" />
                          </div>

                          {/* Info */}
                          <div className="flex-1 min-w-0">
                            <div className={`text-sm font-semibold truncate ${isActive ? 'text-primary' : 'text-foreground'}`}>
                              {g.name}
                            </div>
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {g.description || `${g.member_count ?? 0} members`}
                            </p>
                          </div>

                          {/* Badge */}
                          <div
                            className={`
                              flex-shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg
                              text-xs font-semibold
                              transition-all duration-150
                              ${isActive
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-muted/60 text-muted-foreground group-hover/item:bg-muted'
                              }
                            `}
                          >
                            <Users className="w-3 h-3" />
                            Join
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Footer hint */}
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-border/40 bg-muted/20">
                  <span className="text-[10px] text-muted-foreground">
                    {results.length} result{results.length !== 1 ? 's' : ''}
                  </span>
                  <span className="text-[10px] text-muted-foreground/60">
                    ↑↓ navigate &nbsp;·&nbsp; ⏎ select &nbsp;·&nbsp; Esc close
                  </span>
                </div>
              </>
            );
          })()}

          {/* No results */}
          {!loading && !error && results.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
              <div className="w-12 h-12 rounded-full bg-muted/50 flex items-center justify-center mb-3">
                <Search className="w-5 h-5 text-muted-foreground/50" />
              </div>
              <p className="text-sm font-medium text-foreground">No results for "{query}"</p>
              <p className="text-xs text-muted-foreground mt-1">
                Try searching by username, email, or group name
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
