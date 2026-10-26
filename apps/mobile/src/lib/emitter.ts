type Handler = (payload: any) => void;

/** Bộ phát sự kiện tối giản dùng chung cho transport Socket.IO thật & bộ giả lập. */
export class Emitter {
  private handlers = new Map<string, Set<Handler>>();

  on(event: string, handler: Handler): () => void {
    const set = this.handlers.get(event) ?? new Set<Handler>();
    set.add(handler);
    this.handlers.set(event, set);
    return () => {
      set.delete(handler);
    };
  }

  emit(event: string, payload: unknown) {
    this.handlers.get(event)?.forEach((handler) => handler(payload));
  }
}
