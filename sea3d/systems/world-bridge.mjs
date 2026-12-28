/** Observe Bridge v1 before the official SDK. The SDK owns ACK and the shared port. */
export class WorldBridge {
  #window; #parent; #port = null; #nonce = null; #seq = 0; #ready = false; #pending = null; #windowListener; #portListener; #timeout; #onState;
  constructor({window: win, timeoutMs = 15000, onState = () => {}}) {
    if (!win || !win.parent || typeof win.addEventListener !== 'function') throw new TypeError('A window with a parent is required');
    this.#window = win; this.#parent = win.parent; this.#timeout = timeoutMs; this.#onState = onState;
    this.#windowListener = e => this.#receiveWindow(e);
    this.#portListener = e => this.#receivePort(e.data);
    win.addEventListener('message', this.#windowListener);
  }
  get ready() { return this.#ready; }
  #reset(reason, removePort = false) {
    this.#ready = false; this.#seq = 0;
    if (this.#pending) { clearTimeout(this.#pending.timer); this.#pending.reject(new Error(reason)); this.#pending = null; }
    if (removePort && this.#port) { this.#port.removeEventListener('message', this.#portListener); this.#port = null; }
  }
  #receiveWindow(e) {
    if (e.source !== this.#parent || e.origin !== 'https://fablemeld.com' || !e.data || typeof e.data !== 'object') return;
    const data = e.data;
    if (data.type === 'fablemeld:hello' && typeof data.nonce === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.nonce)) {
      this.#reset('Parent reconnected', true); this.#nonce = data.nonce; this.#onState({ready:false, reason:'parent-reconnected'});
    } else if (data.type === 'fablemeld:connected' && this.#nonce && data.nonce === this.#nonce && e.ports && e.ports.length === 1) {
      this.#reset('Parent connection changed', true); this.#port = e.ports[0];
      this.#port.addEventListener('message', this.#portListener); this.#port.start();
    }
  }
  #receivePort(data) {
    if (!data || typeof data !== 'object') return;
    if (data.type === 'fablemeld:world-closed') { this.#reset('World connection closed'); this.#onState({ready:false, reason:'world-closed'}); return; }
    if (data.type === 'fablemeld:world-ready' && Number.isSafeInteger(data.room) && data.room > 0 && data.room <= 8 && data.maxPlayers === 8) {
      if (!this.#ready) { this.#reset('World connection changed'); this.#ready = true; this.#onState({ready:true, room:data.room, needsStatusRefresh:true}); }
      return;
    }
    if (!this.#ready || data.type !== 'fablemeld:world-result' || !this.#pending || data.seq !== this.#pending.seq) return;
    const req = this.#pending; this.#pending = null; clearTimeout(req.timer);
    if (data.ok === true) req.resolve(data.result);
    else { const error = new Error('World request failed'); error.status = data.status; error.detail = data.error; req.reject(error); }
  }
  request(op, payload = {}) {
    if (!this.#ready) return Promise.reject(new Error('World service is not ready'));
    if (this.#pending) return Promise.reject(new Error('A world request is already pending'));
    if (!['discover','create','join','status','vote','ready','leave','task','economyQuote','economy','travel','cancelTravel','resupply','battleOpen','battleReady','battleAct','battleStatus'].includes(op)) return Promise.reject(new TypeError('Unsupported operation'));
    if (this.#seq >= 120) return Promise.reject(new Error('Connection request limit reached'));
    const seq = ++this.#seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.#reset('World request timed out'); this.#onState({ready:false, reason:'timeout'}); }, this.#timeout);
      this.#pending = {seq, resolve, reject, timer};
      try { this.#parent.postMessage({type:'fablemeld:world-request', nonce:this.#nonce, seq, op, payload}, 'https://fablemeld.com'); }
      catch (error) { clearTimeout(timer); this.#pending = null; reject(error); }
    });
  }
  close() { this.#reset('World observer closed', true); this.#nonce = null; this.#window.removeEventListener('message', this.#windowListener); }
}
