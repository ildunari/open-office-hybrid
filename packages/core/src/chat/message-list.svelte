<script lang="ts">
  import type { ChatMessage, MessagePart } from "@office-agents/sdk";
  import { Loader2 } from "lucide-svelte";
  import { tick } from "svelte";
  import { getChatContext } from "./chat-runtime-context";
  import {
    getGroupedMessages,
    type MessageGroup,
    type MessageGroupCache,
  } from "./message-groups";
  import MarkdownContent from "./markdown-content.svelte";
  import ThinkingBlock from "./thinking-block.svelte";
  import ToolCallBlock from "./tool-call-block.svelte";
  import { emitBridgeUIEvent } from "./bridge-ui-events.js";

  type ToolCallPart = Extract<MessagePart, { type: "toolCall" }>;
  type ThinkingPart = Extract<MessagePart, { type: "thinking" }>;

  const chat = getChatContext();
  const messagesState = chat.messages;
  const adapter = chat.adapter;

  let container = $state<HTMLDivElement | null>(null);
  let shouldAutoScroll = true;

  function flattenAssistantParts(messages: ChatMessage[]) {
    const allParts: { part: MessagePart; messageId: string; isLast: boolean }[] =
      [];

    for (let i = 0; i < messages.length; i++) {
      const message = messages[i];
      const isLastMessage = i === messages.length - 1;
      for (let j = 0; j < message.parts.length; j++) {
        allParts.push({
          part: message.parts[j],
          messageId: message.id,
          isLast: isLastMessage && j === message.parts.length - 1,
        });
      }
    }

    return allParts;
  }

  let scrollDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  function handleScroll() {
    if (!container) return;
    const { scrollTop, scrollHeight, clientHeight } = container;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    shouldAutoScroll = distanceFromBottom < 100;

    if (scrollDebounceTimer) clearTimeout(scrollDebounceTimer);
    scrollDebounceTimer = setTimeout(() => {
      if (!container) return;
      const pct = container.scrollHeight > 0 ? Math.round(container.scrollTop / container.scrollHeight * 100) : 0;
      emitBridgeUIEvent("ui:scroll_position", { atBottom: shouldAutoScroll, scrollPct: pct });
    }, 500);
  }

  let groupCache: MessageGroupCache | null = null;

  const groups = $derived.by(() => {
    const result = getGroupedMessages($messagesState.messages, groupCache);
    groupCache = result.cache;
    return result.groups;
  });
  const lastMessage = $derived(
    $messagesState.messages[$messagesState.messages.length - 1],
  );
  const showLoading = $derived(
    $messagesState.isStreaming && lastMessage?.role === "user",
  );
  const lastGroup = $derived(groups[groups.length - 1]);
  const isStreamingAssistant = $derived(
    $messagesState.isStreaming && lastGroup?.type === "assistant",
  );

  /** Pre-compute flattened parts per assistant group so the template doesn't re-flatten on every token. */
  const flatPartsMap = $derived.by(() => {
    const map = new Map<string, { part: MessagePart; messageId: string; isLast: boolean }[]>();
    for (const group of groups) {
      if (group.type !== "assistant") continue;
      const key = group.messages[0].id;
      map.set(key, flattenAssistantParts(group.messages));
    }
    return map;
  });

  let scrollRaf: number | null = null;
  let prevMessageCount = 0;

  $effect(() => {
    const msgs = $messagesState.messages;
    const streaming = $messagesState.isStreaming;
    const count = msgs.length;
    const isNewMessage = count !== prevMessageCount;
    prevMessageCount = count;

    if (!container || !shouldAutoScroll) return;

    if (isNewMessage || !streaming) {
      void tick().then(() => {
        if (container && shouldAutoScroll) {
          container.scrollTo({
            top: container.scrollHeight,
            behavior: "instant",
          });
        }
      });
    } else if (scrollRaf === null) {
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = null;
        if (container && shouldAutoScroll) {
          container.scrollTo({
            top: container.scrollHeight,
            behavior: "instant",
          });
        }
      });
    }
  });
</script>

{#snippet renderPart(part: MessagePart, streaming: boolean)}
  {#if part.type === "thinking"}
    <ThinkingBlock thinking={(part as ThinkingPart).thinking} isStreaming={streaming} />
  {:else if part.type === "toolCall"}
    <ToolCallBlock part={part as ToolCallPart} />
  {:else}
    <MarkdownContent
      text={part.text}
      isStreaming={streaming}
      onLinkClick={adapter.handleLinkClick}
    />
  {/if}
{/snippet}

{#if $messagesState.messages.length === 0}
  <div
    class="flex-1 flex flex-col items-center justify-center p-6 text-center"
    style="font-family: var(--chat-font-mono)"
  >
    <div class="text-(--chat-text-muted) text-xs uppercase tracking-widest mb-2">
      no messages
    </div>
    <div class="text-(--chat-text-secondary) text-sm max-w-[200px]">
      {adapter.emptyStateMessage || "Start a conversation to get started"}
    </div>
  </div>
{:else}
  <div
    bind:this={container}
    onscroll={handleScroll}
    class="flex-1 overflow-y-auto p-3 space-y-3"
    style="scrollbar-width: thin; scrollbar-color: var(--chat-scrollbar) transparent; scrollbar-gutter: stable;"
  >
    {#each groups as group, index (group.type === "user" ? group.message.id : group.messages[0].id)}
      {#if group.type === "user"}
        <div
          class="ml-8 px-3 py-2 text-sm leading-relaxed bg-(--chat-user-bg) border border-(--chat-border)"
          style="border-radius: var(--chat-radius); font-family: var(--chat-font-mono)"
        >
          {#each group.message.parts as part, partIndex (`${group.message.id}-${part.type}-${partIndex}`)}
            {@render renderPart(part, false)}
          {/each}
        </div>
      {:else}
        {@const allParts = flatPartsMap.get(group.messages[0].id) ?? []}
        <div class="text-sm leading-relaxed" style="font-family: var(--chat-font-mono)">
          {#each allParts as entry, partIndex (entry.part.type === "toolCall" ? entry.part.id : `${entry.messageId}-${entry.part.type}-${partIndex}`)}
            {@render renderPart(entry.part, isStreamingAssistant && index === groups.length - 1 && entry.isLast)}
          {/each}

          {#if isStreamingAssistant && allParts.length === 0}
            <span class="animate-pulse" style="will-change: opacity;">▊</span>
          {/if}
        </div>
      {/if}
    {/each}

    {#if showLoading}
      <div
        class="flex items-center gap-2 text-(--chat-text-muted) text-sm"
        style="font-family: var(--chat-font-mono)"
      >
        <Loader2 size={14} class="animate-spin" style="will-change: transform;" />
        <span>thinking...</span>
      </div>
    {/if}
  </div>
{/if}
