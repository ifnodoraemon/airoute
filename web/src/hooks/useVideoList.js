import { useCallback, useEffect, useRef, useState } from 'react';
import { consoleFetch } from '../api/console';
import { normalizeVideo } from '../lib/videoTask';

const listPath = '/v1/videos';
const itemPath = id => `${listPath}/${encodeURIComponent(id)}`;

async function fetchVideoList(keyId, after, signal) {
  const query = `?limit=50${after ? `&after=${encodeURIComponent(after)}` : ''}`;
  const res = await consoleFetch(listPath + query, keyId, { signal });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(body?.error?.message || `HTTP ${res.status}`);
  if (!Array.isArray(body.data)) throw new Error('Invalid video list');
  return { items: body.data.map(normalizeVideo), hasMore: Boolean(body.has_more) };
}

// A page is identified by its rows; merging by id keeps a stale page from
// producing duplicate React keys even if the server list changed mid-flight.
function mergeVideos(existing, incoming) {
  const seen = new Set(existing.map(task => task.id));
  return [...existing, ...incoming.filter(task => !seen.has(task.id))];
}

async function deleteVideo(keyId, id) {
  const res = await consoleFetch(itemPath(id), keyId, { method: 'DELETE' });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.deleted) throw new Error(body?.error?.message || `HTTP ${res.status}`);
}

// useVideoList owns the cursor-paginated video list. Every list request belongs
// to a generation: Refresh aborts an in-flight "Load more" and ignores its
// response, so a stale page can never be applied to a fresh list.
export default function useVideoList(keyId) {
  const [state, setState] = useState({ tasks: null, hasMore: false, error: '', deleteError: '', loadingMore: false, deletingId: '' });
  const [reloadTick, setReloadTick] = useState(0);
  const generation = useRef(0);
  const loadMoreAbort = useRef(null);
  const patch = useCallback(next => setState(prev => ({ ...prev, ...next })), []);

  useEffect(() => {
    if (!keyId) return;
    const controller = new AbortController();
    const gen = ++generation.current;
    loadMoreAbort.current?.abort();
    loadMoreAbort.current = null;
    setState(prev => ({ ...prev, loadingMore: false }));
    fetchVideoList(keyId, '', controller.signal).then(page => {
      if (controller.signal.aborted || gen !== generation.current) return;
      patch({ tasks: page.items, hasMore: page.hasMore });
    }).catch(e => {
      if (!controller.signal.aborted && gen === generation.current) patch({ error: e.message });
    });
    return () => controller.abort();
  }, [keyId, reloadTick, patch]);

  const reload = useCallback(() => {
    patch({ error: '', deleteError: '' });
    setReloadTick(n => n + 1);
  }, [patch]);

  const loadMore = useCallback(async () => {
    if (!state.tasks?.length || state.loadingMore) return;
    const gen = generation.current;
    const controller = new AbortController();
    loadMoreAbort.current = controller;
    patch({ loadingMore: true, error: '' });
    try {
      const page = await fetchVideoList(keyId, state.tasks[state.tasks.length - 1].id, controller.signal);
      if (controller.signal.aborted || gen !== generation.current) return;
      setState(prev => ({ ...prev, tasks: mergeVideos(prev.tasks || [], page.items), hasMore: page.hasMore }));
    } catch (e) {
      if (!controller.signal.aborted && gen === generation.current) patch({ error: e.message });
    } finally {
      if (loadMoreAbort.current === controller) {
        loadMoreAbort.current = null;
        patch({ loadingMore: false });
      }
    }
  }, [state.tasks, state.loadingMore, keyId, patch]);

  const remove = useCallback(async id => {
    patch({ deletingId: id, deleteError: '' });
    try {
      await deleteVideo(keyId, id);
    } catch (e) {
      patch({ deleteError: e.message, deletingId: '' });
      return false;
    }
    const remaining = (state.tasks || []).filter(task => task.id !== id);
    setState(prev => ({ ...prev, tasks: remaining, deletingId: '' }));
    // Removing the last loaded row must not leave a dead "Load more" button:
    // fetch the first page again so older videos stay reachable.
    if (remaining.length === 0 && state.hasMore) reload();
    return true;
  }, [state.tasks, state.hasMore, keyId, patch, reload]);

  return { ...state, reload, loadMore, remove };
}
