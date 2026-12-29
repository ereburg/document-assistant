import "server-only";

import type { UIMessage } from "ai";
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4FinishReason,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from "@ai-sdk/provider";
import type { CitationSource } from "@/entities/source";
import { chatIntent, previousSubstantiveQuestion, userTexts } from "@/server/rag/query-context";
import { composeExtractiveAnswer, parseLeadRequest } from "./extractive";

function usageFor(inputText: string, outputText: string): LanguageModelV4Usage {
  const input = Math.max(1, Math.ceil(inputText.length / 4));
  const output = Math.max(1, Math.ceil(outputText.length / 4));
  return {
    inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: output, text: output, reasoning: 0 },
  };
}

function finish(unified: LanguageModelV4FinishReason["unified"]): LanguageModelV4FinishReason {
  return { unified, raw: unified };
}

function promptMessages(prompt: LanguageModelV4CallOptions["prompt"]): UIMessage[] {
  return prompt.flatMap((message, index) => {
    if (message.role !== "user") return [];
    const text = message.content
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n")
      .trim();
    return [{ id: String(index), role: "user", parts: [{ type: "text", text }] }];
  });
}

function lastUserText(prompt: LanguageModelV4CallOptions["prompt"]) {
  return userTexts(promptMessages(prompt)).at(-1) ?? "";
}

function demoAnswer(
  question: string,
  prompt: LanguageModelV4CallOptions["prompt"],
  sources: CitationSource[],
) {
  const messages = promptMessages(prompt);
  const intent = chatIntent(messages);
  const previous = previousSubstantiveQuestion(messages);
  if ((intent === "overview" || (intent === "context" && !previous)) && sources.length > 0) {
    return sources
      .map((source) => {
        const sentence = source.content.replace(/\s+/g, " ").trim().slice(0, 180);
        return `${source.documentTitle}: ${sentence} [${source.n}]`;
      })
      .join("\n");
  }
  const query = intent === "context" && previous ? `${previous} ${question}` : question;
  return composeExtractiveAnswer(query, sources);
}

function alreadyHandledTool(prompt: LanguageModelV4CallOptions["prompt"]) {
  return prompt.some(
    (message) =>
      message.role === "tool" ||
      (message.role === "assistant" &&
        message.content.some((part) => part.type === "tool-call" || part.type === "tool-result")),
  );
}

function delay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

function chunksOf(text: string, size: number) {
  const parts: string[] = [];
  for (let index = 0; index < text.length; index += size) parts.push(text.slice(index, index + size));
  return parts.length > 0 ? parts : [text];
}

export function createDemoModel(sources: CitationSource[]): LanguageModelV4 {
  return {
    specificationVersion: "v4",
    provider: "demo",
    modelId: "demo",
    supportedUrls: {},
    async doGenerate(options) {
      const streamed = await this.doStream(options);
      const reader = streamed.stream.getReader();
      let text = "";
      let toolInput = "";
      let toolName = "";
      let toolCallId = "";
      let usage = usageFor("", "");
      let finishReason = finish("stop");
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        const part = step.value;
        if (part.type === "text-delta") text += part.delta;
        if (part.type === "tool-call") {
          toolInput = part.input;
          toolName = part.toolName;
          toolCallId = part.toolCallId;
        }
        if (part.type === "finish") {
          usage = part.usage;
          finishReason = part.finishReason;
        }
      }
      if (toolName) {
        return {
          content: [{ type: "tool-call", toolCallId, toolName, input: toolInput }],
          finishReason,
          usage,
          warnings: [],
        };
      }
      return { content: [{ type: "text", text }], finishReason, usage, warnings: [] };
    },
    async doStream(options) {
      const stream = new ReadableStream<LanguageModelV4StreamPart>({
        async start(controller) {
          const signal = options.abortSignal;
          const question = lastUserText(options.prompt);
          controller.enqueue({ type: "stream-start", warnings: [] });
          const canBook =
            options.tools?.some((tool) => tool.type === "function" && tool.name === "create_lead") ?? false;
          const lead = parseLeadRequest(question);

          if (!alreadyHandledTool(options.prompt) && lead && canBook) {
            const toolCallId = `lead-${crypto.randomUUID()}`;
            const input = JSON.stringify(lead);
            controller.enqueue({ type: "tool-input-start", id: toolCallId, toolName: "create_lead" });
            controller.enqueue({ type: "tool-input-delta", id: toolCallId, delta: input });
            controller.enqueue({ type: "tool-input-end", id: toolCallId });
            controller.enqueue({ type: "tool-call", toolCallId, toolName: "create_lead", input });
            controller.enqueue({
              type: "finish",
              finishReason: finish("tool-calls"),
              usage: usageFor(question, input),
            });
            controller.close();
            return;
          }

          const text = alreadyHandledTool(options.prompt)
            ? "Заявка обработана. Статус виден в карточке выше, ничего больше не отправлялось."
            : demoAnswer(question, options.prompt, sources);
          const id = "answer";
          controller.enqueue({ type: "text-start", id });
          let produced = "";
          for (const part of chunksOf(text, 16)) {
            if (signal?.aborted) break;
            await delay(18, signal);
            if (signal?.aborted) break;
            produced += part;
            controller.enqueue({ type: "text-delta", id, delta: part });
          }
          controller.enqueue({ type: "text-end", id });
          controller.enqueue({
            type: "finish",
            finishReason: finish(signal?.aborted ? "interrupted" : "stop"),
            usage: usageFor(question, produced || text),
          });
          controller.close();
        },
      });
      return { stream };
    },
  };
}
