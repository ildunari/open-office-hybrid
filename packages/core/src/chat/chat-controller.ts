import type { Api, Model } from "@mariozechner/pi-ai";
import {
  AgentRuntime,
  configureNamespace,
  type PermissionMode,
  type ProviderConfig,
  type RuntimeState,
} from "@office-agents/sdk";
import { get, type Readable, type Writable, writable } from "svelte/store";
import type { AppAdapter, BridgeRuntimeStateLike } from "./app-adapter";

/**
 * High-frequency slice: fields that change on every streaming token.
 * Subscribers to this store (message-list, chat-input) re-render at token rate.
 */
export interface MessagesSlice {
  messages: RuntimeState["messages"];
  isStreaming: RuntimeState["isStreaming"];
  sessionStats: RuntimeState["sessionStats"];
}

/**
 * Low-frequency slice: fields that change on user action (config, sessions, approvals, etc.).
 * Subscribers to this store only re-render on user-initiated changes.
 */
export type ConfigSlice = Omit<RuntimeState, "messages" | "isStreaming" | "sessionStats">;

export class ChatController {
  /** @deprecated Use `messages` and `config` for fine-grained subscriptions. */
  readonly state: Writable<RuntimeState>;
  /** High-frequency: messages + streaming flag + session stats. */
  readonly messages: Writable<MessagesSlice>;
  /** Low-frequency: everything else. Only fires when a non-message field actually changes. */
  readonly config: Writable<ConfigSlice>;
  adapter: AppAdapter;
  #runtime: AgentRuntime;
  #unsubscribe: (() => void) | null = null;
  #prevConfigRef: ConfigSlice | null = null;
  readonly #bridgeRuntimeState = (): BridgeRuntimeStateLike =>
    this.#runtime.getRuntimeStateSlice();

  constructor(adapter: AppAdapter) {
    this.adapter = adapter;
    if (adapter.storageNamespace) {
      configureNamespace(adapter.storageNamespace);
    }

    this.#runtime = new AgentRuntime(adapter);
    this.#attachBridgeRuntimeState(adapter);
    const init = this.#runtime.getState();
    this.state = writable(init);
    this.messages = writable(pickMessages(init));
    const initConfig = pickConfig(init);
    this.config = writable(initConfig);
    this.#prevConfigRef = initConfig;
    this.#unsubscribe = this.#runtime.subscribe((next) => {
      this.state.set(next);
      this.messages.set(pickMessages(next));
      const nextConfig = pickConfig(next);
      if (!shallowEqualConfig(this.#prevConfigRef!, nextConfig)) {
        this.#prevConfigRef = nextConfig;
        this.config.set(nextConfig);
      }
    });
    this.#runtime.init();
  }

  get snapshot() {
    return get(this.state);
  }

  get availableProviders() {
    return this.#runtime.getAvailableProviders();
  }

  setAdapter(adapter: AppAdapter) {
    this.#detachBridgeRuntimeState(this.adapter);
    this.adapter = adapter;
    if (adapter.storageNamespace) {
      configureNamespace(adapter.storageNamespace);
    }
    this.#attachBridgeRuntimeState(adapter);
    this.#runtime.setAdapter(adapter);
  }

  dispose() {
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    this.#detachBridgeRuntimeState(this.adapter);
    this.#runtime.dispose();
  }

  getRuntimeStateSlice(): BridgeRuntimeStateLike {
    return this.#runtime.getRuntimeStateSlice();
  }

  getModelsForProvider(provider: string): Model<Api>[] {
    return this.#runtime.getModelsForProvider(provider);
  }

  sendMessage(content: string, attachments?: string[]) {
    return this.#runtime.sendMessage(content, attachments);
  }

  approvePending() {
    return this.#runtime.approvePending();
  }

  approveActivePlan() {
    return this.#runtime.approveActivePlan();
  }

  resumeFromHandoff() {
    return this.#runtime.resumeFromHandoff();
  }

  setPermissionMode(mode: PermissionMode) {
    this.#runtime.setPermissionMode(mode);
  }

  setProviderConfig(config: ProviderConfig) {
    this.#runtime.setProviderConfig(config);
  }

  clearMessages() {
    return this.#runtime.clearMessages();
  }

  abort() {
    this.#runtime.abort();
  }

  newSession() {
    return this.#runtime.newSession();
  }

  switchSession(sessionId: string) {
    return this.#runtime.switchSession(sessionId);
  }

  deleteCurrentSession() {
    return this.#runtime.deleteCurrentSession();
  }

  getName(id: number) {
    return this.#runtime.getName(id);
  }

  toggleFollowMode() {
    this.#runtime.toggleFollowMode();
  }

  toggleExpandToolCalls() {
    this.#runtime.toggleExpandToolCalls();
  }

  async processFiles(files: File[]) {
    if (files.length === 0) return;

    const inputs = await Promise.all(
      files.map(async (file) => ({
        name: file.name,
        size: file.size,
        data: new Uint8Array(await file.arrayBuffer()),
      })),
    );
    await this.#runtime.uploadFiles(inputs);
  }

  removeUpload(name: string) {
    return this.#runtime.removeUpload(name);
  }

  async installSkill(files: File[]) {
    if (files.length === 0) return;

    const inputs = await Promise.all(
      files.map(async (file) => {
        const fullPath = file.webkitRelativePath || file.name;
        const parts = fullPath.split("/");
        const path = parts.length > 1 ? parts.slice(1).join("/") : parts[0];
        return { path, data: new Uint8Array(await file.arrayBuffer()) };
      }),
    );

    await this.#runtime.installSkill(inputs);
  }

  uninstallSkill(name: string) {
    return this.#runtime.uninstallSkill(name);
  }

  #attachBridgeRuntimeState(adapter: AppAdapter) {
    adapter.getRuntimeState = this.#bridgeRuntimeState;
  }

  #detachBridgeRuntimeState(adapter: AppAdapter) {
    if (adapter.getRuntimeState === this.#bridgeRuntimeState) {
      delete adapter.getRuntimeState;
    }
  }
}

function pickMessages(s: RuntimeState): MessagesSlice {
  return { messages: s.messages, isStreaming: s.isStreaming, sessionStats: s.sessionStats };
}

function pickConfig(s: RuntimeState): ConfigSlice {
  const { messages: _, isStreaming: _s, sessionStats: _ss, ...rest } = s;
  return rest;
}

/** Shallow reference equality on top-level keys — cheap and sufficient for detecting real changes. */
function shallowEqualConfig(a: ConfigSlice, b: ConfigSlice): boolean {
  const keysA = Object.keys(a) as (keyof ConfigSlice)[];
  const keysB = Object.keys(b) as (keyof ConfigSlice)[];
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}
