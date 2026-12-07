<script lang="ts">
  import type { RuntimeState } from "@office-agents/sdk";
  import { ChevronDown } from "lucide-svelte";
  import { buildDiagnosticsModel } from "./diagnostics";
  import { emitBridgeUIEvent } from "./bridge-ui-events.js";

  interface Props {
    runtimeState: RuntimeState;
    initiallyExpanded?: boolean;
  }

  let { runtimeState, initiallyExpanded = false }: Props = $props();
  let expanded = $state(false);
  let hasToggled = $state(false);
  const isExpanded = $derived(hasToggled ? expanded : initiallyExpanded);

  /** Cheap summary for collapsed header — avoids the full sort/filter/slice/reverse chain. */
  const headerSummary = $derived({
    instructionCount: runtimeState.instructionSources.length,
    hookCount: runtimeState.activeHookNames.length,
    patternCount: runtimeState.activePatternMetadata.length,
    verifierCount: runtimeState.activeVerifierIds.length,
  });

  /** Full model only computed when panel is expanded. */
  const model = $derived.by(() => {
    if (!isExpanded) return null;
    return buildDiagnosticsModel(runtimeState);
  });

  function formatWhen(timestamp?: number | null): string {
    if (!timestamp) return "n/a";
    return new Date(timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }
</script>

<div class="border-b border-(--chat-border) bg-(--chat-bg-secondary) px-3 py-2 overflow-hidden">
  <button
    type="button"
    class="w-full flex items-center justify-between gap-2 text-left"
    onclick={() => {
      hasToggled = true;
      expanded = !isExpanded;
      emitBridgeUIEvent("ui:panel_toggled", { panel: "diagnostics", visible: !isExpanded });
    }}
  >
    <div class="min-w-0">
      <div class="text-[10px] uppercase tracking-widest text-(--chat-text-muted)">
        diagnostics
      </div>
      <div class="text-xs text-(--chat-text-primary) mt-0.5 truncate">
        {headerSummary.instructionCount} instruction sources, {headerSummary.hookCount} hooks, {headerSummary.patternCount} patterns, {headerSummary.verifierCount} verifiers
      </div>
    </div>
    <ChevronDown
      size={12}
      class={`transition-transform shrink-0 ${isExpanded ? "rotate-180" : ""}`}
    />
  </button>

  {#if isExpanded && model}
    <div class="panel-expandable mt-3 grid gap-3 text-[11px]">
      <section class="grid gap-1 min-w-0">
        <div class="uppercase tracking-wider text-(--chat-text-muted)">runtime truth</div>
        <div class="text-(--chat-text-primary) break-words">
          mode: {model.runtimeTruth.mode}
        </div>
        <div class="text-(--chat-text-primary) break-words">
          task phase: {model.runtimeTruth.taskPhase}
        </div>
        <div class="text-(--chat-text-primary) break-words">
          waiting:
          {#if model.runtimeTruth.waitingState}
            {model.runtimeTruth.waitingState}
            {#if model.runtimeTruth.waitingReason}
              {" - "}{model.runtimeTruth.waitingReason}
            {/if}
          {:else}
            none
          {/if}
        </div>
        <div class="text-(--chat-text-primary) break-words">
          handoff:
          {model.runtimeTruth.handoffSummary ?? "none"}
        </div>
        <div class="text-(--chat-text-primary) break-words">
          next action:
          {model.runtimeTruth.nextRecommendedAction ?? "none"}
        </div>
        <div class="text-(--chat-text-primary) break-words">
          verification:
          {#if model.runtimeTruth.verificationStatus}
            {model.runtimeTruth.verificationStatus}
            {#if model.runtimeTruth.verificationRetryable}
              {" (retryable)"}
            {/if}
          {:else}
            none
          {/if}
        </div>
        <div class="text-(--chat-text-primary) break-words">
          degraded guardrails:
          {#if model.runtimeTruth.degradedGuardrails.length > 0}
            {model.runtimeTruth.degradedGuardrails.join(" | ")}
          {:else}
            none
          {/if}
        </div>
      </section>

      <section class="grid gap-1 min-w-0">
        <div class="uppercase tracking-wider text-(--chat-text-muted)">policy</div>
        <div class="text-(--chat-text-primary) break-words">
          mode: {runtimeState.permissionMode}
        </div>
        <div class="text-(--chat-text-primary) break-words">
          boundary: {model.capabilityBoundary.mode} - {model.capabilityBoundary.description}
        </div>
        <div class="text-(--chat-text-primary) break-words">
          approvals: {model.approvalPolicy.mode} - {model.approvalPolicy.description}
        </div>
      </section>

      <section class="grid gap-1 min-w-0">
        <div class="uppercase tracking-wider text-(--chat-text-muted)">instruction sources</div>
        {#each model.instructionSources as source (source.id)}
          <div class="rounded-sm border border-(--chat-border) px-2 py-1 min-w-0">
            <div class="text-(--chat-text-primary) break-words">
              {source.label} <span class="text-(--chat-text-muted)">({source.kind})</span>
            </div>
            <div class="text-(--chat-text-secondary) break-words">{source.summary}</div>
          </div>
        {/each}
      </section>

      <section class="grid gap-1 min-w-0">
        <div class="uppercase tracking-wider text-(--chat-text-muted)">prompt provenance</div>
        {#if model.promptProvenance}
          <div class="text-(--chat-text-primary) break-words">
            provider/model: {model.promptProvenance.provider} / {model.promptProvenance.model}
          </div>
          <div class="text-(--chat-text-primary) break-words">
            provider family: {model.promptProvenance.providerFamily}
          </div>
          <div class="text-(--chat-text-primary) break-words">
            phase: {model.promptProvenance.phase}
          </div>
          <div class="text-(--chat-text-primary) break-words">
            runtime notes:
            {#if model.promptProvenance.runtimeNotes.length > 0}
              {model.promptProvenance.runtimeNotes.join(" | ")}
            {:else}
              none
            {/if}
          </div>
          {#each model.promptProvenance.contributors as contributor (contributor.id)}
            <div class="rounded-sm border border-(--chat-border) px-2 py-1 min-w-0">
              <div class="text-(--chat-text-primary) break-words">
                {contributor.order + 1}. {contributor.label}
                <span class="text-(--chat-text-muted)">({contributor.kind})</span>
              </div>
              <div class="text-(--chat-text-secondary) break-words">{contributor.summary}</div>
              {#if contributor.path}
                <div class="text-(--chat-text-muted) break-words">{contributor.path}</div>
              {/if}
            </div>
          {/each}
        {:else}
          <div class="text-(--chat-text-muted)">No prompt provenance captured yet.</div>
        {/if}
      </section>

      <section class="grid gap-1 min-w-0">
        <div class="uppercase tracking-wider text-(--chat-text-muted)">active framework</div>
        <div class="text-(--chat-text-primary) break-words">
          hooks: {model.activeHooks.length > 0 ? model.activeHooks.join(", ") : "none"}
        </div>
        <div class="text-(--chat-text-primary) break-words">
          patterns:
          {model.activePatterns.length > 0
            ? model.activePatterns.map((pattern) => pattern.id).join(", ")
            : "none"}
        </div>
        <div class="text-(--chat-text-primary) break-words">
          verifiers:
          {model.activeVerifierIds.length > 0
            ? model.activeVerifierIds.join(", ")
            : "none"}
        </div>
      </section>

      <section class="grid gap-1 min-w-0">
        <div class="uppercase tracking-wider text-(--chat-text-muted)">threads</div>
        {#if model.activeThread}
          <div class="text-(--chat-text-primary) break-words">
            active: {model.activeThread.title} ({model.activeThread.status})
          </div>
        {:else}
          <div class="text-(--chat-text-muted)">No active thread.</div>
        {/if}
        {#if model.otherThreads.length > 0}
          <div class="text-(--chat-text-secondary) break-words">
            archived/other:
            {model.otherThreads.map((thread) => `${thread.title} (${thread.status})`).join(", ")}
          </div>
        {/if}
        <div class="text-(--chat-text-primary) break-words">
          compaction:
          {#if model.compactionState}
            {model.compactionState.artifactCount} artifacts, last thread {model.compactionState.lastCompactedThreadId ?? "n/a"} at {formatWhen(model.compactionState.updatedAt)}
          {:else}
            none
          {/if}
        </div>
      </section>

      <section class="grid gap-1 min-w-0">
        <div class="uppercase tracking-wider text-(--chat-text-muted)">policy trace</div>
        {#if model.recentPolicyTrace.length > 0}
          {#each model.recentPolicyTrace as trace (trace.id)}
            <div class="rounded-sm border border-(--chat-border) px-2 py-1 min-w-0">
              <div class="text-(--chat-text-primary) break-words">
                {trace.event} -> {trace.outcome}
                <span class="text-(--chat-text-muted)">at {formatWhen(trace.at)}</span>
              </div>
              <div class="text-(--chat-text-secondary) break-words">{trace.reason}</div>
            </div>
          {/each}
        {:else}
          <div class="text-(--chat-text-muted)">No policy trace entries yet.</div>
        {/if}
      </section>

      <section class="grid gap-1 min-w-0">
        <div class="uppercase tracking-wider text-(--chat-text-muted)">completion</div>
        {#if model.completionArtifacts.length > 0}
          {#each model.completionArtifacts as artifact (artifact.id)}
            <div class="rounded-sm border border-(--chat-border) px-2 py-1 min-w-0">
              <div class="text-(--chat-text-primary) break-words">
                {artifact.summary}
                <span class="text-(--chat-text-muted)">({artifact.verificationStatus})</span>
              </div>
              <div class="text-(--chat-text-secondary) break-words">
                thread {artifact.threadId} at {formatWhen(artifact.createdAt)}
              </div>
            </div>
          {/each}
        {:else}
          <div class="text-(--chat-text-muted)">No completion artifacts yet.</div>
        {/if}

        <div class="text-(--chat-text-primary)">
          latest verification:
          {#if model.lastVerification}
            {model.lastVerification.status} across {model.lastVerification.results.length} suites
          {:else}
            none
          {/if}
        </div>
      </section>
    </div>
  {/if}
</div>
